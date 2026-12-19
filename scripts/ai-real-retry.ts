// Retry only the unfinished runs of one assessment on an isolated database copy, with the real
// worker code and providers (as POST /assessments/:id/retry does). Completed reviews are kept.
// Usage: DATABASE_URL=<.../atlas_migcheck> node --env-file=.env --env-file=.env.ai --import tsx scripts/ai-real-retry.ts <job-id>
import { aiConfigSchema, createProviders, embeddingOptions } from "../packages/ai";
import { assessmentExecutors, assessmentHandlers, workerLimits } from "../packages/ai/assessment/service";
import { useEmbeddings } from "../packages/ai/retrieval";
import { startWorker } from "../packages/ai/worker";
import { pool, rows, sql } from "../packages/database";
import { assertIsolated } from "./lib/real-run";

assertIsolated();
const [jobId] = process.argv.slice(2);
const config = aiConfigSchema.parse({ ...process.env, AI_ENABLED: "true", AI_TEST_PROVIDERS: "none", SPEAKING_AUDIO_ENABLED: "true", GEMINI_AUDIO_ENABLED: "true", STT_ENABLED: "true" });
const providers = createProviders(config);
useEmbeddings(embeddingOptions(config));
const reset = await rows<{ role: string }>(sql`update assessment_runs set status = 'pending', run_after = now(), error = null, finished = null
  where job_id = ${jobId} and status in ('failed','skipped') returning role`);
await rows(sql`delete from assessment_runs where job_id = ${jobId} and role = 'consolidate'`);
await rows(sql`update assessment_jobs set status = 'evaluating', finished = null, error = null where id = ${jobId}`);
console.log(`retrying ${reset.map((r) => r.role).join(", ")}`);
const started = Date.now();
const worker = startWorker({ config, handlers: assessmentHandlers({ config, providers }), executors: assessmentExecutors({ config, providers }), limits: workerLimits({ config, providers }), pollMs: 1000 });
const terminal = ["completed", "completed_with_uncertainty", "partially_completed", "failed", "cancelled"];
let status = "evaluating";
while (!terminal.includes(status)) {
  await new Promise((r) => setTimeout(r, 5000));
  [{ status }] = await rows<{ status: string }>(sql`select status from assessment_jobs where id = ${jobId}`);
}
await worker.stop();
const runs = await rows(sql`select role, status, model, attempts, usage, started::text, finished::text, error,
  (select json_agg(c) from jsonb_array_elements(output->'criteria') c) criteria from assessment_runs where job_id = ${jobId} order by role`);
const attempts = await rows(sql`select role, attempt, outcome, category, reason, output_tokens, max_output_tokens, truncated, ms from ai_structured_attempts where job_id = ${jobId} order by id`);
const [job] = await rows<{ result: Record<string, unknown> }>(sql`select result from assessment_jobs where id = ${jobId}`);
const [spend] = await rows<{ usd: number; calls: number }>(sql`select coalesce(sum(actual_usd),0)::float8 usd, count(*)::int calls from ai_usage where job_id = ${jobId}`);
console.log(JSON.stringify({ status, retrySeconds: Math.round((Date.now() - started) / 1000), spend, attempts, runs: runs.map((r) => ({ ...r, criteria: (r.criteria as { criterion: string; band: number | null }[] | null)?.map((c) => `${c.criterion}:${c.band}`) })), result: { practiceBand: job.result?.practiceBand, consensus: job.result?.consensus, pronunciationEvidence: job.result?.pronunciationEvidence, criteria: (job.result?.criteria as { criterion: string; band: number | null; agreement: string }[] | undefined)?.map((c) => `${c.criterion}:${c.band}(${c.agreement})`), improvements: (job.result?.improvements as { source: string; at: number | null }[] | undefined)?.map((i) => `${i.source}@${i.at}`) } }, null, 1));
await pool.end();
process.exit(0);
