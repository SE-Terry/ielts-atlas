import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Router } from "express";
import { z } from "zod";
import { aiConfig } from "../../../../packages/ai";
import { spending,costEntry,recordExpense } from "../../../../packages/ai/budget";
import { cancelJob, retryUnfinished, TERMINAL_JOB } from "../../../../packages/ai/queue";
import { db, rows, sql } from "../../../../packages/database";
import { education } from "../companion/education";
import { first, handle, none, Problem, textArray, uuidParam } from "./http";

/**
 * AI assessment administration over the existing queue (assessment_jobs, assessment_runs, ai_usage).
 * Listings carry metadata only: never essays, transcripts, recordings or prompts.
 */
export const ai = Router();

/** Error text is system-generated, but strip anything that could identify a key, URL or address. */
export function redact(text: string | null) {
  if (!text) return null;
  return text
    .replace(/(key|token|secret|authorization)[=:]\s*\S+/gi, "$1=[redacted]")
    .replace(/https?:\/\/\S+/g, "[url]")
    .replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, "[address]")
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[key]")
    .slice(0, 200);
}
export function category(text: string | null) {
  if (!text) return null;
  if (/budget/i.test(text)) return "budget";
  if (/timeout|timed out|abort/i.test(text)) return "timeout";
  if (/429|rate|quota|resource.?exhausted/i.test(text)) return "rate_limit";
  if (/unavailable|ECONNREFUSED|503|502|not running/i.test(text)) return "unavailable";
  if (/schema|json|valid|parse/i.test(text)) return "invalid_output";
  if (/consent/i.test(text)) return "consent";
  return "other";
}

handle(
  ai,
  "get",
  "/ai/jobs",
  none,
  z.object({
    status: z.string().max(40).optional(),
    open: z.enum(["true", "false"]).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  }),
  async ({ q }) => {
    const terminal = TERMINAL_JOB as string[];
    const list = await rows<{ runs: { error: string | null }[] } & Record<string, unknown>>(sql`
      select j.id,j.skill,j.mode,j.status,j.created,j.updated,j.finished,u.name learner,
        extract(epoch from (coalesce((select min(r.started) from assessment_runs r where r.job_id=j.id),now()) - j.created))::int wait_seconds,
        case when j.finished is not null then extract(epoch from (j.finished-j.created))::int end duration_seconds,
        (select count(*)::int from assessment_events e where e.job_id=j.id and e.stage='retry') retries,
        coalesce((select json_agg(json_build_object('role',r.role,'provider',r.provider,'status',r.status,'attempts',r.attempts,'error',r.error,
            'seconds',extract(epoch from (r.finished-r.started))::int) order by r.role) from assessment_runs r where r.job_id=j.id),'[]') runs,
        count(*) over() total
      from assessment_jobs j join "user" u on u.id=j.owner
      where (${q.status ?? null}::text is null or j.status=${q.status ?? ""})
        and (${q.open ?? null}::text is null or (j.status <> all(${textArray(terminal)})) = (${q.open ?? "false"} = 'true'))
      order by j.created desc limit ${q.limit} offset ${q.offset}`);
    return {
      total: Number(list[0]?.total ?? 0),
      items: list.map(({ total: _, ...j }) => ({ ...j, runs: j.runs.map((r) => ({ ...r, error: redact(r.error), category: category(r.error) })) })),
    };
  },
);

handle(ai, "get", "/ai/jobs/:id", uuidParam, none, async ({ p }) => {
  const job = await first<{ error: string | null } & Record<string, unknown>>(sql`select j.id,j.skill,j.mode,j.status,j.priority,j.rubric_version,j.prompt_version,
      j.consent_version is not null cloud_consent,j.error,j.created,j.updated,j.finished,u.name learner,
      (j.result is not null) has_result
    from assessment_jobs j join "user" u on u.id=j.owner where j.id=${p.id}`);
  const runs = await rows<{ error: string | null } & Record<string, unknown>>(sql`select role,provider,status,attempts,model_version,run_after,started,finished,error,
      (usage->>'inputTokens')::int input_tokens,(usage->>'outputTokens')::int output_tokens from assessment_runs where job_id=${p.id} order by role`);
  const events = await rows(sql`select at,stage,status,detail from assessment_events where job_id=${p.id} order by id`);
  const usage = await rows(sql`select provider,model,purpose,status,coalesce(actual_usd,reserved_usd)::float8 usd,latency_ms,created from ai_usage where job_id=${p.id} order by id`);
  return {
    ...job,
    error: redact(job.error),
    runs: runs.map((r) => ({ ...r, error: redact(r.error), category: category(r.error) })),
    events,
    usage,
  };
});

