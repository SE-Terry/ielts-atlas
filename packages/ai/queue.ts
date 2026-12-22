import { type Connection, db, rows, sql } from "../database";
import type { AIConfig } from "./config";
import { BudgetExceeded } from "./budget";
import { ProviderError } from "./types";

/**
 * Durable assessment queue in PostgreSQL.
 *
 * A job (assessment_jobs) owns runs (assessment_runs): one independent review per provider,
 * optional cross-reviews, and a consolidation. Runs are claimed atomically with
 * FOR UPDATE SKIP LOCKED, held by a lease that a heartbeat extends, and retried with
 * backoff. A run whose lease expires (crashed or stopped worker) becomes claimable again.
 * Completed runs are never repeated: their validated output stays in the row.
 *
 * Exactly-once is not possible with external AI APIs: if a worker dies after Google
 * received a request but before the answer was stored, the call may have been billed and
 * is retried. Such attempts are recorded as "uncertain" in ai_usage and the event log.
 */

export type RunStatus = "pending" | "running" | "completed" | "retry_scheduled" | "failed" | "unavailable" | "skipped" | "cancelled";
export type JobStatus =
  | "queued"
  | "preparing"
  | "evaluating"
  | "reconciling"
  | "finalizing"
  | "completed"
  | "completed_with_uncertainty"
  | "partially_completed"
  | "retry_scheduled"
  | "failed"
  | "cancelled";

export const TERMINAL_RUN: RunStatus[] = ["completed", "failed", "unavailable", "skipped", "cancelled"];
export const TERMINAL_JOB: JobStatus[] = ["completed", "completed_with_uncertainty", "partially_completed", "failed", "cancelled"];

export type Run = {
  id: string;
  job_id: string;
  role: string;
  provider: string;
  status: RunStatus;
  attempts: number;
  output: unknown;
  error: string | null;
};

export async function event(jobId: string, stage: string, status: string, detail: string | null = null, c: Connection = db) {
  await rows(sql`insert into assessment_events(job_id, stage, status, detail) values(${jobId}, ${stage}, ${status}, ${detail})`, c);
}

/** Runs whose worker vanished: make them claimable again. */
export async function recoverExpiredLeases() {
  const expired = await rows<{ id: string; job_id: string; role: string; provider: string }>(sql`
    update assessment_runs set status = 'retry_scheduled', lease_owner = null, lease_expires = null, run_after = now(),
      error = 'The previous attempt stopped before finishing'
    where status = 'running' and lease_expires < now()
    returning id, job_id, role, provider`);
  for (const r of expired) {
    await event(r.job_id, r.role, "retry_scheduled", "Resuming after an interruption");
    // An open reservation from the lost attempt may have been billed: keep it as uncertain.
    if (r.provider === "gemini")
      await rows(sql`update ai_usage set status = 'uncertain', error = 'worker stopped mid-call', settled = now()
                     where job_id = ${r.job_id} and status = 'reserved' and created < now() - interval '1 minute'`);
  }
  return expired.length;
}

/**
 * Claim one runnable run for a provider, honouring that provider's global concurrency
 * (all workers combined) via a transaction-level advisory lock.
 */
