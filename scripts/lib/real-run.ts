// Run one real assessment through the actual worker code against an isolated database copy:
// queue -> both independent reviews in parallel -> cross-review if the policy calls for it ->
// consolidation -> events. Real providers; Gemini spend is capped by the configured budgets.
import { createHash, randomUUID } from "node:crypto";
import { appendFileSync } from "node:fs";
import { aiConfigSchema, createProviders, embeddingOptions } from "../../packages/ai";
import { RUBRIC_VERSION } from "../../packages/ai/assessment/rubric";
import { assessmentExecutors, assessmentHandlers } from "../../packages/ai/assessment/service";
import { WRITING_PROMPT_VERSION } from "../../packages/ai/assessment/writing";
import { useEmbeddings } from "../../packages/ai/retrieval";
import { startWorker } from "../../packages/ai/worker";
import { rows, sql } from "../../packages/database";

export type RunInput = {
  label: string;
  mode?: "dual" | "local" | "cloud";
  question: string;
  essay: string;
  module: "Academic" | "General Training";
  task: 1 | 2;
  asset?: string | null;
  page?: number | null;
  excludeRecords?: string[];
  log?: boolean;
};

export function assertIsolated() {
  const db = new URL(String(process.env.DATABASE_URL)).pathname.slice(1);
  if (!["atlas_e2e", "atlas_migcheck"].includes(db)) throw new Error(`Refusing to run against ${db}: use an isolated copy`);
}

let shared: { config: ReturnType<typeof aiConfigSchema.parse>; providers: ReturnType<typeof createProviders> } | null = null;
function setup() {
  if (shared) return shared;
  const config = aiConfigSchema.parse({ ...process.env, AI_ENABLED: "true", AI_TEST_PROVIDERS: "none" });
  const providers = createProviders(config);
  useEmbeddings(embeddingOptions(config));
  shared = { config, providers };
  return shared;
}