handle(ai, "post", "/ai/jobs/:id/retry", uuidParam, none, async ({ p, audit }) => {
  // Shared with the learner retry: only failed or skipped runs restart; completed (paid) reviews are kept.
  const outcome = await db.transaction((tx) => retryUnfinished(p.id, "Retry requested by the administrator", tx));
  if (outcome === "not_retryable") throw new Problem(409, "Only a failed or partially completed assessment can be retried");
  if (outcome === "nothing") throw new Problem(409, "Every review in this assessment already finished");
  await audit({ action: "assessment.retry", type: "assessment", target: p.id });
  return { ok: true };
});

handle(ai, "post", "/ai/jobs/:id/cancel", uuidParam, none, async ({ p, audit }) => {
  const job = await first<{ status: string }>(sql`select status from assessment_jobs where id=${p.id}`);
  if ((TERMINAL_JOB as string[]).includes(job.status)) throw new Problem(409, "This assessment has already finished");
  await cancelJob(p.id);
  await audit({ action: "assessment.cancel", type: "assessment", target: p.id, summary: { from: job.status } });
  return { ok: true };
});

handle(ai, "get", "/ai/usage", none, z.object({ days: z.coerce.number().int().min(1).max(90).default(30) }), async ({ q }) => {
  const config = aiConfig();
  const spent = await spending();
  const daily = await rows(sql`select (created at time zone 'utc')::date as day, provider,
      coalesce(sum(case when status='settled' then actual_usd when status in ('reserved','uncertain') then reserved_usd else 0 end),0)::float8 usd,
      count(*)::int calls, count(*) filter (where status in ('released','uncertain'))::int failed,
      round(avg(latency_ms))::int latency_ms, coalesce(sum(input_tokens),0)::bigint input_tokens, coalesce(sum(output_tokens),0)::bigint output_tokens
    from ai_usage where created >= now() - make_interval(days => ${q.days}) group by 1,2 order by 1 desc,2`);
  const runs = await rows(sql`select provider,status,count(*)::int n,
      round(avg(extract(epoch from (finished-started))) filter (where status='completed'))::int avg_seconds,
      round(percentile_cont(0.9) within group (order by extract(epoch from (finished-started))) filter (where status='completed'))::int p90_seconds
    from assessment_runs where coalesce(finished,started,run_after) >= now() - make_interval(days => ${q.days}) group by 1,2 order by 1,2`);
  return {
    operational: spent.operational,
    day: spent.day,
    month: spent.month,
    limits: { daily: config.AI_DAILY_BUDGET_USD, monthly: config.AI_MONTHLY_BUDGET_USD },
    // Budgets come from the environment (.env.ai) and are read-only here; see docs/phase6d-ai-administration.md.
    editable: false,
    daily,
    runs,
  };
});

const pauseFlag = () => join(aiConfig().AI_STORAGE_PATH, "control", "worker-paused");

/** Probe a loopback model server without loading a model: llama-swap's /running lists loaded models only. */
async function probe(url: string, path: string) {
  const started = performance.now();
  try {
    const r = await fetch(new URL(path, url), { signal: AbortSignal.timeout(1500) });
    const body = r.headers.get("content-type")?.includes("json") ? await r.json().catch(() => null) : null;
    return { ok: r.ok, status: r.status, ms: Math.round(performance.now() - started), body };
  } catch {
    return { ok: false, status: 0, ms: Math.round(performance.now() - started), body: null };
  }
}
const origin = (u: string) => new URL(u).origin;

handle(ai, "get", "/ai/providers", none, none, async () => {
  const c = aiConfig();
  const [local, stt, embeddings] = await Promise.all([
    c.LOCAL_AI_ENABLED ? probe(origin(c.LOCAL_AI_BASE_URL), "/running") : null,
    probe(origin(c.STT_BASE_URL), "/health"),
    probe(origin(c.EMBEDDINGS_BASE_URL), "/health"),
  ]);
  const flag = pauseFlag();
  return {
    enabled: c.AI_ENABLED,
    features: { writing: c.AI_WRITING_ENABLED, speaking: c.AI_SPEAKING_ENABLED, tutor: c.AI_TUTOR_ENABLED, enrichment: c.AI_VOCABULARY_ENRICHMENT_ENABLED },
    dualReview: c.AI_DUAL_REVIEW_ENABLED,
    defaultMode: c.AI_ASSESSMENT_DEFAULT_MODE,
    betaUsers: c.AI_BETA_USERS.includes("*") ? "everyone" : c.AI_BETA_USERS.length,
    gemini: { configured: !!process.env.GEMINI_API_KEY, assessmentModel: c.GEMINI_ASSESSMENT_MODEL, fastModel: c.GEMINI_FAST_MODEL },
    local: {
      enabled: c.LOCAL_AI_ENABLED,
      model: c.LOCAL_AI_MODEL,
      reachable: local?.ok ?? false,
      loaded: (local?.body as { running?: { model?: string; state?: string }[] } | null)?.running?.map((r) => ({ model: r.model, state: r.state })) ?? [],
    },
    whisper: { model: c.STT_MODEL, reachable: stt.ok, ms: stt.ms },
    embeddings: { model: c.EMBEDDINGS_MODEL, reachable: embeddings.ok, ms: embeddings.ms },
    worker: { paused: existsSync(flag), since: existsSync(flag) ? statSync(flag).mtime : null },
    testProviders: c.AI_TEST_PROVIDERS !== "none",
  };
});

