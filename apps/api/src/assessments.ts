import {disclosure} from "../../../packages/ai/assessment/evidence";
import { createHash } from "node:crypto";
import { z } from "zod";
import { AUDIO_CONSENT_VERSION, aiAccess, aiConfig, CLOUD_CONSENT_VERSION, createProviders, embeddingOptions, geminiPause, WRITING_CONSENTS } from "../../../packages/ai";
import { useEmbeddings } from "../../../packages/ai/retrieval";
import { RUBRIC_VERSION } from "../../../packages/ai/assessment/rubric";
import { WRITING_PROMPT_VERSION } from "../../../packages/ai/assessment/writing";
import { SPEAKING_PROMPT_VERSION } from "../../../packages/ai/assessment/speaking";
import { cancelJob, retryUnfinished, TERMINAL_JOB } from "../../../packages/ai/queue";
import * as c from "../../../packages/contracts";
import { db, rows, sql } from "../../../packages/database";
import { limit, one, Problem, route } from "./routes";

/**
 * Learner-facing AI assessment API. Every query filters on the session's account; another
 * learner's ids return 404. The HTTP request only saves the submission and queues the job;
 * the assessment worker does the AI work in the background.
 */

export const config = aiConfig();
export const providers = createProviders(config);
useEmbeddings(embeddingOptions(config));
const expected: [number, number] = [config.AI_ASSESSMENT_EXPECTED_MINUTES_MIN, config.AI_ASSESSMENT_EXPECTED_MINUTES_MAX];
const speakingExpected: [number, number] = [config.AI_SPEAKING_EXPECTED_MINUTES_MIN, config.AI_SPEAKING_EXPECTED_MINUTES_MAX];
/** Speaking routes the server offers: Gemini hears audio only with its own switch; local-only needs STT and the local model. */
const speakingRoutes = {
  cloudAudio: Boolean(providers.gemini) && config.GEMINI_AUDIO_ENABLED,
  localOnly: Boolean(providers.local) && config.AI_SPEAKING_LOCAL_ENABLED && (config.STT_ENABLED || config.AI_TEST_PROVIDERS === "scripted"),
};

export async function preferences(owner: string) {
  const [p] = await rows<{
    mode: "dual" | "local" | "cloud";
    cloud_consent_version: string | null;
    cloud_consent_at: string | null;
    audio_consent_version: string | null;
    audio_consent_at: string | null;
  }>(
    sql`select mode, cloud_consent_version, cloud_consent_at::text, audio_consent_version, audio_consent_at::text from learner_ai_preferences where owner = ${owner}`,
  );
  const consent = WRITING_CONSENTS.includes(p?.cloud_consent_version ?? "");
  const audioConsent = p?.audio_consent_version === AUDIO_CONSENT_VERSION;
  const access = aiAccess(config, owner);
  return {
    mode: p?.mode ?? (consent ? config.AI_ASSESSMENT_DEFAULT_MODE : "local"),
    cloudConsent: consent,
    tutorConsent: p?.cloud_consent_version === CLOUD_CONSENT_VERSION,
    consentVersion: p?.cloud_consent_version ?? null,
    consentAt: p?.cloud_consent_at ?? null,
    currentConsentVersion: CLOUD_CONSENT_VERSION,
    providers: { gemini: Boolean(providers.gemini), local: Boolean(providers.local) },
    enabled: access.writing && Boolean(providers.gemini || providers.local),
    speakingAudio: access.speaking && (speakingRoutes.cloudAudio || speakingRoutes.localOnly),
    audioConsent,
    audioConsentAt: audioConsent ? (p?.audio_consent_at ?? null) : null,
    currentAudioConsentVersion: AUDIO_CONSENT_VERSION,
    speaking: { ...speakingRoutes, expectedMinutes: speakingExpected },
    tutor: access.tutor && Boolean(providers.gemini || providers.local),
    vocabularyNotes: access.enrichment,
    dualReview: config.AI_DUAL_REVIEW_ENABLED,
    expectedMinutes: expected,
    limits: { dailyAssessments: config.AI_USER_DAILY_ASSESSMENT_LIMIT, maxPending: config.AI_USER_MAX_PENDING_ASSESSMENTS, maxWords: config.AI_MAX_ESSAY_WORDS },
  };
}