export async function runAssessment(input: RunInput) {
  assertIsolated();
  const { config, providers } = setup();
  const mode = input.mode ?? "dual";
  if (mode !== "local" && !providers.gemini) throw new Error("Gemini is not configured");
  if (mode !== "cloud" && !providers.local) throw new Error("The local model is not configured");
  const owner = `bench-${randomUUID()}`;
  await rows(sql`insert into "user"(id, name, email, "emailVerified", "createdAt", "updatedAt") values(${owner}, 'Benchmark learner', ${`${owner}@example.test`}, true, now(), now())`);
  const [{ v }] = await rows<{ v: string }>(sql`select v from publication`);
  const [practice] = await rows<{ id: string }>(sql`insert into practices(owner, v, skill, mode, status) values(${owner}, ${v}, 'writing', 'individual', 'completed') returning id`);
  const words = input.essay.split(/\s+/).filter(Boolean).length;
  const prompt = {
    question: input.question,
    area: `${input.module} Writing Task ${input.task}`,
    module: input.module,
    task: input.task,
    source: "ielts",
    asset: input.asset ?? null,
    page: input.page ?? null,
    excludeRecords: input.excludeRecords ?? [],
  };
  const [rev] = await rows<{ id: string }>(sql`
    insert into submission_revisions(owner, session_id, ordinal, skill, prompt_id, prompt, response, words, checksum)
    values(${owner}, ${practice.id}, 0, 'writing', 'bench-sample', ${JSON.stringify(prompt)}, ${input.essay}, ${words}, ${createHash("sha256").update(input.essay).digest("hex")}) returning id`);
  const submitted = Date.now();
  const [job] = await rows<{ id: string }>(sql`
    insert into assessment_jobs(owner, revision_id, skill, mode, status, rubric_version, prompt_version, consent_version)
    values(${owner}, ${rev.id}, 'writing', ${mode}, 'queued', ${RUBRIC_VERSION}, ${WRITING_PROMPT_VERSION}, ${mode === "local" ? null : "bench"}) returning id`);
  await rows(sql`insert into assessment_events(job_id, stage, status, detail) values(${job.id}, 'saved', 'completed', 'Benchmark submission')`);
  if (input.log !== false) console.log(`[${input.label}] job ${job.id} queued (${mode}), ${words} words`);

  const ctx = { config, providers };
  const worker = startWorker({
    config,
    handlers: assessmentHandlers(ctx),
    executors: assessmentExecutors(ctx),
    limits: { ...(providers.gemini ? { gemini: 2 } : {}), ...(providers.local ? { local: 1 } : {}) },
    pollMs: 1000,
  });
  const terminal = ["completed", "completed_with_uncertainty", "partially_completed", "failed", "cancelled"];
  let status = "queued";
  let last = "";
  while (!terminal.includes(status)) {
    await new Promise((r) => setTimeout(r, 5000));
    [{ status }] = await rows<{ status: string }>(sql`select status from assessment_jobs where id = ${job.id}`);
    const runs = await rows<{ role: string; status: string }>(sql`select role, status from assessment_runs where job_id = ${job.id} order by role`);
    const line = `${status} | ${runs.map((r) => `${r.role}:${r.status}`).join(" ")}`;
    if (line !== last && input.log !== false) console.log(`[${input.label}] ${Math.round((Date.now() - submitted) / 1000)}s ${line}`);
    last = line;
  }
  await worker.stop();

  const runs = await rows<{ role: string; provider: string; status: string; attempts: number; model: string | null; usage: Record<string, unknown> | null; output: Record<string, unknown> | null; started: string | null; finished: string | null; error: string | null }>(
    sql`select role, provider, status, attempts, model, usage, output, started::text, finished::text, error from assessment_runs where job_id = ${job.id} order by started nulls last`,
  );
  const events = await rows<{ stage: string; status: string; detail: string | null; at: string }>(sql`select stage, status, detail, at::text at from assessment_events where job_id = ${job.id} order by at`);
  const [result] = await rows<{ status: string; result: Record<string, unknown> | null }>(sql`select status, result from assessment_jobs where id = ${job.id}`);
  const [spend] = await rows<{ usd: number }>(sql`select coalesce(sum(actual_usd), 0)::float8 usd from ai_usage where job_id = ${job.id}`);
  const review = (p: string) => runs.find((r) => r.role === `review:${p}` && r.status === "completed")?.output as { estimatedTaskBand?: number; criteria?: { criterion: string; band: number }[]; rejectedQuotes?: string[]; annotations?: unknown[] } | undefined;
  const bands = (r?: { criteria?: { criterion: string; band: number }[] }) => (r?.criteria ? Object.fromEntries(r.criteria.map((c) => [c.criterion, c.band])) : null);
  const report = result.result as { estimatedTaskBand?: number; dual?: boolean; criteria?: { criterion: string; band: number; agreement: string; providerBands: Record<string, number> }[] } | null;
  const record = {
    at: new Date().toISOString(),
    label: input.label,
    mode,
    job: job.id,
    status: result.status,
    words,
    totalSeconds: Math.round((Date.now() - submitted) / 1000),
    runs: runs.map((r) => ({ role: r.role, status: r.status, attempts: r.attempts, model: r.model, seconds: r.started && r.finished ? Math.round((Date.parse(r.finished) - Date.parse(r.started)) / 1000) : null, error: r.error, usage: r.usage })),
    events: events.map((e) => ({ stage: e.stage, status: e.status, detail: e.detail, t: Math.round((Date.parse(e.at) - submitted) / 1000) })),
    gemini: { band: review("gemini")?.estimatedTaskBand ?? null, bands: bands(review("gemini")), rejectedQuotes: review("gemini")?.rejectedQuotes?.length ?? null, annotations: review("gemini")?.annotations?.length ?? null },
    local: { band: review("local")?.estimatedTaskBand ?? null, bands: bands(review("local")), rejectedQuotes: review("local")?.rejectedQuotes?.length ?? null, annotations: review("local")?.annotations?.length ?? null },
    consolidated: report && { band: report.estimatedTaskBand ?? null, dual: report.dual ?? null, criteria: report.criteria?.map((c) => ({ c: c.criterion, band: c.band, agreement: c.agreement, providers: c.providerBands })) },
    geminiSpendUsd: spend.usd,
  };
  appendFileSync("/mnt/data/ielts-atlas/benchmarks/real-assessments.jsonl", `${JSON.stringify(record)}\n`);
  return record;
}
