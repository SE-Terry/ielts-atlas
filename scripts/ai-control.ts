// Operator controls for the assessment queue (Phase 5.1). Runs on the server, never exposed.
// Usage: node --env-file=.env --env-file-if-exists=.env.ai --import tsx scripts/ai-control.ts <command>
//   status              queue and run counts, pause state, feature switches (no learner content)
//   pause               stop claiming new provider runs; runs in progress finish (no restart)
//   resume              claim again
//   cancel-open --yes   cancel every job that has not finished. Completed provider reviews and
//                       all submissions stay in the database; learners see "cancelled".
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