/**
 * 503 when AI is switched off for the whole server (kill switch or feature off); 403 when it is
 * on but this learner is not on the list (AI_BETA_USERS; normally everyone). Thrown before any job, upload or provider call.
 */
export function notAvailable(owner: string, what: string): never {
  if (config.AI_ENABLED && !aiAccess(config, owner).eligible) throw new Problem(403, `${what} is not available for your account`);
  throw new Problem(503, `${what} is not available on this server yet`);
}

/** Consent decides whether Gemini may be used; AI_DUAL_REVIEW_ENABLED=false narrows dual to one reviewer. */
function effectiveMode(prefs: { cloudConsent: boolean; mode: "dual" | "local" | "cloud" }): "dual" | "local" | "cloud" {
  const mode = prefs.cloudConsent ? prefs.mode : "local";
  if (mode === "dual" && !config.AI_DUAL_REVIEW_ENABLED) return providers.local ? "local" : "cloud";
  return mode;
}

const shown = async (owner: string) => ({ ...(await preferences(owner)), geminiPause: providers.gemini ? await geminiPause(config) : null });
route("GET", "me/ai", c.empty, c.empty, c.aiPreferences, ({ owner }) => shown(owner));

route("PUT", "me/ai", c.empty, c.aiPreferencesUpdate, c.aiPreferences, async ({ owner, q }) => {
  // Any mode that uses Gemini needs the learner's current consent; withdrawing consent means local only.
  if (q.mode !== "local" && !q.cloudConsent) throw new Problem(400, "Sending work to Google Gemini needs your consent");
  await rows(sql`
    insert into learner_ai_preferences(owner, mode, cloud_consent_version, cloud_consent_at, updated)
    values(${owner}, ${q.cloudConsent ? q.mode : "local"}, ${q.cloudConsent ? CLOUD_CONSENT_VERSION : null}, ${q.cloudConsent ? sql`now()` : null}, now())
    on conflict(owner) do update set mode = excluded.mode, cloud_consent_version = excluded.cloud_consent_version,
      cloud_consent_at = case when excluded.cloud_consent_version is null then null
                              when learner_ai_preferences.cloud_consent_version = excluded.cloud_consent_version then learner_ai_preferences.cloud_consent_at
                              else now() end,
      updated = now()`);
  return shown(owner);
});

/** Recording-specific consent: only this changes it; the Writing consent above never implies it. */
route("PUT", "me/ai/audio", c.empty, c.aiAudioConsentUpdate, c.aiPreferences, async ({ owner, q }) => {
  await rows(sql`
    insert into learner_ai_preferences(owner, mode, audio_consent_version, audio_consent_at, updated)
    values(${owner}, 'local', ${q.audioConsent ? AUDIO_CONSENT_VERSION : null}, ${q.audioConsent ? sql`now()` : null}, now())
    on conflict(owner) do update set audio_consent_version = excluded.audio_consent_version,
      audio_consent_at = case when excluded.audio_consent_version is null then null
                              when learner_ai_preferences.audio_consent_version = excluded.audio_consent_version then learner_ai_preferences.audio_consent_at
                              else now() end,
      updated = now()`);
  return shown(owner);
});

const summary = sql`
  select j.id, r.session_id session, j.skill, j.mode, j.status, j.created::text, j.finished::text,
         r.prompt->>'question' question, r.prompt->>'area' area,
         (j.result->>'estimatedTaskBand')::float8 "estimatedTaskBand"
  from assessment_jobs j join submission_revisions r on r.id = j.revision_id`;

/**
 * Request one assessment. Idempotent per answer and review mode. Shared with Phase 8 exams, so the
 * learner's consent, limits and duplicate protection are the same wherever the request comes from.
 */