export async function claim(provider: string, limit: number, worker: string, leaseSeconds: number): Promise<Run | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`atlas-run-${provider}`}))`);
    const [{ running }] = (
      await tx.execute<{ running: number }>(sql`select count(*)::int running from assessment_runs where provider = ${provider} and status = 'running'`)
    ).rows;
    if (running >= limit) return null;
    const [run] = (
      await tx.execute<Run>(sql`
      select r.id, r.job_id, r.role, r.provider, r.status, r.attempts, r.output, r.error
      from assessment_runs r join assessment_jobs j on j.id = r.job_id
      where r.provider = ${provider} and r.status in ('pending','retry_scheduled') and r.run_after <= now()
        and j.status not in ('cancelled','failed')
        and not (r.role = 'review:local' and exists(select 1 from assessment_runs t where t.job_id = r.job_id
                 and t.role like 'transcribe:%' and t.status not in ('completed','failed','unavailable','skipped','cancelled')))
      order by j.priority desc, r.run_after, j.created
      for update of r skip locked limit 1`)
    ).rows;
    if (!run) return null;
    await tx.execute(sql`
      update assessment_runs set status = 'running', attempts = attempts + 1, lease_owner = ${worker},
        lease_expires = now() + make_interval(secs => ${leaseSeconds}), started = coalesce(started, now())
      where id = ${run.id}`);
    return { ...run, status: "running", attempts: run.attempts + 1 };
  });
}

/** Extend a lease; returns false when the run was taken away (cancelled or recovered). */
export async function heartbeat(runId: string, worker: string, leaseSeconds: number) {
  const r = await rows(sql`
    update assessment_runs set lease_expires = now() + make_interval(secs => ${leaseSeconds})
    where id = ${runId} and lease_owner = ${worker} and status = 'running' returning id`);
  return r.length > 0;
}

export async function complete(run: Run, worker: string, output: unknown, meta: { model?: string; modelVersion?: string | null; usage?: unknown }) {
  const r = await rows(sql`
    update assessment_runs set status = 'completed', output = ${JSON.stringify(output)}, model = ${meta.model ?? null},
      model_version = ${meta.modelVersion ?? null}, usage = ${meta.usage ? JSON.stringify(meta.usage) : null},
      finished = now(), lease_owner = null, lease_expires = null, error = null
    where id = ${run.id} and lease_owner = ${worker} and status = 'running' returning id`);
  if (r.length) await event(run.job_id, run.role, "completed");
  return r.length > 0;
}

/** Exponential backoff with jitter, respecting a provider's Retry-After. */
export function backoffMs(attempt: number, retryAfterMs?: number) {
  const base = Math.min(15 * 60_000, 30_000 * 2 ** Math.max(0, attempt - 1));
  return Math.max(retryAfterMs ?? 0, base * (0.8 + Math.random() * 0.4));
}

export function learnerMessage(error: unknown): string {
  if (error instanceof BudgetExceeded) return "The AI budget for today is used up. This review will not run until it resets.";
  if (error instanceof ProviderError)
    return (
      {
        rate_limit: "The AI service asked us to slow down.",
        quota: "The AI service's daily quota is used up.",
        timeout: "The AI service took too long to answer.",
        unavailable: "The AI service could not be reached.",
        server: "The AI service had an internal error.",
        invalid_output: "The AI reply could not be validated.",
        auth: "The AI service rejected our credentials.",
        payment: "The AI service account needs attention.",
        unsupported: "This model cannot process this kind of input.",
        bad_request: "The AI service rejected the request.",
        cancelled: "The request was cancelled.",
      } as const
    )[error.kind];
  return "An unexpected error occurred.";
}

/** Record a failed attempt: schedule a retry when it can help, otherwise end the run. */
export async function failRun(config: AIConfig, run: Run, worker: string, error: unknown) {
  const message = learnerMessage(error);
  // An unusable first reply from the local model gets one fresh try by itself: it costs nothing, and
  // without it the job stops as partial until the learner notices. A cloud reply never does,
  // because repeating it would spend budget without anyone asking.
  const again = error instanceof ProviderError && error.kind === "invalid_output" && run.provider === "local" && run.attempts === 1;
  const retryable = error instanceof ProviderError && (error.retryable || again) && run.attempts < config.AI_JOB_MAX_ATTEMPTS;
  const terminal: RunStatus =
    error instanceof BudgetExceeded ? "skipped" : error instanceof ProviderError && ["auth", "payment", "unsupported"].includes(error.kind) ? "unavailable" : "failed";
  const status: RunStatus = retryable ? "retry_scheduled" : terminal;
  const delay = retryable ? backoffMs(run.attempts, (error as ProviderError).options.retryAfterMs) : 0;
  const internal = error instanceof Error ? error.message.slice(0, 500) : String(error);
  await rows(sql`
    update assessment_runs set status = ${status}, error = ${internal}, lease_owner = null, lease_expires = null,
      run_after = now() + make_interval(secs => ${Math.round(delay / 1000)}), finished = case when ${status} = 'retry_scheduled' then null else now() end
    where id = ${run.id} and lease_owner = ${worker}`);
  await event(run.job_id, run.role, status, retryable ? `${message} Retrying in about ${Math.max(1, Math.round(delay / 60_000))} minute(s).` : message);
  return status;
}

export async function setJob(jobId: string, status: JobStatus, patch: { result?: unknown; context?: unknown; error?: string | null } = {}, c: Connection = db) {
  await rows(sql`
    update assessment_jobs set status = ${status}, updated = now(),
      result = coalesce(${patch.result === undefined ? null : JSON.stringify(patch.result)}::jsonb, result),
      context = coalesce(${patch.context === undefined ? null : JSON.stringify(patch.context)}::jsonb, context),
      rubric_version = coalesce((${patch.context === undefined ? null : JSON.stringify(patch.context)}::jsonb)->>'rubricVersion', rubric_version),
      error = ${patch.error ?? null},
      finished = case when ${status} = any(${`{${TERMINAL_JOB.join(",")}}`}::text[]) then now() else finished end
    where id = ${jobId}`, c);
}

export async function addRun(jobId: string, role: string, provider: string, c: Connection = db) {
  await rows(sql`insert into assessment_runs(job_id, role, provider, status) values(${jobId}, ${role}, ${provider}, 'pending') on conflict (job_id, role) do nothing`, c);
}

export async function runsOf(jobId: string, c: Connection = db) {
  return rows<Run>(sql`select id, job_id, role, provider, status, attempts, output, error from assessment_runs where job_id = ${jobId} order by role`, c);
}

export async function notify(owner: string, jobId: string, kind: string, title: string, body: string, link: string, c: Connection = db) {
  await rows(sql`insert into notifications(owner, kind, job_id, title, body, link) values(${owner}, ${kind}, ${jobId}, ${title}, ${body}, ${link})`, c);
}

/**
 * Cancel a job: no new runs start, open runs are marked cancelled (a running call is aborted
 * at its next heartbeat). Completed provider output is kept.
 */
export async function cancelJob(jobId: string, c: Connection = db) {
  await rows(sql`update assessment_runs set status = 'cancelled', lease_owner = null, lease_expires = null, finished = now()
                 where job_id = ${jobId} and status in ('pending','retry_scheduled','running')`, c);
  await rows(sql`update assessment_jobs set status = 'cancelled', updated = now(), finished = now() where id = ${jobId}`, c);
  await event(jobId, "ready", "cancelled", "Assessment cancelled", c);
}

/**
 * Retry the unfinished pieces of a failed or partial job. Completed provider reviews are kept and
 * never repeated, so a paid review is not bought twice. Shared by the learner and admin APIs.
 * Returns false when the job is not retryable or nothing can be retried.
 */
export async function retryUnfinished(jobId: string, detail = "Retrying the unfinished reviews", c: Connection = db) {
  const [job] = await rows<{ status: string }>(sql`select status from assessment_jobs where id = ${jobId} for update`, c);
  if (!job || !["failed", "partially_completed"].includes(job.status)) return "not_retryable" as const;
  const reset = await rows(sql`update assessment_runs set status = 'pending', run_after = now(), error = null, finished = null
    where job_id = ${jobId} and status in ('failed','skipped') returning role`, c);
  if (!reset.length) return "nothing" as const;
  await rows(sql`delete from assessment_runs where job_id = ${jobId} and role = 'consolidate'`, c);
  await rows(sql`update assessment_jobs set status = 'evaluating', updated = now(), finished = null, error = null where id = ${jobId}`, c);
  await rows(sql`insert into assessment_events(job_id, stage, status, detail) values(${jobId}, 'retry', 'started', ${detail})`, c);
  return "retried" as const;
}
