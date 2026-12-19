// Operator controls for the assessment queue (Phase 5.1). Runs on the server, never exposed.
// Usage: node --env-file=.env --env-file-if-exists=.env.ai --import tsx scripts/ai-control.ts <command>
//   status              queue and run counts, pause state, feature switches (no learner content)
//   pause               stop claiming new provider runs; runs in progress finish (no restart)
//   resume              claim again
//   cancel-open --yes   cancel every job that has not finished. Completed provider reviews and
//                       all submissions stay in the database; learners see "cancelled".
//   reliability [days]  structured-output attempts per provider and purpose (default 30 days):
//                       first-pass valid, valid after repair, failed; failure categories; tokens.
import { mkdirSync, rmSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { aiConfig } from "../packages/ai/config";
import { cancelJob, TERMINAL_JOB } from "../packages/ai/queue";
import { pool, rows, sql } from "../packages/database";

const config = aiConfig();
const control = join(config.AI_STORAGE_PATH, "control");
const flag = join(control, "worker-paused");
const [command] = process.argv.slice(2);
const terminal = sql.raw(TERMINAL_JOB.map((s) => `'${s}'`).join(","));

if (command === "pause") {
  mkdirSync(control, { recursive: true, mode: 0o700 });
  writeFileSync(flag, `${new Date().toISOString()}\n`, { mode: 0o600 });
  console.log("paused: the worker stops claiming new runs within a few seconds");
} else if (command === "resume") {
  rmSync(flag, { force: true });
  console.log("resumed");
} else if (command === "cancel-open") {
  if (!process.argv.includes("--yes")) throw new Error("cancel-open cancels every unfinished job: add --yes");
  const open = await rows<{ id: string }>(sql`select id from assessment_jobs where status not in (${terminal})`);
  for (const j of open) await cancelJob(j.id);
  console.log(`cancelled ${open.length} job(s); finished reviews and submissions are kept`);
} else if (command === "reliability") {
  const days = Number(process.argv[3] ?? 30);
  // A "call" is one generateStructured run: attempt 1 plus its repairs, for one job role.
  const calls = await rows<{ provider: string; purpose: string; calls: number; first_pass: number; repaired: number; failed: number; avg_out: number | null; max_out: number | null; truncated: number }>(sql`
    with a as (
      select *, sum(case when attempt = 1 then 1 else 0 end) over (partition by provider, purpose, coalesce(job_id::text, ''), coalesce(role, '') order by id) call
      from ai_structured_attempts where at >= now() - make_interval(days => ${days})),
    c as (
      select provider, purpose, job_id, role, call,
             bool_or(outcome = 'valid' and attempt = 1) first_pass, bool_or(outcome = 'valid' and attempt > 1) repaired,
             not bool_or(outcome = 'valid') failed,
             avg(output_tokens) filter (where outcome = 'valid') out_tokens, bool_or(truncated) truncated
      from a group by 1, 2, 3, 4, 5)
    select provider, purpose, count(*)::int calls, count(*) filter (where first_pass)::int first_pass,
           count(*) filter (where repaired)::int repaired, count(*) filter (where failed)::int failed,
           round(avg(out_tokens))::int avg_out, max(out_tokens)::int max_out, count(*) filter (where truncated)::int truncated
    from c group by 1, 2 order by 1, 2`);
  const categories = await rows<{ provider: string; category: string; n: number }>(sql`
    select provider, category, count(*)::int n from ai_structured_attempts
    where outcome <> 'valid' and at >= now() - make_interval(days => ${days}) group by 1, 2 order by 1, 3 desc`);
  console.log(JSON.stringify({ days, calls, failureCategories: categories, note: "counts only; no prompt, reply or learner text is stored" }, null, 2));
} else if (command === "status" || !command) {
  const jobs = await rows<{ status: string; n: number; oldest: string | null }>(
    sql`select status, count(*)::int n, min(created)::text oldest from assessment_jobs group by status order by status`,
  );
  const runs = await rows<{ provider: string; status: string; n: number }>(
    sql`select provider, status, count(*)::int n from assessment_runs where status in ('pending','running','retry_scheduled') group by 1, 2 order by 1, 2`,
  );
  console.log(
    JSON.stringify(
      {
        paused: existsSync(flag),
        switches: {
          AI_ENABLED: config.AI_ENABLED,
          writing: config.AI_WRITING_ENABLED,
          speaking: config.AI_SPEAKING_ENABLED && config.SPEAKING_AUDIO_ENABLED,
          tutor: config.AI_TUTOR_ENABLED,
          vocabularyNotes: config.AI_VOCABULARY_ENRICHMENT_ENABLED,
          dualReview: config.AI_DUAL_REVIEW_ENABLED,
          gemini: config.GEMINI_ENABLED,
          local: config.LOCAL_AI_ENABLED,
          betaAccounts: config.AI_BETA_USERS.includes("*") ? "all" : config.AI_BETA_USERS.length,
        },
        jobs,
        activeRuns: runs,
      },
      null,
      2,
    ),
  );
} else {
  throw new Error(`unknown command ${command}`);
}
await pool.end();