export async function startAssessment(owner: string, q: z.infer<typeof c.assessmentStart>) {
  const prefs = await preferences(owner);
  if (!prefs.enabled && !prefs.speakingAudio) notAvailable(owner, "AI assessment");
  const [s] = await rows<{ id: string; skill: string; status: string; payload: { kind: string; responses?: string[] } | null; entity: string | null; prompt_index: number | null }>(sql`
    select p.id, p.skill, p.status, s.payload, sel.entity, sel.prompt_index from practices p
    left join submissions s on s.session_id = p.id
    left join selections sel on sel.session_id = p.id and sel.ordinal = ${q.ordinal}
    where p.id = ${q.session} and p.owner = ${owner}`);
  if (!s) throw new Problem(404, "Not found");
  if (s.skill === "speaking") return startSpeaking(owner, q.session, q.ordinal, prefs, s, q.localOnly ?? false);
  if (s.skill !== "writing") throw new Problem(400, "Only Writing and Speaking practice can be assessed");
  if (!prefs.enabled) notAvailable(owner, "Writing assessment");
  if (s.status !== "completed" || s.payload?.kind !== "written") throw new Problem(409, "Submit the practice before asking for an assessment");
  const response = s.payload.responses?.[q.ordinal]?.trim() ?? "";
  if (!response || !s.entity) throw new Problem(400, "There is no answer to assess");
  const words = response.match(/\S+/gu)?.length ?? 0;
  if (words < 20) throw new Problem(400, "The answer is too short to assess");
  if (words > config.AI_MAX_ESSAY_WORDS) throw new Problem(413, `Answers over ${config.AI_MAX_ESSAY_WORDS} words cannot be assessed`);

  const [prompt] = await rows<{ area: string; module: string | null; part: number; asset: string | null; page: number | null; source: string; body: string; cue: string | null; ready: boolean }>(sql`
    select p.area, p.module, p.part, p.asset, p.page, p.source, b.body, p.cue, p.ready from prompts p
    join canonical b on b.v = p.v and b.id = p.canonical_id where p.v = (select v from publication) and p.id = ${s.entity}`);
  if (!prompt?.ready) throw new Problem(409, "This question is not available for assessment");
  const wanted = q.localOnly ? "local" : effectiveMode(prefs);
  // With two reviewers the one on this server works alone while Gemini rests. Where only Gemini was chosen, it steps in.
  const mode = wanted === "cloud" && providers.local && (await geminiPause(config)) ? "local" : wanted;
  if (mode !== "local" && !providers.gemini && !providers.local) throw new Problem(503, "No AI reviewer is available");

  return db.transaction(async (tx) => {
    // Serialise per learner so quota checks cannot race.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`atlas-assess-${owner}`}))`);
    const checksum = createHash("sha256").update(response).digest("hex");
    const existing = await rows<{ id: string }>(sql`
      select j.id from assessment_jobs j join submission_revisions r on r.id = j.revision_id
      where j.owner = ${owner} and r.session_id = ${q.session} and r.ordinal = ${q.ordinal} and r.checksum = ${checksum} and j.mode = ${mode}`, tx);
    if (existing.length) return one(sql`${summary} where j.id = ${existing[0].id}`, tx);
    const [{ pending, today }] = await rows<{ pending: number; today: number }>(sql`
      select count(*) filter (where status not in ('completed','completed_with_uncertainty','partially_completed','failed','cancelled'))::int pending,
             count(*) filter (where created >= now() - interval '1 day')::int today
      from assessment_jobs where owner = ${owner}`, tx);
    if (pending >= config.AI_USER_MAX_PENDING_ASSESSMENTS)
      throw new Problem(429, `You already have ${pending} assessment(s) in progress. Wait for one to finish.`);
    if (today >= config.AI_USER_DAILY_ASSESSMENT_LIMIT)
      throw new Problem(429, `You have reached today's limit of ${config.AI_USER_DAILY_ASSESSMENT_LIMIT} assessments. Try again tomorrow.`);
    const snapshot = {
      question: [prompt.cue, prompt.body].filter(Boolean).join("\n\n"),
      area: prompt.area,
      module: prompt.module,
      task: prompt.part,
      asset: prompt.asset,
      page: prompt.page,
      source: prompt.source,
    };
    // Revisions are immutable: reuse an identical one, never update it.
    const [rev] = [
      ...(await rows<{ id: string }>(sql`
        insert into submission_revisions(owner, session_id, ordinal, skill, prompt_id, prompt, response, words, checksum)
        values(${owner}, ${q.session}, ${q.ordinal}, 'writing', ${s.entity}, ${JSON.stringify(snapshot)}, ${response}, ${words}, ${checksum})
        on conflict(session_id, ordinal, checksum) do nothing returning id`, tx)),
      ...(await rows<{ id: string }>(sql`select id from submission_revisions where session_id = ${q.session} and ordinal = ${q.ordinal} and checksum = ${checksum}`, tx)),
    ];
    const [job] = await rows<{ id: string }>(sql`
      insert into assessment_jobs(owner, revision_id, skill, mode, status, rubric_version, prompt_version, consent_version)
      values(${owner}, ${rev.id}, 'writing', ${mode}, 'queued', ${RUBRIC_VERSION}, ${WRITING_PROMPT_VERSION}, ${mode === "local" ? null : prefs.consentVersion})
      returning id`, tx);
    await rows(sql`insert into assessment_events(job_id, stage, status, detail) values(${job.id}, 'saved', 'completed', 'Response saved')`, tx);
    return one(sql`${summary} where j.id = ${job.id}`, tx);
  });
}
route("POST", "assessments", c.empty, c.assessmentStart, c.assessmentSummary, ({ owner, q }) => startAssessment(owner, q));

