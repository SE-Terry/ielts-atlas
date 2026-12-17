import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { checkedAsset } from "../../database/assets";
import { rows, sql } from "../../database";
import type { AIConfig } from "../config";
import { metered } from "../gateway";
import type { Providers } from "../index";
import type { Handlers, Job, ReviewProvider } from "../orchestrator";
import { type Hit, rubricChunks, search } from "../retrieval";
import { generateStructured } from "../structured";
import type { Executor } from "../worker";
import { RUBRIC_VERSION, type WritingTask } from "./rubric";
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
  writingReview,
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
  const [r] = await rows<Revision>(sql`select id, owner, skill, prompt_id, prompt, response, words from submission_revisions where id = ${job.revision_id}`);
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
      const n = String(page ?? a.pages?.[0] ?? 1);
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

/** Assessment context, computed once per job and shared by both independent reviews. */
export async function prepareWriting(job: Job, excludedRecords: string[] = []): Promise<WritingContext> {
  const rev = await revisionOf(job);
  const task: WritingTask = { module: rev.prompt.module === "General Training" ? "General Training" : "Academic", task: rev.prompt.task === 1 ? 1 : 2 };
  const taskKey = task.task === 1 ? "task1" : "task2";
  const [policy] = await rows<{ cloud_eligible: boolean }>(sql`select cloud_eligible from ai_source_policy where source = ${rev.prompt.source}`);
  const exclude = (hits: Hit[]) => hits.filter((h) => !excludedRecords.includes(h.record));
  const query = `${rev.prompt.question} ${rev.response.slice(0, 600)}`;
  const rubricCloud = await rubricChunks("writing", taskKey, true);
  const rubricLocal = await rubricChunks("writing", taskKey, false);
  const extraCloud = exclude(await search(query, { skill: "writing", task: taskKey, module: task.module, kinds: ["examiner_script", "key_criteria"], external: true }, 3));
  const extraLocal = exclude(await search(query, { skill: "writing", task: taskKey, module: task.module, kinds: ["examiner_script", "key_criteria", "phrase"], external: false }, 4));
  const cloud = [...rubricCloud, ...extraCloud];
  const local = [...rubricLocal, ...extraLocal];
  const privateOnly = local.filter((h) => h.localOnly).length;
  return {
    rubricVersion: RUBRIC_VERSION,
    promptVersion: WRITING_PROMPT_VERSION,
    task,
    question: rev.prompt.question,
    response: rev.response,
    words: rev.words,
    visual: rev.prompt.asset ? { asset: rev.prompt.asset, mime: "image/png", cloudEligible: policy?.cloud_eligible ?? false } : null,
    references: { cloud, local },
    referenceDifferences: privateOnly
      ? [`The local review also used ${privateOnly} private reference item(s) that are never sent to Google, so the two reviewers saw slightly different reference material.`]
      : [],
    excludedRecords,
  };
}

type Ctx = { config: AIConfig; providers: Providers };

function providerFor({ config, providers }: Ctx, which: ReviewProvider, purpose: "assessment" | "cross_review" | "consolidation", job: Job) {
  const p = providers[which];
  if (!p) throw new Error(`${which} provider is not configured`);
  return metered(config, p.provider, p.limiter, { purpose, owner: job.owner, jobId: job.id });
}

const settings = (which: ReviewProvider, config: AIConfig) =>
  which === "gemini"
    ? { model: config.GEMINI_ASSESSMENT_MODEL, maxOutputTokens: 12_000 }
    : { model: config.LOCAL_AI_MODEL, maxOutputTokens: 5_000 };

async function completedOutputs<T>(jobId: string, prefix: string) {
  const r = await rows<{ role: string; output: T }>(sql`select role, output from assessment_runs where job_id = ${jobId} and role like ${`${prefix}:%`} and status = 'completed'`);
  return Object.fromEntries(r.map((x) => [x.role.split(":")[1], x.output])) as Partial<Record<ReviewProvider, T>>;
}

