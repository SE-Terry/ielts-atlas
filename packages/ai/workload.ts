import { setTimeout as pause } from "node:timers/promises";
import { pool } from "../database";
import { ProviderError, type GenerateRequest } from "./types";

/** The local model is doing something else: nothing was sent, and asking again later is right. */
export class LocalBusy extends ProviderError {
  constructor() {
    super("local", "unavailable", "Local reviewer is busy");
  }
}

// Only live local turns count. An abandoned row must not block the next learner.
export const tutorAliveSeconds = 60;
const liveTutor = `status='pending' and provider='local' and heartbeat > now() - make_interval(secs => $1)`;

export async function olderLocalTutor(id: string) {
  const waiting = await pool.query(
    `select 1 from tutor_messages where ${liveTutor}
     and (created,id) < (select created,id from tutor_messages where id=$2) limit 1`,
    [tutorAliveSeconds, id],
  );
  return Boolean(waiting.rowCount);
}

/** Session locks release on process death. Never wait on a lock while occupying a pool slot. */
export async function localSlot<T>(
  purpose: GenerateRequest["purpose"],
  run: () => Promise<T>,
  signal?: AbortSignal,
) {
  const formal = ["assessment", "cross_review", "consolidation"].includes(purpose);
  const deadline = Date.now() + 15 * 60_000;
  for (;;) {
    signal?.throwIfAborted();
    const client = await pool.connect();
    let held = false;
    const busy = () => new LocalBusy();
    try {
      held = (await client.query("select pg_try_advisory_lock(55002) ok")).rows[0].ok;
      if (!held) {
        if (!formal || Date.now() > deadline) throw busy();
      } else {
        if (["tutor", "enrichment", "benchmark", "health"].includes(purpose)) {
          const waiting = await client.query(
            "select 1 from assessment_runs where provider='local' and (status='running' or status in ('pending','retry_scheduled') and run_after<=now()) limit 1",
          );
          if (waiting.rowCount) throw busy();
          if (purpose !== "tutor") {
            const learners = await client.query(`select 1 from tutor_messages where ${liveTutor} limit 1`, [tutorAliveSeconds]);
            if (learners.rowCount) throw busy();
          }
        }
        return await run();
      }
    } finally {
      if (held) client.release(true);
      else client.release();
    }
    await pause(500, undefined, { signal });
  }
}