route("GET", "assessments", c.empty, c.page.extend({ open: z.enum(["true", "false"]).optional() }), c.assessmentSummary.array(), ({ owner, q }) =>
  rows(sql`${summary} where j.owner = ${owner}
    ${q.open === "true" ? sql`and j.status not in ('completed','completed_with_uncertainty','partially_completed','failed','cancelled')` : sql``}
    order by j.created desc ${limit(q)}`),
);

route("GET", "assessments/:id", c.sessionId, c.empty, c.assessmentDetail, async ({ owner, p }) => {
  const job = await one<Record<string, unknown> & { status: string; response: string; words: number }>(sql`
    select j.id, r.session_id session, j.skill, j.mode, j.status, j.created::text, j.finished::text,
      r.prompt->>'question' question, r.prompt->>'area' area, (j.result->>'estimatedTaskBand')::float8 "estimatedTaskBand",
      r.response, r.words, j.rubric_version "rubricVersion", j.prompt_version "promptVersion", j.result, r.audio_id audio,
      (select duration_s::float8 from speech_recordings sr where sr.id = r.audio_id and sr.owner = j.owner) "recordingSeconds"
    from assessment_jobs j join submission_revisions r on r.id = j.revision_id where j.id = ${p.id} and j.owner = ${owner}`);
  const runs = await rows<Parameters<typeof disclosure>[3][number]>(sql`select role, provider, usage, output, status, attempts, model_version model, started::text, finished::text
    from assessment_runs where job_id = ${p.id} order by role`);
  const events = await rows(sql`select at::text, stage, status, detail from assessment_events where job_id = ${p.id} order by id`);
  const terminal = TERMINAL_JOB.includes(job.status as never);
  return {
    ...job,
    disclosure: disclosure(String(job.skill),String(job.area),job.status,runs),
    runs: runs.map(({usage:_u,output:_o,...run})=>run),
    events,
    expectedMinutes: job.skill === "speaking" ? speakingExpected : expected,
    retryable: ["failed", "partially_completed"].includes(job.status) && runs.some((r) => ["failed", "skipped"].includes(String(r.status))),
    cancellable: !terminal,
  };
});