/**
 * Learning companion (Phase 10A): is it on, and does it answer? Counts and times only. No title,
 * question, answer, topic or learner is read here, and nothing in the portal can open a conversation.
 */
handle(ai, "get", "/ai/companion", none, none, async () => {
  const c = aiConfig();
  const lessons = await education();
  const [[tutor], errors, interviews, decisions] = await Promise.all([
    rows(sql`select count(*) filter (where status='complete')::int answered, count(*) filter (where status='failed' and error is distinct from 'cancelled')::int failed, count(*) filter (where error='cancelled')::int stopped,
        count(*) filter (where status='pending')::int writing, count(*) filter (where status='pending' and stage='queued')::int queued,
        count(*) filter (where provider='atlas')::int "withoutModel", count(*) filter (where provider='local')::int local, count(*) filter (where provider='gemini')::int cloud,
        (percentile_cont(0.5) within group (order by extract(epoch from heartbeat-created)) filter (where status='complete' and attempt=1))::float8 "medianSeconds",
        (percentile_cont(0.9) within group (order by extract(epoch from heartbeat-created)) filter (where status='complete' and attempt=1))::float8 "slowSeconds"
      from tutor_messages where role='assistant' and created>now()-interval '7 days'`),
    rows(sql`select coalesce(error,'other') reason, count(*)::int n from tutor_messages where role='assistant' and status='failed' and error is distinct from 'cancelled' and created>now()-interval '7 days' group by 1 order by 2 desc`),
    rows(sql`select mode, count(*)::int started, count(*) filter (where finished is not null)::int finished from speaking_interviews where created>now()-interval '7 days' group by 1 order by 1`),
    rows(sql`select decision, count(*)::int n from coaching_decisions where created>now()-interval '7 days' group by 1 order by 1`),
  ]);
  return { days: 7, enabled: c.COMPANION_ENABLED, users: c.COMPANION_USERS.includes("*") ? "everyone" : c.COMPANION_USERS.length, tutorEnabled: c.AI_ENABLED && c.AI_TUTOR_ENABLED, examinerEnabled: c.AI_ENABLED && c.AI_SPEAKING_ENABLED && c.SPEAKING_AUDIO_ENABLED, dailyLimit: c.AI_USER_DAILY_TUTOR_MESSAGES, studyNotes: { configured: Boolean(process.env.EDUCATION_PACKAGE_ROOT), version: lessons?.version ?? null }, tutor, errors, interviews, decisions };
});

/** Pause or resume the assessment worker: the same flag file as scripts/ai-control.ts. */
handle(ai, "post", "/ai/worker", none, z.strictObject({ paused: z.boolean() }), async ({ q, audit }) => {
  const flag = pauseFlag();
  if (q.paused) {
    mkdirSync(join(flag, ".."), { recursive: true, mode: 0o700 });
    writeFileSync(flag, `${new Date().toISOString()}\n`, { mode: 0o600 });
  } else rmSync(flag, { force: true });
  await audit({ action: q.paused ? "ai.worker_pause" : "ai.worker_resume", type: "worker", target: "assessment" });
  return { paused: q.paused };
});

handle(ai, "post", "/ai/expenses", none, costEntry, async ({ owner, q, audit }) => {
  const result = await recordExpense(owner.id, q);
  await audit({ action: "ai.expense", type: "expense", target: q.entry });
  return result;
});
handle(
  ai,
  "get",
  "/ai/expenses",
  none,
  z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }),
  async ({ q }) =>
    rows(
      sql`select * from ai_operational_costs where to_char(occurred at time zone 'UTC','YYYY-MM')=${q.month} order by recorded`,
    ),
);
