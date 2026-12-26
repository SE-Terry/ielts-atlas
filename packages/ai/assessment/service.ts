import { localSlot } from "../workload";
import { decide } from "../routing";
import { approvedPage, pictureMayLeave, selectEvidence, type Source } from "./evidence";

import { execFile } from "node:child_process";
import { readFile as readStored, realpath as realStored } from "node:fs/promises";
import { resolve as resolveStored, sep as sepStored } from "node:path";
import { measure, transcribe } from "../speech";
import { AUDIO_CONSENT_VERSION, localVisuals, WRITING_CONSENTS_SQL } from "../access";
import { type Message, ProviderError } from "../types";
import { consolidateSpeaking, SPEAKING_PROMPT_VERSION, type SpeakingContext, speakingMessages, speakingReview, type ValidatedSpeakingReview, validateSpeaking } from "./speaking";
import { promisify } from "node:util";
import { checkedAsset } from "../../database/assets";
import { log, rows, sql } from "../../database";
import type { AIConfig } from "../config";
import { metered } from "../gateway";
import { event } from "../queue";
import type { Providers } from "../index";
import type { Handlers, Job, ReviewProvider } from "../orchestrator";
import { importOf, onPublishedImport } from "../edition";
import { currentChunk, type Hit, searchProfile } from "../retrieval";
import { officialRubric, rubricRef, rubricText } from "./registry";
import { IMAGE_TOKENS } from "../providers/openai-compatible";
import { generateStructured, jsonSchemaOf } from "../structured";
import type { Executor } from "../worker";
import type { WritingTask } from "./rubric";
import {
  buildReport,
  consolidation,
  consolidationMessages,
  crossReview,
  crossReviewMessages,
  locate,
  reviewMessages,
  type ValidatedReview,
  validateReview,
  WRITING_PROMPT_VERSION,
  type WritingContext,
  type WritingReport,
  writingDisagreement,
  reviewSchema,
  type CrossReview,
} from "./writing";

type Revision = {
  id: string;
  owner: string;
  skill: "writing" | "speaking";
  prompt_id: string;
  prompt: { question: string; area: string; module: string | null; task: number | null; asset: string | null; page: number | null; source: string };
  response: string;
  words: number;
};

async function revisionOf(job: Job) {
  const [r] = await rows<Revision>(sql`select id, owner, skill, prompt_id, prompt, response, words from submission_revisions where id = ${job.revision_id} and owner=${job.owner}`);
  return r;
}

/** Rendered or raw bytes of a task visual. Blocked or missing assets yield nothing. */
async function visualBytes(asset: string, page: number | null): Promise<{ mime: string; data: Buffer } | null> {
  const [a] = await rows<{ path: string; delivery: string; mime: string; pages: number[] | null }>(sql`
    select a.path, a.delivery, a.mime, a.pages from assets a join publication p on p.v = a.v where a.id = ${asset} and a.delivery <> 'blocked'`);
  if (!a) return null;
  try {
    const checked = checkedAsset(asset, a.path);
    if (a.delivery === "pages") {
      if (!page || !a.pages?.includes(page)) return null;
      const n = String(page);
      const { stdout } = await promisify(execFile)("pdftoppm", ["-png", "-scale-to", "1600", "-singlefile", "-f", n, "-l", n, checked.file], {
        encoding: "buffer",
        maxBuffer: 12e6,
        timeout: 15000,
      });
      return { mime: "image/png", data: stdout };
    }
    return a.mime.startsWith("image/") ? { mime: a.mime, data: checked.data } : null;
  } catch {
    return null;
  }
}

export async function reviewerEvidence(job: Job, ctx: Ctx, which: ReviewProvider, model: string) {
  const [source] = await rows<Source & { consent: boolean }>(sql`
    select p.id "promptId",coalesce(e.v,p.v) version,p.asset,p.page,p.source origin,pol.cloud_eligible policy,
      e.sha256 digest,e.metadata,exists(select 1 from "user" u where u.id=e.cloud_approved_by and u.role='owner' and u.status='active') approved,
      coalesce(j.consent_version=any(${WRITING_CONSENTS_SQL}::text[]) and pref.cloud_consent_version=any(${WRITING_CONSENTS_SQL}::text[]) and pref.mode<>'local' and j.mode<>'local',false) consent
    from assessment_jobs j join submission_revisions r on r.id=j.revision_id and r.owner=j.owner
    join practices pr on pr.id=r.session_id and pr.owner=j.owner
    join publication pub on ${onPublishedImport(sql`pr.v`)} join prompts p on p.v=pub.v and p.id=r.prompt_id
    left join ai_visual_evidence e on e.prompt_id=p.id and e.v=${importOf(sql`p.v`)} and e.asset=p.asset
    left join learner_ai_preferences pref on pref.owner=j.owner
    left join ai_source_policy pol on pol.source=p.source
    where j.id=${job.id} and j.owner=${job.owner} and p.ready
      and (p.source<>'atlas-academic' or p.origin in ('original','Atlas original'))
      and p.area='Academic Writing Task 1'
      and p.asset=r.prompt->>'asset' and p.source=r.prompt->>'source' and p.page is not distinct from (r.prompt->>'page')::int`);
  const caps = ctx.providers[which]?.provider.capabilities(model);
  if (!caps || caps.external !== (which === "gemini"))
    throw new ProviderError(which, "unsupported", "Inconsistent provider capabilities");
  const here = localVisuals(ctx.config, job.owner);
  const practice = caps.external ? ctx.config.AI_ATLAS_VISUAL_CLOUD_ENABLED : here;
  // The bytes are read only for a reviewer who may get the picture; a private one is never read for Gemini.
  const trusted = source && (source.origin === "atlas-academic" || approvedPage(source) || (practice && source.origin === "atlas-practice") || (!caps.external && here && source.origin === "legacy-msg"));
  const image = trusted ? await visualBytes(source.asset, source.page) : null;
  return selectEvidence(source, image, caps, !!source?.consent, ctx.config.AI_ATLAS_VISUAL_CLOUD_ENABLED, here);
}

