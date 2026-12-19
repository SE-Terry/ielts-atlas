import { db, rows, sql } from "../database";
import { addRun, event, notify, type Run, runsOf, setJob, TERMINAL_RUN } from "./queue";

/**
 * Assessment job state machine. Advancing a job is idempotent and serialised per job with
 * a row lock, so several workers can call advance() for the same job safely.
 *
 *   queued ─▶ preparing ─▶ evaluating ─┬─▶ reconciling (cross-review) ─▶ finalizing ─▶ completed
 *                                      └──────────────────────────────▶ finalizing ─┬▶ completed_with_uncertainty
 *                                                                                    ├▶ partially_completed (one provider)
 *                                                                                    └▶ failed (no provider succeeded)
 *
 * Independent reviews (review:gemini, review:local) are separate runs that may execute at the
 * same time and never see each other's output. Cross-review runs see the other provider's
 * review only after both independent reviews are stored.
 */

export type Job = {
  id: string;
  owner: string;
  revision_id: string;
  skill: "writing" | "speaking";
  mode: "dual" | "local" | "cloud";
  status: string;
  context: unknown;
};

export type ReviewProvider = "gemini" | "local";

export type Handlers = {
  /** Providers configured and allowed for this job (e.g. Gemini needs a key and the learner's consent). */
  available(job: Job): Promise<ReviewProvider[]>;
  prepare(job: Job): Promise<unknown>;
  /**
   * Work that is not a review but that a review depends on, created with the reviews so it runs
   * at the same time as reviews that do not need it (Speaking: local speech recognition, which
   * the local review waits for and the Gemini audio review does not).
   */
  preRuns?(job: Job): { role: string; provider: string; detail: string }[];
  /** Decide whether the independent reviews disagree enough to need a cross-review. */
  disagreement(job: Job, reviews: Record<ReviewProvider, unknown>): { crossReview: boolean; reasons: string[] };
  /** Provider that consolidates (Gemini when allowed, otherwise local). */
  consolidator(job: Job, available: ReviewProvider[]): ReviewProvider;
  /** Final status from the stored consolidation output. */
  outcome(job: Job, consolidated: unknown, reviewsOk: number): "completed" | "completed_with_uncertainty" | "partially_completed";
};

const PROVIDERS: ReviewProvider[] = ["gemini", "local"];
const providersFor = (mode: Job["mode"]): ReviewProvider[] => (mode === "dual" ? PROVIDERS : mode === "cloud" ? ["gemini"] : ["local"]);

const done = (r: Run | undefined) => !r || TERMINAL_RUN.includes(r.status);
const ok = (r: Run | undefined) => r?.status === "completed";

