import { randomUUID } from "node:crypto";
import { log, rows, sql } from "../database";
import type { AIConfig } from "./config";
import { advance, type Handlers, type Job, openJobs } from "./orchestrator";
import { claim, complete, failRun, heartbeat, recoverExpiredLeases, type Run } from "./queue";

export type RunResult = { output: unknown; model?: string; modelVersion?: string | null; usage?: unknown };
/** Executes one run (role prefix "transcribe", "review", "cross" or "consolidate"); must honour the signal. */
export type Executor = (run: Run, job: Job, signal: AbortSignal) => Promise<RunResult>;

export type WorkerOptions = {
  config: AIConfig;
  handlers: Handlers;
  executors: Record<"review" | "cross" | "consolidate", Executor> & { transcribe?: Executor };
  /** Concurrency per provider across all workers. */
  limits: Record<string, number>;
  /**
   * Operator pause: while it returns true the worker claims no new provider runs. Runs already
   * in progress finish normally (they keep their leases); queued jobs simply wait.
   */
  paused?: () => boolean;
  pollMs?: number;
  id?: string;
};

/**
 * Assessment worker loop. Safe to run as several processes: claims are atomic, provider
 * concurrency is global, and job advancement is serialised per job.
 */
export function startWorker(options: WorkerOptions) {
  const id = options.id ?? `worker-${process.pid}-${randomUUID().slice(0, 8)}`;
  const lease = options.config.AI_JOB_LEASE_SECONDS;
  const inflight = new Map<string, { controller: AbortController; done: Promise<void>; provider: string }>();
  let stopping = false;
  let timer: NodeJS.Timeout | undefined;

  async function jobOf(jobId: string) {
    const [job] = await rows<Job>(
      sql`select id, owner, revision_id, skill, mode, status, context from assessment_jobs where id = ${jobId}`,
    );
    return job;
  }

  async function execute(run: Run, controller: AbortController) {
    const beat = setInterval(
      async () => {
        try {
          if (!(await heartbeat(run.id, id, lease))) controller.abort();
        } catch (e) {
          log.warn({ event: "heartbeat-failed", run: run.id, error: String(e) });
        }
      },
      Math.max(5, lease / 3) * 1000,
    );
    try {
      const job = await jobOf(run.job_id);
      if (stopping || controller.signal.aborted) throw new Error("stopped");
      const kind = run.role.split(":")[0] as keyof WorkerOptions["executors"];
      const executor = options.executors[kind];
      if (!executor) throw new Error(`No executor for ${run.role}`);
      const result = await executor(run, job, controller.signal);
      // Preserve a validated result even if shutdown began while it was arriving.
      await complete(run, id, result.output, result);
    } catch (e) {
      if (stopping) {
        // Hand the run back so the next worker start resumes it immediately.
        await rows(sql`update assessment_runs set status = 'retry_scheduled', lease_owner = null, lease_expires = null, run_after = now(),
                       attempts = greatest(attempts - 1, 0) where id = ${run.id} and lease_owner = ${id}`);
      } else {
        log.warn({
          event: "run-failed",
          run: run.id,
          role: run.role,
          error: e instanceof Error ? e.message.slice(0, 300) : String(e),
        });
        await failRun(options.config, run, id, e);
      }
    } finally {
      clearInterval(beat);
    }
    if (!stopping)
      await advance(run.job_id, options.handlers).catch((e) =>
        log.error({ event: "advance-failed", job: run.job_id, error: String(e) }),
      );
  }

  let ticking: Promise<void> | undefined;
  function schedule(delay: number) {
    timer = setTimeout(() => {
      ticking = tick();
    }, delay);
  }
  let wasPaused = false;
  async function tick() {
    if (stopping) return;
    try {
      await recoverExpiredLeases();
      for (const { id: jobId } of await openJobs()) await advance(jobId, options.handlers);
      const pause = options.paused?.() ?? false;
      if (pause !== wasPaused) log.info({ event: pause ? "worker-paused" : "worker-resumed", worker: id });
      wasPaused = pause;
      for (const [provider, limit] of pause ? [] : Object.entries(options.limits)) {
        const mine = [...inflight.values()].filter((f) => f.provider === provider).length;
        for (let i = mine; i < limit && !stopping; i++) {
          const run = await claim(provider, limit, id, lease);
          if (!run) break;
          log.info({
            event: "run-claimed",
            run: run.id,
            role: run.role,
            job: run.job_id,
            attempt: run.attempts,
          });
          const entry = { controller: new AbortController(), provider, done: Promise.resolve() };
          entry.done = execute(run, entry.controller).finally(() => inflight.delete(run.id));
          inflight.set(run.id, entry);
        }
      }
    } catch (e) {
      log.error({ event: "worker-tick-failed", error: e instanceof Error ? e.message : String(e) });
    } finally {
      if (!stopping) schedule(options.pollMs ?? 2000);
    }
  }

  schedule(0);
  log.info({ event: "worker-started", worker: id, limits: options.limits });

  return {
    id,
    inflight: () => inflight.size,
    async stop(graceMs = 20_000) {
      stopping = true;
      if (timer) clearTimeout(timer);
      for (const f of inflight.values()) f.controller.abort();
      const drain = async () => {
        await ticking;
        await Promise.allSettled([...inflight.values()].map((f) => f.done));
      };
      let timeout: NodeJS.Timeout | undefined;
      try {
        await Promise.race([
          drain(),
          new Promise((r) => {
            timeout = setTimeout(r, graceMs);
          }),
        ]);
      } finally {
        clearTimeout(timeout);
      }
      log.info({ event: "worker-stopped", worker: id });
    },
  };
}