/** Assessment context, computed once per job and shared by both independent reviews. */
export async function prepareWriting(job: Job, excluded: string[] = [], atlasPictures = false): Promise<WritingContext> {
  const rev = await revisionOf(job);
  // Calibration jobs list the examiner-marked records they must not see (their own published
  // score, and other scored scripts for the same question); learners never set this.
  const blocked = [...excluded, ...((rev.prompt as { excludeRecords?: string[] }).excludeRecords ?? [])];
  // Hold out every canonical-question sibling and normalized duplicate for evaluation jobs.
  const related = blocked.length
    ? await rows<{ id: string }>(sql`
    select s.id from scripts s join publication pub on pub.v=s.v
      left join prompts p on p.v=s.v and p.id=s.question_id
    where p.canonical_id=(select canonical_id from prompts where v=s.v and id=${rev.prompt_id})
       or lower(regexp_replace(trim(s.answer),'[[:space:]]+',' ','g'))=lower(regexp_replace(trim(${rev.response}),'[[:space:]]+',' ','g'))`)
    : [];
  const excludedRecords = [...new Set([...blocked, ...related.map((r) => r.id)])];
  const task: WritingTask = {
    module: rev.prompt.module === "General Training" ? "General Training" : "Academic",
    task: rev.prompt.task === 1 ? 1 : 2,
  };
  const taskKey = task.task === 1 ? "task1" : "task2";
  const [policy] = await rows<{ cloud_eligible: boolean }>(
    sql`select cloud_eligible from ai_source_policy where source = ${rev.prompt.source}`,
  );
  const query = `${rev.prompt.question} ${rev.response.slice(0, 600)}`;
  // Mandatory: the official descriptors, by deterministic lookup (never search, never trimmed).
  const rubric = await officialRubric({ skill: "writing", task: task.task, module: task.module });
  // Optional: examiner-marked examples for this task, and the official key-criteria guides.
  // No phrase-bank entries: they are not assessment evidence (retrieval evaluation, 2026-12-17).
  const refs = async (external: boolean) => {
    const scope = { skill: "writing", task: taskKey, module: task.module, external, excludeRecords: excludedRecords };
    return [
      ...(await searchProfile("assessment_examples", query, scope, 2)),
      ...(await searchProfile("assessment_feedback", query, scope, 1)),
    ];
  };
  const cloud = await refs(true);
  const local = await refs(false);
  const privateOnly = local.filter((h) => h.localOnly).length;
  return {
    rubricVersion: rubric.id,
    rubric: { ...rubricRef(rubric), text: rubricText(rubric) },
    promptVersion: WRITING_PROMPT_VERSION,
    task,
    question: rev.prompt.question,
    response: rev.response,
    words: rev.words,
    visual: rev.prompt.asset
      ? {
          asset: rev.prompt.asset,
          mime: "image/png",
          // Also whether Gemini may read what the local reviewer wrote after seeing it (privateReview).
          cloudEligible: pictureMayLeave(rev.prompt.source, policy?.cloud_eligible, atlasPictures),
        }
      : null,
    references: { cloud, local },
    referenceDifferences: privateOnly
      ? [
          `The local review also used ${privateOnly} private reference item(s) that are never sent to Google, so the two reviewers saw slightly different reference material.`,
        ]
      : [],
    excludedRecords,
  };
}

type Ctx = { config: AIConfig; providers: Providers };