route("GET", "assessments/:id/reviews", c.sessionId, c.empty, c.assessmentReviews, async ({ owner, p }) => {
  await one(sql`select id from assessment_jobs where id = ${p.id} and owner = ${owner}`);
  const runs = await rows<{ role: string; output: unknown; model_version: string | null }>(sql`
    select role, output, model_version from assessment_runs where job_id = ${p.id} and status = 'completed' and (role like 'review:%' or role like 'cross:%')`);
  const pick = (prefix: string) =>
    Object.fromEntries(runs.filter((r) => r.role.startsWith(prefix)).map((r) => [r.role.split(":")[1], { model: r.model_version, ...(r.output as object) }]));
  return { reviews: pick("review:"), crossReviews: pick("cross:") };
});

route("POST", "assessments/:id/retry", c.sessionId, c.empty, c.assessmentSummary, async ({ owner, p }) => {
  await one(sql`select id from assessment_jobs where id = ${p.id} and owner = ${owner}`);
  // Re-run only the unfinished pieces; completed provider reviews are kept, never repeated.
  const outcome = await db.transaction((tx) => retryUnfinished(p.id, undefined, tx));
  if (outcome === "not_retryable") throw new Problem(409, "Only a failed or partial assessment can be retried");
  if (outcome === "nothing") throw new Problem(409, "Nothing in this assessment can be retried");
  return one(sql`${summary} where j.id = ${p.id}`);
});

route("POST", "assessments/:id/cancel", c.sessionId, c.empty, c.assessmentSummary, async ({ owner, p }) => {
  const job = await one<{ status: string }>(sql`select status from assessment_jobs where id = ${p.id} and owner = ${owner}`);
  if (TERMINAL_JOB.includes(job.status as never)) throw new Problem(409, "This assessment has already finished");
  await cancelJob(p.id);
  return one(sql`${summary} where j.id = ${p.id}`);
});

route("GET", "notifications", c.empty, c.page, c.notification.array(), ({ owner, q }) =>
  rows(sql`select id::int, kind, title, body, link, created::text, read::text from notifications where owner = ${owner} order by created desc ${limit(q)}`),
);
route("GET", "notifications/unread", c.empty, c.empty, z.object({ unread: z.number().int() }), async ({ owner }) => {
  const [r] = await rows<{ unread: number }>(sql`select count(*)::int unread from notifications where owner = ${owner} and read is null`);
  return { unread: r.unread };
});
route("POST", "notifications/read", c.empty, c.empty, z.object({ ok: z.boolean() }), async ({ owner }) => {
  await rows(sql`update notifications set read = now() where owner = ${owner} and read is null`);
  return { ok: true };
});

/**
 * Speaking route for one recording. Gemini hears the recording only with the learner's
 * recording-specific consent, the server's audio switch and a request that did not ask to stay
 * local; otherwise the local transcript and local model only. Never inferred from the Writing consent.
 */
export function speakingMode(prefs: { audioConsent: boolean }, localOnly: boolean): "dual" | "local" | "cloud" {
  const cloud = !localOnly && prefs.audioConsent && speakingRoutes.cloudAudio;
  if (!cloud) {
    if (!speakingRoutes.localOnly) throw new Problem(503, localOnly || !prefs.audioConsent ? "Local-only Speaking feedback is not available right now" : "No Speaking reviewer is available");
    return "local";
  }
  if (!speakingRoutes.localOnly || !config.AI_DUAL_REVIEW_ENABLED) return "cloud";
  return "dual";
}

