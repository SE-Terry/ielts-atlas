import { aiConfig, createProviders, embeddingOptions, indexEmbeddings } from "../../../packages/ai";
import { assessmentExecutors, assessmentHandlers } from "../../../packages/ai/assessment/service";
import { reindex, useEmbeddings } from "../../../packages/ai/retrieval";
import { startWorker } from "../../../packages/ai/worker";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { log, pool, rows, sql } from "../../../packages/database";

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
const [{ stale }] = await rows<{ stale: boolean }>(sql`
  select not exists(select 1 from knowledge_chunks k join publication p on p.v = k.v)
      or exists(select 1 from knowledge_chunks k join publication p on p.v <> k.v) stale`);
if (stale) log.info({ event: "knowledge-reindexed", ...(await reindex()) });

// Search by meaning: add vectors for new chunks in the background; search falls back to keywords meanwhile.
const embeddings = embeddingOptions(config);
useEmbeddings(embeddings);
if (embeddings)
  indexEmbeddings(embeddings)
    .then((n) => log.info({ event: "embeddings-indexed", added: n }))
    .catch((e) => log.warn({ event: "embeddings-index-failed", reason: e instanceof Error ? e.message : String(e) }));

const ctx = { config, providers };
const worker = startWorker({
  config,
  handlers: assessmentHandlers(ctx),
  executors: assessmentExecutors(ctx),
  // `scripts/ai-control.ts pause` creates this file; `resume` removes it. No restart needed.
  paused: () => existsSync(join(config.AI_STORAGE_PATH, "control", "worker-paused")),
  limits: {
    ...(providers.gemini ? { gemini: Math.max(1, config.GEMINI_MAX_CONCURRENT_REQUESTS) } : {}),
    ...(providers.local ? { local: Math.max(1, config.LOCAL_AI_MAX_CONCURRENT_REQUESTS) } : {}),
  },
});

let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    await worker.stop();
    await pool.end();
    process.exit(0);
  });