function providerFor(
  { config, providers }: Ctx,
  which: ReviewProvider,
  purpose: "assessment" | "cross_review" | "consolidation",
  job: Job,
) {
  const p = providers[which];
  if (!p) throw new Error(`${which} provider is not configured`);
  return metered(config, p.provider, p.limiter, {
    purpose,
    owner: job.owner,
    jobId: job.id,
    authorize: async () => {
      const [active] = await rows(sql`select 1 from "user" where id=${job.owner} and status='active'`);
      if (!active) throw new ProviderError(which, "auth", "Account is not active");
      if (p.provider.capabilities().external !== (which === "gemini"))
        throw new ProviderError(which, "unsupported", "Provider route mismatch");
      if (job.skill === "writing" && purpose === "assessment") {
        const context = job.context as WritingContext;
        const refs = which === "gemini" ? context.references.cloud : context.references.local;
        if (refs.length) {
          const current = await rows(sql`select k.id from knowledge_chunks k where ${currentChunk(which === "gemini")}
          and k.id in(select jsonb_array_elements_text(${JSON.stringify(refs.map((h) => h.id))}::jsonb))`);
          if (current.length !== new Set(refs.map((h) => h.id)).size)
            throw new ProviderError(which, "unsupported", "Assessment references withdrawn");
        }
      }
      if (which !== "gemini") return;
      if (job.skill === "writing" && (job.context as WritingContext).excludedRecords?.length)
        throw new ProviderError(which, "unsupported", "Held-out evaluation is local only");
      if (job.skill === "writing") {
        const [eligible] =
          await rows(sql`select 1 from submission_revisions r join practices pr on pr.id=r.session_id and pr.owner=r.owner
        join publication pub on true join prompts t on t.v=pub.v and t.id=r.prompt_id
        where r.id=${job.revision_id} and r.owner=${job.owner} and t.ready and t.source=r.prompt->>'source'
          and (t.source in ('atlas-academic','atlas-practice') or
            (t.source in ('ielts','idp','general-training','academic-writing-task2') and exists(select 1 from ai_source_policy sp where sp.source=t.source and sp.cloud_eligible))
            or (${config.AI_TEST_PROVIDERS === "scripted"} and t.source='synthetic-fixture'))`);
        if (!eligible) throw new ProviderError(which, "unsupported", "Question cannot be sent externally");
      }
      const [ok] = await rows(sql`select 1 from assessment_jobs j join learner_ai_preferences pref on pref.owner=j.owner
      where j.id=${job.id} and j.owner=${job.owner} and j.status<>'cancelled' and j.mode<>'local'
      and ((j.skill='writing' and pref.mode<>'local' and j.consent_version=any(${WRITING_CONSENTS_SQL}::text[]) and pref.cloud_consent_version=any(${WRITING_CONSENTS_SQL}::text[]))
      or (j.skill='speaking' and j.consent_version=${AUDIO_CONSENT_VERSION} and j.consent_version=pref.audio_consent_version))`);
      if (!ok) throw new ProviderError(which, "auth", "Assessment consent unavailable");
    },
  });
}

const settings = (which: ReviewProvider, config: AIConfig) =>
  which === "gemini"
    ? { model: config.GEMINI_ASSESSMENT_MODEL, maxOutputTokens: 12_000 }
    : { model: config.LOCAL_AI_MODEL, maxOutputTokens: config.LOCAL_AI_REVIEW_MAX_OUTPUT_TOKENS };

/** Local Speaking review output cap (tokens). */
const LOCAL_SPEAKING_MAX_OUTPUT_TOKENS = 4_000;
/** Reference priority when the prompt must shrink: examples and guides go last, phrases first. */
const KEEP_ORDER: Record<string, number> = { band_descriptor: 0, examiner_script: 1, key_criteria: 2, scoring_guide: 3, teaching_guide: 4, phrase: 5 };
/** Fallback estimate when the server cannot count (deliberately pessimistic: ~3.6 chars/token measured). */
const estimateTokens = (text: string) => Math.ceil(text.length / 3.2);

export type TokenCounter = (system: string, messages: Message[]) => Promise<number>;

/** Record a local model's observable stage on the run's role (shown in the learner's progress view). */
const stageEvents = (jobId: string, role: string) => (stage: "starting_model" | "generating") =>
  void event(jobId, role, stage, stage === "starting_model" ? "Starting the local AI model; this can take a few minutes" : "Writing the review").catch(() => undefined);

/** The local provider's exact counter (chat template + tokenizer), when it has one. */
function counterFor(ctx: Ctx, model?: string): TokenCounter | undefined {
  const p = ctx.providers.local?.provider as { countTokens?: (s: string, m: Message[], model?: string) => Promise<number> } | undefined;
  return p?.countTokens ? (s, m) => localSlot("assessment",()=> (p.countTokens as (s: string, m: Message[], model?: string) => Promise<number>)(s, m, model)) : undefined;
}

/**
 * Fit a local prompt to the routine local model (LOCAL_AI_MODEL, LOCAL_AI_CONTEXT_TOKENS). A
 * prompt that cannot fit even without optional references moves to the long-context model
 * (LOCAL_AI_LONG_CONTEXT_MODEL) instead of failing; that costs a model reload, so it is only
 * the exception path. Returns the model to call.
 */
export async function fitLocalModel<T extends { references: { local: Hit[] } }>(
  ctx: Ctx,
  context: T,
  maxOutputTokens: number,
  build: (c: T) => { system: string; messages: Message[] },
  schema: unknown,
) {
  try {
    return { ...(await fitLocal(ctx.config, context, maxOutputTokens, build, schema, counterFor(ctx))), model: ctx.config.LOCAL_AI_MODEL };
  } catch (e) {
    const long = ctx.config.LOCAL_AI_LONG_CONTEXT_MODEL;
    if (!long || long === ctx.config.LOCAL_AI_MODEL || !(e instanceof ProviderError) || !e.message.includes("context_overflow")) throw e;
    const config = { ...ctx.config, LOCAL_AI_CONTEXT_TOKENS: ctx.config.LOCAL_AI_LONG_CONTEXT_TOKENS };
    const fitted = await fitLocal(config, context, maxOutputTokens, build, schema, counterFor(ctx, long));
    log.info({ event: "local-long-context", model: long, promptTokens: fitted.promptTokens });
    return { ...fitted, model: long };
  }
}