/** Speaking: one assessment per recorded answer. The words assessed come from the transcript, made later by the worker. */
async function startSpeaking(
  owner: string,
  session: string,
  ordinal: number,
  prefs: Awaited<ReturnType<typeof preferences>>,
  s: { status: string; entity: string | null; prompt_index: number | null },
  localOnly: boolean,
) {
  if (!prefs.speakingAudio) notAvailable(owner, "Speaking assessment");
  if (s.status !== "completed") throw new Problem(409, "Finish the practice before asking for an assessment");
  if (!s.entity) throw new Problem(400, "There is no answer to assess");
  const [rec] = await rows<{ id: string; sha256: string }>(sql`
    select id, sha256 from speech_recordings where session_id = ${session} and ordinal = ${ordinal} and owner = ${owner} order by created desc limit 1`);
  if (!rec) throw new Problem(400, "Record an answer to get Speaking feedback");
  const [prompt] = await rows<{ part: number; cue: string | null; questions: string[]; body: string; topic: string | null; ready: boolean }>(sql`
    select p.part, p.cue, p.questions, b.body, p.topic, p.ready from prompts p join canonical b on b.v = p.v and b.id = p.canonical_id
    where p.v = (select v from publication) and p.id = ${s.entity}`);
  if (!prompt?.ready) throw new Problem(409, "This question is not available for assessment");
  const single = s.prompt_index !== null && prompt.part !== 2;
  const question = prompt.cue ?? (single ? prompt.questions[s.prompt_index as number] : prompt.questions.join("\n")) ?? prompt.body;
  const mode = speakingMode(prefs, localOnly);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`atlas-assess-${owner}`}))`);
    const existing = await rows<{ id: string }>(sql`
      select j.id from assessment_jobs j join submission_revisions r on r.id = j.revision_id
      where j.owner = ${owner} and r.session_id = ${session} and r.ordinal = ${ordinal} and r.audio_id = ${rec.id} and j.mode = ${mode}`, tx);
    if (existing.length) return one(sql`${summary} where j.id = ${existing[0].id}`, tx);
    const [{ pending, today }] = await rows<{ pending: number; today: number }>(sql`
      select count(*) filter (where status not in ('completed','completed_with_uncertainty','partially_completed','failed','cancelled'))::int pending,
             count(*) filter (where created >= now() - interval '1 day')::int today
      from assessment_jobs where owner = ${owner}`, tx);
    if (pending >= config.AI_USER_MAX_PENDING_ASSESSMENTS) throw new Problem(429, `You already have ${pending} assessment(s) in progress. Wait for one to finish.`);
    if (today >= config.AI_USER_DAILY_ASSESSMENT_LIMIT) throw new Problem(429, `You have reached today's limit of ${config.AI_USER_DAILY_ASSESSMENT_LIMIT} assessments. Try again tomorrow.`);
    const snapshot = { question, area: `Speaking Part ${prompt.part}`, part: prompt.part, topic: prompt.topic, scope: single ? "single_answer" : "part_practice", module: null, task: null, asset: null, page: null, source: "speaking" };
    const [rev] = await rows<{ id: string }>(sql`
      insert into submission_revisions(owner, session_id, ordinal, skill, prompt_id, prompt, response, words, checksum, audio_id)
      values(${owner}, ${session}, ${ordinal}, 'speaking', ${s.entity}, ${JSON.stringify(snapshot)}, '', 0, ${rec.sha256}, ${rec.id})
      on conflict(session_id, ordinal, checksum) do nothing returning id`, tx);
    const revisionId = rev?.id ?? (await rows<{ id: string }>(sql`select id from submission_revisions where session_id = ${session} and ordinal = ${ordinal} and checksum = ${rec.sha256}`, tx))[0].id;
    const [job] = await rows<{ id: string }>(sql`
      insert into assessment_jobs(owner, revision_id, skill, mode, status, rubric_version, prompt_version, consent_version)
      values(${owner}, ${revisionId}, 'speaking', ${mode}, 'queued', ${RUBRIC_VERSION}, ${SPEAKING_PROMPT_VERSION}, ${mode === "local" ? null : AUDIO_CONSENT_VERSION})
      returning id`, tx);
    await rows(sql`insert into assessment_events(job_id, stage, status, detail) values(${job.id}, 'saved', 'completed', 'Recording saved')`, tx);
    return one(sql`${summary} where j.id = ${job.id}`, tx);
  });
}

route("GET", "recordings", c.empty, z.strictObject({ session: z.uuid() }), c.recording.array(), ({ owner, q }) =>
  rows(sql`select id, ordinal, mime, bytes, duration_s::float8 duration, created::text from speech_recordings
           where owner = ${owner} and session_id = ${q.session} order by ordinal, created desc`),
);
