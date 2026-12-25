import { aiConfig, createProviders, embeddingOptions, indexEmbeddings } from "../../../packages/ai";
import { assessmentExecutors, assessmentHandlers, workerLimits } from "../../../packages/ai/assessment/service";
import { refreshIndex, useEmbeddings } from "../../../packages/ai/retrieval";
import { startWorker } from "../../../packages/ai/worker";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { log, pool } from "../../../packages/database";

/**
 * IELTS Atlas assessment worker (systemd: atlas-assessment-worker). No network listener:
 * it only talks to PostgreSQL, the loopback model server and, when configured, Google.
 */
const config = aiConfig();
const providers = createProviders(config);
log.info({
  event: "worker-config",
  ai: config.AI_ENABLED,
  gemini: providers.gemini ? config.GEMINI_ASSESSMENT_MODEL : "off",
  local: providers.local ? config.LOCAL_AI_MODEL : "off",
  dailyBudgetUsd: config.AI_DAILY_BUDGET_USD,
});

// Keep the knowledge index in step with the published catalogue (incremental, cheap when unchanged).
const refresh = async () => {
  const done = await refreshIndex();
  if (done) log.info({ event: "knowledge-reindexed", ...done });
  return done !== null;
};
await refresh();

// Search by meaning: add vectors for new chunks in the background; search falls back to keywords meanwhile.
const embeddings = embeddingOptions(config);
useEmbeddings(embeddings);
const embed = async () => {
  if (!embeddings) return;
  await indexEmbeddings(embeddings)
    .then((n) => log.info({ event: "embeddings-indexed", added: n }))
    .catch((e) => log.warn({ event: "embeddings-index-failed", reason: e instanceof Error ? e.message : String(e) }));
};
let indexing: Promise<void> | null = embed().finally(() => (indexing = null));

// The owner can publish a revision at any time: follow it within a minute, without a restart.
const follow = setInterval(() => {
  indexing ??= refresh()
    .then((changed) => (changed ? embed() : undefined))
    .catch((e) => log.warn({ event: "knowledge-refresh-failed", reason: e instanceof Error ? e.message : String(e) }))
    .finally(() => (indexing = null));
}, 60_000);

const ctx = { config, providers };
const worker = startWorker({
  config,
  handlers: assessmentHandlers(ctx),
  executors: assessmentExecutors(ctx),
  // `scripts/ai-control.ts pause` creates this file; `resume` removes it. No restart needed.
  paused: () => existsSync(join(config.AI_STORAGE_PATH, "control", "worker-paused")),
  // gemini and local per their settings; stt (CPU speech recognition) one at a time.
  limits: workerLimits(ctx),
});

let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    clearInterval(follow);
    await worker.stop();
    await pool.end();
    process.exit(0);
  });