/**
 * Fit a local prompt into the local model's budget: the prompt must stay under
 * LOCAL_AI_PROMPT_BUDGET_TOKENS and leave room for the answer in LOCAL_AI_CONTEXT_TOKENS.
 * Only optional references are removed: duplicates first, then the lowest-priority and least
 * relevant. The rubric, question, response and instructions are never cut; if they alone do
 * not fit, this fails with a structured "context_overflow" error.
 */
export async function fitLocal<T extends { references: { local: Hit[] } }>(
  config: AIConfig,
  context: T,
  maxOutputTokens: number,
  build: (c: T) => { system: string; messages: Message[] },
  schema: unknown,
  counter?: TokenCounter,
) {
  const budget = Math.min(config.LOCAL_AI_PROMPT_BUDGET_TOKENS, config.LOCAL_AI_CONTEXT_TOKENS - maxOutputTokens - 512);
  const count = async (c: T) => {
    const m = build(c);
    // The JSON schema is enforced as a grammar by llama.cpp, not added to the prompt; the
    // estimate includes it anyway to stay on the safe side.
    if (counter) return { tokens: await counter(m.system, m.messages), exact: true };
    const parts = m.messages.flatMap((x) => x.parts);
    const text = JSON.stringify(parts.filter((p) => p.kind === "text"));
    return { tokens: estimateTokens(m.system + text + JSON.stringify(schema)) + parts.filter((p) => p.kind === "image").length * IMAGE_TOKENS, exact: false };
  };
  // 1. Duplicates (same record and text) never help.
  const seen = new Set<string>();
  const unique = context.references.local.filter((h) => {
    const key = `${h.record}\u0000${h.content}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  // 2. Keep order: priority by kind, then relevance.
  let refs = [...unique].sort((a, b) => (KEEP_ORDER[a.kind] ?? 9) - (KEEP_ORDER[b.kind] ?? 9) || b.score - a.score);
  const withRefs = (r: Hit[]) => ({ ...context, references: { ...context.references, local: r } });
  let measured = await count(withRefs(refs));
  while (measured.tokens > budget && refs.length) {
    // Drop enough of the least important references at once, then measure exactly again.
    const over = measured.tokens - budget;
    let freed = 0;
    while (refs.length && freed < over) {
      freed += estimateTokens(refs[refs.length - 1].content) * 0.9;
      refs = refs.slice(0, -1);
    }
    measured = await count(withRefs(refs));
  }
  if (measured.tokens > budget)
    throw new ProviderError("local", "bad_request", `context_overflow: the official rubric, question and response need ${measured.tokens} prompt tokens; the local model allows ${budget}`);
  const dropped = context.references.local.length - refs.length;
  if (dropped) log.info({ event: "local-references-trimmed", kept: refs.length, dropped, promptTokens: measured.tokens, budget, exact: measured.exact });
  return { ...build(withRefs(refs)), referenceIds: refs.map((r) => r.id), referencesUsed: refs.length, promptTokens: measured.tokens, exactCount: measured.exact, budget };
}

async function completedOutputs<T>(jobId: string, prefix: string) {
  const r = await rows<{ role: string; output: T }>(sql`select role, output from assessment_runs where job_id = ${jobId} and role like ${`${prefix}:%`} and status = 'completed'`);
  return Object.fromEntries(r.map((x) => [x.role.split(":")[1], x.output])) as Partial<Record<ReviewProvider, T>>;
}

/** Executors for the worker: independent review, cross-review and consolidation of Writing. */
export function writingExecutors(ctx: Ctx): Record<"review" | "cross" | "consolidate", Executor> {
  return {
    async review(run, job, signal) {
      const which = run.provider as ReviewProvider;
      const base = job.context as WritingContext;
      const s = settings(which, ctx.config);
      const evidence =
        base.task.module === "Academic" && base.task.task === 1
          ? await reviewerEvidence(job, ctx, which, s.model)
          : null;
      const visual = evidence?.original;
      const context = { ...base, structured: evidence?.structured };
      // Gemini keeps the calibrated standard format; the local reviewer may use the concise one.
      const style = which === "local" ? ctx.config.LOCAL_AI_OUTPUT_STYLE : "standard";
      const schema = reviewSchema(style);
      const { system, messages, model, referenceIds } =
        which === "local"
          ? await fitLocalModel(
              ctx,
              context,
              s.maxOutputTokens,
              (c) => reviewMessages(c, "local", visual ?? undefined, style),
              jsonSchemaOf(schema),
            )
          : {
              ...reviewMessages(context, which, visual ?? undefined),
              model: s.model,
              referenceIds: context.references.cloud.map((h) => h.id),
            };
      const result = await generateStructured(
        providerFor(ctx, which, "assessment", job),
        {
          purpose: "assessment",
          system,
          messages,
          signal,
          ...s,
          model,
          ...(which === "local" ? { onStage: stageEvents(job.id, run.role) } : {}),
        },
        schema,
        ctx.config.AI_MAX_REPAIR_ATTEMPTS,
        { jobId: job.id, role: run.role },
      );
      if (!visual && !context.structured) result.value.claims = undefined;
      const validated = validateReview(context, result.value);
      return {
        output: validated,
        model: result.model,
        modelVersion: result.modelVersion,
        usage: {
          ...result.usage,
          repairs: result.repairs,
          referenceIds,
          sawVisual: Boolean(visual),
          evidence: evidence?.audit,
        },
      };
    },
    async cross(run, job, signal) {
      const which = run.provider as ReviewProvider;
      const other: ReviewProvider = which === "gemini" ? "local" : "gemini";
      const context = job.context as WritingContext;
      const reviews = await completedOutputs<ValidatedReview>(job.id, "review");
      const d = writingDisagreement(
        reviews as Record<ReviewProvider, ValidatedReview>,
        ctx.config.AI_DISAGREEMENT_THRESHOLD,
      );
      const s = settings(which, ctx.config);
      const build = (c: WritingContext) =>
        crossReviewMessages(
          c,
          reviews[which] as ValidatedReview,
          reviews[other] as ValidatedReview,
          d.reasons,
          d.criteria,
        );
      const { system, messages, model } =
        which === "local"
          ? await fitLocalModel(ctx, context, 2_500, build, jsonSchemaOf(crossReview))
          : { ...build(context), model: s.model };
      const result = await generateStructured(
        providerFor(ctx, which, "cross_review", job),
        {
          purpose: "cross_review",
          system,
          messages,
          signal,
          model,
          maxOutputTokens: which === "local" ? 2_500 : 4_000,
        },
        crossReview,
        ctx.config.AI_MAX_REPAIR_ATTEMPTS,
        { jobId: job.id, role: run.role },
      );
      // Targeted: criteria outside the dispute keep the reviewer's original band, whatever the model says.
      const own = (reviews[which] as ValidatedReview).criteria;
      const value: CrossReview = {
        ...result.value,
        criteria: result.value.criteria.map((c) => {
          const original = own.find((o) => o.criterion === c.criterion);
          const locked = d.criteria.length > 0 && !d.criteria.includes(c.criterion) && original;
          return {
            ...c,
            ...(locked ? { band: original.band, changed: false } : {}),
            evidence: c.evidence.filter((q) => locate(context.response, q)),
          };
        }),
      };
      return { output: value, model: result.model, modelVersion: result.modelVersion, usage: result.usage };
    },
    async consolidate(run, job, signal) {
      const which = run.provider as ReviewProvider;
      const context = job.context as WritingContext;
      const reviews = await completedOutputs<ValidatedReview>(job.id, "review");
      const crosses = await completedOutputs<CrossReview>(job.id, "cross");
      const finals = Object.fromEntries(
        Object.entries(crosses).map(([p, c]) => [
          p,
          Object.fromEntries((c as CrossReview).criteria.map((x) => [x.criterion, x.band])),
        ]),
      );
      // Consolidation may only send cloud-eligible material to Gemini. A local review written from private references or
      // local visual data is not: it stays in the report and out of the request, also when no local model is left.
      const seen = mayRead(which, job, reviews, crosses);
      const received = context.task.module === "Academic" && context.task.task === 1
        ? await rows<{ provider: ReviewProvider; image: boolean; structured: boolean }>(sql`select provider,
          (usage->>'sawVisual')::boolean image,(usage->'evidence'->>'structured')::boolean structured from assessment_runs
          where job_id=${job.id} and role like 'review:%' and status='completed' order by provider`)
        : [];
      const [informed, another] = received.filter((r) => r.image || r.structured);
      const only = informed && !another ? informed.provider : null;
      const build = (c: WritingContext) => consolidationMessages(c, seen.reviews, seen.crosses, only);
      const { system, messages, model } =
        which === "local"
          ? await fitLocalModel(ctx, context, 3_000, build, jsonSchemaOf(consolidation))
          : { ...build(context), model: ctx.config.GEMINI_RECONCILIATION_MODEL };
      const result = await generateStructured(
        providerFor(ctx, which, "consolidation", job),
        {
          purpose: "consolidation",
          system,
          messages,
          signal,
          model,
          maxOutputTokens: which === "gemini" ? 8_000 : 3_000,
        },
        consolidation,
        ctx.config.AI_MAX_REPAIR_ATTEMPTS,
        { jobId: job.id, role: run.role },
      );
      const used = which === "gemini" ? context.references.cloud : context.references.local;
      const report = buildReport(
        context,
        reviews,
        finals,
        result.value,
        used.filter((h) => h.kind === "examiner_script" || h.kind === "key_criteria"),
        only,
      );
      if (received.length) {
        report.limitations.unshift(
          ...received.map((r) => {
            const parts = [r.image ? "the original visual" : "", r.structured ? "verified structured data" : ""].filter(
              Boolean,
            );
            return parts.length
              ? `${r.provider} received ${parts.join(" and ")}. Visual interpretation can be wrong.`
              : `${r.provider} received text only and could not check visual facts.`;
          }),
        );
      }
      return { output: report, model: result.model, modelVersion: result.modelVersion, usage: result.usage };
    },
  };
}

/** Never export local visual findings or private retrieval through a second review. The same rule in SQL: `madeHere` in the tutor's contexts. */
const privateReview = (job: Job) => {
  const c = job.context as WritingContext;
  return job.skill === "writing" && job.mode === "dual" && !!(c?.referenceDifferences?.length || (c?.visual && !c.visual.cloudEligible));
};

/** The reviews and second looks this provider may read to write the report. */
export function mayRead<R, C>(which: ReviewProvider, job: Job, reviews: Partial<Record<ReviewProvider, R>>, crosses: Partial<Record<ReviewProvider, C>>) {
  if (which !== "gemini" || !privateReview(job)) return { reviews, crosses };
  if (!reviews.gemini) throw new ProviderError(which, "unsupported", "The only review was written from private material");
  return { reviews: { gemini: reviews.gemini } as typeof reviews, crosses: {} as typeof crosses };
}

/** Orchestrator handlers for Writing jobs. */
/** One review is the whole report when only one was asked for (this server only, or Gemini only). */
const oneReview = (job: Job) => (job.mode === "dual" ? "partially_completed" : "completed");

export function writingHandlers(ctx: Ctx): Handlers {
  return {
    async available(job) {
      const [j] = await rows<{ consent_version: string | null }>(
        sql`select consent_version from assessment_jobs where id = ${job.id}`,
      );
      return decide(
        "writing",
        { owner: job.owner, subject: job.owner, cloudConsent: !!j?.consent_version, localOnly: job.mode === "local" },
        {
          local: ctx.providers.local?.provider.capabilities(),
          gemini: ctx.providers.gemini?.provider.capabilities(),
          mode: job.mode,
        },
      ).providers;
    },
    prepare: (job) => prepareWriting(job, [], ctx.config.AI_ATLAS_VISUAL_CLOUD_ENABLED),
    disagreement: (_job, reviews) => {
      const d = writingDisagreement(
        reviews as Record<ReviewProvider, ValidatedReview>,
        ctx.config.AI_DISAGREEMENT_THRESHOLD,
      );
      return {
        crossReview:
          !privateReview(_job) &&
          ctx.config.AI_CROSS_REVIEW_ENABLED &&
          ctx.config.AI_MAX_CROSS_REVIEW_ROUNDS > 0 &&
          d.crossReview,
        reasons: d.reasons,
      };
    },
    consolidator: (_job, available) =>
      privateReview(_job) && available.includes("local") ? "local" : available.includes("gemini") ? "gemini" : "local",
    outcome: (job, consolidated) => {
      const report = consolidated as WritingReport;
      if (!report.dual) return oneReview(job);
      return report.criteria.some((c) => c.agreement === "unresolved") ? "completed_with_uncertainty" : "completed";
    },
  };
}

// Speaking ---------------------------------------------------------------------------------------


async function recordingFile(config: AIConfig, relative: string) {
  const root = await realStored(config.AI_STORAGE_PATH);
  const file = resolveStored(root, relative);
  if (!file.startsWith(root + sepStored)) throw new Error("Recording outside storage");
  return file;
}

export async function prepareSpeaking(job: Job): Promise<SpeakingContext> {
  const [rev] = await rows<{ prompt: { question: string; part: number; scope: SpeakingContext["scope"] }; audio_id: string | null; response: string }>(
    sql`select prompt, audio_id, response from submission_revisions where id = ${job.revision_id} and owner=${job.owner}`,
  );
  if (!rev.audio_id) throw new Error("No recording for this Speaking assessment");
  const [rec] = await rows<{ duration_s: number }>(sql`select duration_s::float8 from speech_recordings where id = ${rev.audio_id}`);
  const rubric = await officialRubric({ skill: "speaking" });
  return {
    rubricVersion: rubric.id,
    rubric: { ...rubricRef(rubric), text: rubricText(rubric) },
    promptVersion: SPEAKING_PROMPT_VERSION,
    scope: rev.prompt.scope,
    part: (rev.prompt.part as 1 | 2 | 3) ?? 1,
    question: rev.prompt.question,
    recordingId: rev.audio_id,
    durationSeconds: rec?.duration_s ?? 0,
    transcript: null,
    measurements: null,
    references: { cloud: [], local: [] },
  };
}

/** Machine transcript and measurements, computed once per recording and stored. */
async function ensureTranscript(config: AIConfig, recordingId: string) {
  const [rec] = await rows<{ path: string; mime: string; duration_s: number }>(sql`select path, mime, duration_s::float8 from speech_recordings where id = ${recordingId}`);
  if (!rec) throw new Error("Recording was deleted");
  const file = await recordingFile(config, rec.path);
  let [t] = await rows<{ text: string }>(sql`select text from speech_transcripts where recording_id = ${recordingId} and kind = 'machine' order by created desc limit 1`);
  if (!t && config.AI_TEST_PROVIDERS === "scripted") {
    const segments = [{ start: 0, end: 1.6, text: "This is a scripted test" }, { start: 1.6, end: 3.2, text: "transcript of the answer." }];
    await rows(sql`insert into speech_transcripts(recording_id, kind, engine, text, segments, processing_ms)
      values(${recordingId}, 'machine', 'scripted-test', 'This is a scripted test transcript of the answer.', ${JSON.stringify(segments)}, 1)`);
    t = { text: "This is a scripted test transcript of the answer." };
  }
  if (!t) {
    if (!config.STT_ENABLED) throw new ProviderError("local", "unsupported", "No local speech recognition is configured, so the local model cannot review this recording");
    const began = Date.now();
    const r = await transcribe({ baseUrl: config.STT_BASE_URL, apiKey: config.STT_API_KEY, model: config.STT_MODEL, timeoutMs: config.STT_TIMEOUT_MS }, file, rec.mime);
    const ms = Date.now() - began;
    // Verbatim: hesitations, repetitions and self-corrections stay as recognised; nothing is tidied.
    await rows(sql`insert into speech_transcripts(recording_id, kind, engine, engine_version, text, segments, processing_ms)
      values(${recordingId}, 'machine', ${r.engine}, ${r.engineVersion ?? config.STT_MODEL}, ${r.text}, ${r.segments ? JSON.stringify(r.segments) : null}, ${ms})`);
    log.info({ event: "stt-done", recording: recordingId, ms, audioSeconds: rec.duration_s, segments: r.segments?.length ?? 0 });
    t = { text: r.text };
  }
  let [m] = await rows<{ measurements: Record<string, unknown> }>(sql`select measurements from speech_measurements where recording_id = ${recordingId}`);
  if (!m) {
    const measurements = await measure(file, rec.duration_s, t.text);
    await rows(sql`insert into speech_measurements(recording_id, version, measurements) values(${recordingId}, ${measurements.version}, ${JSON.stringify(measurements)})
      on conflict (recording_id) do nothing`);
    m = { measurements };
  }
  return { transcript: t.text, measurements: m.measurements, file, mime: rec.mime };
}

/** Speaking transcripts stored for a recording, with timestamps when the recogniser gave them. */
async function storedTranscript(recordingId: string) {
  const [t] = await rows<{ text: string; segments: { start: number; end: number; text: string }[] | null; engine: string; engine_version: string | null; processing_ms: number | null }>(
    sql`select text, segments, engine, engine_version, processing_ms from speech_transcripts where recording_id = ${recordingId} and kind = 'machine' order by created desc limit 1`,
  );
  return t ?? null;
}

function speakingExecutors(ctx: Ctx): Record<"review" | "cross" | "consolidate" | "transcribe", Executor> {
  return {
    /** Local speech recognition and waveform measurements (CPU, loopback); the local review waits for it. */
    async transcribe(_run, job) {
      const context = job.context as SpeakingContext;
      void event(job.id, "transcribe:stt", "generating", "Transcribing speech").catch(() => undefined);
      const t = await ensureTranscript(ctx.config, context.recordingId);
      const stored = await storedTranscript(context.recordingId);
      return {
        output: { words: (t.transcript.match(/\S+/gu) ?? []).length, segments: stored?.segments?.length ?? 0 },
        model: stored?.engine ?? "stt",
        modelVersion: stored?.engine_version ?? null,
        usage: { processingMs: stored?.processing_ms ?? null, audioSeconds: context.durationSeconds },
      };
    },
    async review(run, job, signal) {
      const which = run.provider as ReviewProvider;
      const context = job.context as SpeakingContext;
      if (which === "gemini") {
        const [rec] = await rows<{ path: string; mime: string }>(sql`select path, mime from speech_recordings where id = ${context.recordingId}`);
        if (!rec) throw new ProviderError("gemini", "bad_request", "Recording was deleted");
        const audio = { mime: rec.mime, data: await readStored(await recordingFile(ctx.config, rec.path)) };
        const { system, messages } = speakingMessages(context, "gemini", audio);
        const r = await generateStructured(providerFor(ctx, "gemini", "assessment", job), { purpose: "assessment", system, messages, signal, model: ctx.config.GEMINI_ASSESSMENT_MODEL, maxOutputTokens: 10_000 }, speakingReview, ctx.config.AI_MAX_REPAIR_ATTEMPTS, { jobId: job.id, role: run.role });
        return { output: validateSpeaking(context, r.value, true), model: r.model, modelVersion: r.modelVersion, usage: { ...r.usage, repairs: r.repairs, audioSeconds: context.durationSeconds, audioBytes: audio.data.length } };
      }
      const t = await ensureTranscript(ctx.config, context.recordingId);
      const stored = await storedTranscript(context.recordingId);
      const withText = { ...context, transcript: t.transcript, segments: stored?.segments ?? null, measurements: t.measurements };
      // 2,500 was too small: the Phase 5.1 benchmark saw the reply cut off at that limit (both attempts at 64k).
      const out = LOCAL_SPEAKING_MAX_OUTPUT_TOKENS;
      const { system, messages, model } = await fitLocalModel(ctx, withText, out, (c) => speakingMessages(c, "local"), jsonSchemaOf(speakingReview));
      const r = await generateStructured(providerFor(ctx, "local", "assessment", job), { purpose: "assessment", system, messages, signal, model, maxOutputTokens: out, onStage: stageEvents(job.id, run.role) }, speakingReview, ctx.config.AI_MAX_REPAIR_ATTEMPTS, { jobId: job.id, role: run.role });
      return { output: validateSpeaking(withText, r.value, false), model: r.model, modelVersion: r.modelVersion, usage: { ...r.usage, repairs: r.repairs } };
    },
    async cross() {
      throw new Error("Speaking has no cross-review step");
    },
    async consolidate(_run, job) {
      const context = job.context as SpeakingContext;
      const reviews = await completedOutputs<ValidatedSpeakingReview>(job.id, "review");
      const t = await storedTranscript(context.recordingId);
      const [m] = await rows<{ measurements: Record<string, unknown> }>(sql`select measurements from speech_measurements where recording_id = ${context.recordingId}`);
      const report = consolidateSpeaking(
        { ...context, transcript: t?.text ?? null, measurements: m?.measurements ?? null },
        reviews,
        ctx.config.AI_DISAGREEMENT_THRESHOLD,
        t ? { segments: t.segments, engine: t.engine, engineVersion: t.engine_version, processingMs: t.processing_ms } : null,
        job.mode,
      );
      return { output: report, model: "deterministic", modelVersion: "speaking-consolidation-1" };
    },
  };
}

/** Executors for every assessment skill. */
export function assessmentExecutors(ctx: Ctx): Record<"review" | "cross" | "consolidate" | "transcribe", Executor> {
  const writing = writingExecutors(ctx);
  const speaking = speakingExecutors(ctx);
  const pick = (kind: "review" | "cross" | "consolidate"): Executor => (run, job, signal) =>
    (job.skill === "speaking" ? speaking : writing)[kind](run, job, signal);
  return { review: pick("review"), cross: pick("cross"), consolidate: pick("consolidate"), transcribe: speaking.transcribe };
}

/** Speech recognition runs as its own provider ("stt", CPU) when a recogniser is configured. */
const hasStt = (config: AIConfig) => config.STT_ENABLED || config.AI_TEST_PROVIDERS === "scripted";

/** Per-provider concurrency for the worker (all workers combined). */
export function workerLimits({ config, providers }: Ctx): Record<string, number> {
  return {
    ...(providers.gemini ? { gemini: Math.max(1, config.GEMINI_MAX_CONCURRENT_REQUESTS) } : {}),
    ...(providers.local ? { local: Math.max(1, config.LOCAL_AI_MAX_CONCURRENT_REQUESTS) } : {}),
    ...(hasStt(config) ? { stt: 1 } : {}),
  };
}

/** Orchestrator handlers for every assessment skill. */
export function assessmentHandlers(ctx: Ctx): Handlers {
  const writing = writingHandlers(ctx);
  return {
    async available(job) {
      if (job.skill !== "speaking") return writing.available(job);
      // A recording goes to Gemini only with recording-specific consent recorded on the job and the
      // server's audio switch on. The Writing consent never counts.
      const [j] = await rows<{ consent_version: string | null }>(
        sql`select consent_version from assessment_jobs where id=${job.id}`,
      );
      const audioConsent = ctx.config.GEMINI_AUDIO_ENABLED && j?.consent_version === AUDIO_CONSENT_VERSION;
      return decide(
        "speaking",
        { owner: job.owner, subject: job.owner, cloudConsent: audioConsent, localOnly: job.mode === "local" },
        {
          mode: job.mode,
          local: ctx.providers.local?.provider.capabilities(),
          gemini: ctx.providers.gemini?.provider.capabilities(),
          audioConsent,
        },
      ).providers;
    },
    preRuns: (job) =>
      job.skill === "speaking" && hasStt(ctx.config)
        ? [{ role: "transcribe:stt", provider: "stt", detail: "Waiting to transcribe speech" }]
        : [],
    prepare: (job) => (job.skill === "speaking" ? prepareSpeaking(job) : prepareWriting(job)),
    disagreement: (job, reviews) =>
      job.skill === "speaking" ? { crossReview: false, reasons: [] } : writing.disagreement(job, reviews),
    consolidator: writing.consolidator,
    outcome: (job, consolidated, ok) => {
      if (job.skill !== "speaking") return writing.outcome(job, consolidated, ok);
      const report = consolidated as { dual: boolean; criteria: { providerBands: Record<string, number | null> }[] };
      if (!report.dual) return oneReview(job);
      const disputed = report.criteria.some((c) => {
        const v = Object.values(c.providerBands).filter((b): b is number => b !== null);
        return v.length === 2 && Math.abs(v[0] - v[1]) >= ctx.config.AI_DISAGREEMENT_THRESHOLD;
      });
      return disputed ? "completed_with_uncertainty" : "completed";
    },
  };
}