/** Executors for the worker: independent review, cross-review and consolidation of Writing. */
export function writingExecutors(ctx: Ctx): Record<"review" | "cross" | "consolidate", Executor> {
  return {
    async review(run, job, signal) {
      const which = run.provider as ReviewProvider;
      const context = job.context as WritingContext;
      const visual = which === "gemini" && context.visual?.cloudEligible ? await visualBytes(context.visual.asset, null) : null;
      const { system, messages } = reviewMessages(context, which, visual ?? undefined);
      const s = settings(which, ctx.config);
      const result = await generateStructured(providerFor(ctx, which, "assessment", job), { purpose: "assessment", system, messages, signal, ...s }, writingReview, ctx.config.AI_MAX_REPAIR_ATTEMPTS);
      const validated = validateReview(context, result.value);
      return { output: validated, model: result.model, modelVersion: result.modelVersion, usage: { ...result.usage, repairs: result.repairs, sawVisual: Boolean(visual) } };
    },
    async cross(run, job, signal) {
      const which = run.provider as ReviewProvider;
      const other: ReviewProvider = which === "gemini" ? "local" : "gemini";
      const context = job.context as WritingContext;
      const reviews = await completedOutputs<ValidatedReview>(job.id, "review");
      const d = writingDisagreement(reviews as Record<ReviewProvider, ValidatedReview>, ctx.config.AI_DISAGREEMENT_THRESHOLD);
      const { system, messages } = crossReviewMessages(context, reviews[which] as ValidatedReview, reviews[other] as ValidatedReview, d.reasons);
      const s = settings(which, ctx.config);
      const result = await generateStructured(providerFor(ctx, which, "cross_review", job), { purpose: "cross_review", system, messages, signal, model: s.model, maxOutputTokens: 4_000 }, crossReview, ctx.config.AI_MAX_REPAIR_ATTEMPTS);
      const value: CrossReview = {
        ...result.value,
        criteria: result.value.criteria.map((c) => ({ ...c, evidence: c.evidence.filter((q) => locate(context.response, q)) })),
      };
      return { output: value, model: result.model, modelVersion: result.modelVersion, usage: result.usage };
    },
    async consolidate(run, job, signal) {
      const which = run.provider as ReviewProvider;
      const context = job.context as WritingContext;
      const reviews = await completedOutputs<ValidatedReview>(job.id, "review");
      const crosses = await completedOutputs<CrossReview>(job.id, "cross");
      const finals = Object.fromEntries(Object.entries(crosses).map(([p, c]) => [p, Object.fromEntries((c as CrossReview).criteria.map((x) => [x.criterion, x.band]))]));
      // Consolidation may only send cloud-eligible material to Gemini: reviews and the learner's own text qualify.
      const { system, messages } = consolidationMessages(context, reviews, crosses);
      const result = await generateStructured(
        providerFor(ctx, which, "consolidation", job),
        { purpose: "consolidation", system, messages, signal, model: which === "gemini" ? ctx.config.GEMINI_RECONCILIATION_MODEL : ctx.config.LOCAL_AI_MODEL, maxOutputTokens: which === "gemini" ? 8_000 : 4_000 },
        consolidation,
        ctx.config.AI_MAX_REPAIR_ATTEMPTS,
      );
      const used = which === "gemini" ? context.references.cloud : context.references.local;
      const report = buildReport(context, reviews, finals, result.value, used.filter((h) => h.kind === "examiner_script" || h.kind === "key_criteria"));
      return { output: report, model: result.model, modelVersion: result.modelVersion, usage: result.usage };
    },
  };
}

/** Orchestrator handlers for Writing jobs. */
export function writingHandlers(ctx: Ctx): Handlers {
  return {
    async available(job) {
      const out: ReviewProvider[] = [];
      if (ctx.providers.gemini && job.mode !== "local") {
        const [j] = await rows<{ consent_version: string | null }>(sql`select consent_version from assessment_jobs where id = ${job.id}`);
        if (j?.consent_version) out.push("gemini");
      }
      if (ctx.providers.local && job.mode !== "cloud") out.push("local");
      return out;
    },
    prepare: (job) => prepareWriting(job),
    disagreement: (_job, reviews) => {
      const d = writingDisagreement(reviews as Record<ReviewProvider, ValidatedReview>, ctx.config.AI_DISAGREEMENT_THRESHOLD);
      return { crossReview: ctx.config.AI_CROSS_REVIEW_ENABLED && ctx.config.AI_MAX_CROSS_REVIEW_ROUNDS > 0 && d.crossReview, reasons: d.reasons };
    },
    consolidator: (_job, available) => (available.includes("gemini") ? "gemini" : "local"),
    outcome: (_job, consolidated) => {
      const report = consolidated as WritingReport;
      if (!report.dual) return "partially_completed";
      return report.criteria.some((c) => c.agreement === "unresolved") ? "completed_with_uncertainty" : "completed";
    },
  };
}