export async function advance(jobId: string, handlers: Handlers): Promise<string | null> {
  return db.transaction(async (tx) => {
    // Every write below goes through `tx`: the job row is locked by this transaction.
    const [job] = (
      await tx.execute<Job>(sql`select id, owner, revision_id, skill, mode, status, context from assessment_jobs where id = ${jobId} for update`)
    ).rows;
    if (!job) return null;
    switch (job.status) {
      case "queued":
      case "preparing": {
        await setJob(job.id, "preparing", {}, tx);
        await event(job.id, "preparing", "started", null, tx);
        const context = await handlers.prepare(job);
        const allowed = await handlers.available(job);
        for (const pre of handlers.preRuns?.(job) ?? []) {
          await addRun(job.id, pre.role, pre.provider, tx);
          await event(job.id, pre.role, "pending", pre.detail, tx);
        }
        for (const provider of providersFor(job.mode)) {
          if (allowed.includes(provider)) {
            await addRun(job.id, `review:${provider}`, provider, tx);
            await event(job.id, `review:${provider}`, "pending", null, tx);
          } else {
            await rows(sql`insert into assessment_runs(job_id, role, provider, status, error) values(${job.id}, ${`review:${provider}`}, ${provider}, 'unavailable', 'not configured or not permitted') on conflict do nothing`, tx);
            await event(job.id, `review:${provider}`, "unavailable", provider === "gemini" ? "Google Gemini review is not available for this assessment." : "The local model review is not available.", tx);
          }
        }
        await event(job.id, "preparing", "completed", null, tx);
        await setJob(job.id, "evaluating", { context }, tx);
        return "evaluating";
      }
      case "evaluating":
      case "retry_scheduled": {
        const runs = await runsOf(job.id, tx);
        const reviews = PROVIDERS.map((p) => runs.find((r) => r.role === `review:${p}`));
        if (!reviews.every(done)) return job.status;
        const good = PROVIDERS.filter((_, i) => ok(reviews[i]));
        if (good.length === 0) {
          await setJob(job.id, "failed", { error: "No AI review could be completed" }, tx);
          await event(job.id, "ready", "failed", "Neither review could be completed. You can retry this assessment.", tx);
          await notify(job.owner, job.id, "assessment_failed", "Assessment could not be completed", "No AI review could be completed. Your answer is saved; you can retry.", `/assessments/${job.id}`, tx);
          return "failed";
        }
        const allowed = await handlers.available(job);
        if (good.length === 2) {
          const outputs = Object.fromEntries(PROVIDERS.map((p, i) => [p, reviews[i]?.output])) as Record<ReviewProvider, unknown>;
          const d = handlers.disagreement(job, outputs);
          if (d.crossReview) {
            for (const p of PROVIDERS) await addRun(job.id, `cross:${p}`, p, tx);
            await event(job.id, "cross_review", "started", d.reasons.join(" "), tx);
            await setJob(job.id, "reconciling", {}, tx);
            return "reconciling";
          }
        }
        const by = handlers.consolidator(job, allowed.filter((p) => good.includes(p)));
        await addRun(job.id, "consolidate", by, tx);
        await event(job.id, "consolidating", "started", null, tx);
        await setJob(job.id, "finalizing", {}, tx);
        return "finalizing";
      }
      case "reconciling": {
        const runs = await runsOf(job.id, tx);
        const cross = PROVIDERS.map((p) => runs.find((r) => r.role === `cross:${p}`));
        if (!cross.every(done)) return job.status;
        await event(job.id, "cross_review", "completed", null, tx);
        const allowed = await handlers.available(job);
        const by = handlers.consolidator(job, allowed);
        await addRun(job.id, "consolidate", by, tx);
        await event(job.id, "consolidating", "started", null, tx);
        await setJob(job.id, "finalizing", {}, tx);
        return "finalizing";
      }
      case "finalizing": {
        const runs = await runsOf(job.id, tx);
        const consolidate = runs.find((r) => r.role === "consolidate");
        if (!done(consolidate)) return job.status;
        const reviewsOk = runs.filter((r) => r.role.startsWith("review:") && r.status === "completed").length;
        if (!ok(consolidate)) {
          await setJob(job.id, "partially_completed", { error: "The reviews finished but could not be consolidated" }, tx);
          await event(job.id, "ready", "partial", "The independent reviews are ready; they could not be combined into one report.", tx);
          await notify(job.owner, job.id, "assessment_partial", "Assessment partly ready", "The independent reviews are ready to read.", `/assessments/${job.id}`, tx);
          return "partially_completed";
        }
        const status = handlers.outcome(job, consolidate?.output, reviewsOk);
        await setJob(job.id, status, { result: consolidate?.output }, tx);
        await event(job.id, "ready", "completed", null, tx);
        await notify(
          job.owner,
          job.id,
          status === "partially_completed" ? "assessment_partial" : "assessment_ready",
          status === "partially_completed" ? "Assessment ready (one reviewer)" : "Assessment ready",
          status === "partially_completed"
            ? "Only one AI review could be completed, so this is not a dual review."
            : status === "completed_with_uncertainty"
              ? "Your assessment is ready. The two reviews disagreed on some points; see the details."
              : "Your assessment is ready.",
          `/assessments/${job.id}`, tx);
        return status;
      }
      default:
        return job.status;
    }
  });
}

/** Jobs that may need advancing (cheap scan; advance() is idempotent). */
export async function openJobs(limit = 50) {
  return rows<{ id: string }>(sql`
    select id from assessment_jobs where status in ('queued','evaluating','reconciling','finalizing','retry_scheduled')
    order by priority desc, created limit ${limit}`);
}
