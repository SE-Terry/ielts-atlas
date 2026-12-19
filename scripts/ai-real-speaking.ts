// Real Speaking assessment smoke test through the actual worker (isolated database): a clip of
// an official IELTS Speaking sample recording is stored as a learner recording, then both
// providers review it independently (Gemini hears the audio; the local model reads the
// whisper.cpp transcript and measurements) and the reviews are consolidated.
// Usage: DATABASE_URL=<.../atlas_migcheck> node --env-file=.env --env-file=.env.ai --import tsx scripts/ai-real-speaking.ts <label> <asset-path> <start-s> <seconds> "<question>"
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AUDIO_CONSENT_VERSION, aiConfigSchema, createProviders, embeddingOptions } from "../packages/ai";
import { RUBRIC_VERSION } from "../packages/ai/assessment/rubric";
import { assessmentExecutors, assessmentHandlers, workerLimits } from "../packages/ai/assessment/service";
import { SPEAKING_PROMPT_VERSION } from "../packages/ai/assessment/speaking";
import { probe } from "../packages/ai/speech";
import { useEmbeddings } from "../packages/ai/retrieval";
import { startWorker } from "../packages/ai/worker";
import { env, pool, rows, sql } from "../packages/database";
import { assertIsolated } from "./lib/real-run";

assertIsolated();
const [label, assetPath, start, seconds, question, partArg] = process.argv.slice(2);
const part = Number(partArg ?? 1) as 1 | 2 | 3;
if (!question) throw new Error("usage: ai-real-speaking.ts <label> <asset-path> <start-s> <seconds> <question>");
const config = aiConfigSchema.parse({ ...process.env, AI_ENABLED: "true", AI_TEST_PROVIDERS: "none", SPEAKING_AUDIO_ENABLED: "true", GEMINI_AUDIO_ENABLED: "true", STT_ENABLED: "true" });
const providers = createProviders(config);
useEmbeddings(embeddingOptions(config));

const owner = `bench-${randomUUID()}`;
await rows(sql`insert into "user"(id, name, email, "emailVerified", "createdAt", "updatedAt") values(${owner}, 'Benchmark learner', ${`${owner}@example.test`}, true, now(), now())`);
const [{ v }] = await rows<{ v: string }>(sql`select v from publication`);
const [practice] = await rows<{ id: string }>(sql`insert into practices(owner, v, skill, mode, status) values(${owner}, ${v}, 'speaking', 'individual', 'completed') returning id`);

// Store the clip exactly as an uploaded recording would be: Opus in WebM, private storage.
const id = randomUUID();
const relative = join("recordings", owner, `${id}.webm`);
const file = join(config.AI_STORAGE_PATH, relative);
mkdirSync(join(config.AI_STORAGE_PATH, "recordings", owner), { recursive: true, mode: 0o700 });
execFileSync("ffmpeg", ["-v", "error", "-ss", start, "-t", seconds, "-i", join(env.ASSET_ROOT, assetPath), "-ac", "1", "-c:a", "libopus", "-b:a", "32k", "-y", file]);
const bytes = readFileSync(file);
const { duration } = await probe(file);
await rows(sql`insert into speech_recordings(id, owner, session_id, ordinal, path, mime, bytes, duration_s, sha256)
  values(${id}, ${owner}, ${practice.id}, 0, ${relative}, 'audio/webm', ${bytes.length}, ${duration}, ${createHash("sha256").update(bytes).digest("hex")})`);
const prompt = { question, area: `Speaking Part ${part}`, part, topic: null, scope: part === 2 ? "part_practice" : "single_answer", source: "ielts" };
const [rev] = await rows<{ id: string }>(sql`
  insert into submission_revisions(owner, session_id, ordinal, skill, prompt_id, prompt, response, words, checksum, audio_id)
  values(${owner}, ${practice.id}, 0, 'speaking', 'bench-speaking', ${JSON.stringify(prompt)}, '', 0, ${createHash("sha256").update(bytes).digest("hex")}, ${id}) returning id`);
const submitted = Date.now();
const [job] = await rows<{ id: string }>(sql`
  insert into assessment_jobs(owner, revision_id, skill, mode, status, rubric_version, prompt_version, consent_version)
  values(${owner}, ${rev.id}, 'speaking', 'dual', 'queued', ${RUBRIC_VERSION}, ${SPEAKING_PROMPT_VERSION}, ${AUDIO_CONSENT_VERSION}) returning id`);
console.log(`[${label}] speaking job ${job.id}, clip ${Math.round(duration)} s`);

const ctx = { config, providers };
const worker = startWorker({ config, handlers: assessmentHandlers(ctx), executors: assessmentExecutors(ctx), limits: workerLimits(ctx), pollMs: 1000 });
const terminal = ["completed", "completed_with_uncertainty", "partially_completed", "failed", "cancelled"];
let status = "queued";
let last = "";
while (!terminal.includes(status)) {
  await new Promise((r) => setTimeout(r, 5000));
  [{ status }] = await rows<{ status: string }>(sql`select status from assessment_jobs where id = ${job.id}`);
  const runs = await rows<{ role: string; status: string }>(sql`select role, status from assessment_runs where job_id = ${job.id} order by role`);
  const line = `${status} | ${runs.map((r) => `${r.role}:${r.status}`).join(" ")}`;
  if (line !== last) console.log(`[${label}] ${Math.round((Date.now() - submitted) / 1000)}s ${line}`);
  last = line;
}
await worker.stop();
const runs = await rows<{ role: string; status: string; model: string | null; output: Record<string, unknown> | null; usage: unknown; started: string | null; finished: string | null; error: string | null }>(
  sql`select role, status, model, output, usage, started::text, finished::text, error from assessment_runs where job_id = ${job.id} order by started nulls last`,
);
const [t] = await rows<{ text: string; engine: string; processing_ms: number | null; segments: unknown[] | null }>(sql`select text, engine, processing_ms, segments from speech_transcripts where recording_id = ${id}`);
const attempts = await rows(sql`select provider, purpose, role, attempt, outcome, category, reason, output_tokens, max_output_tokens, truncated, ms from ai_structured_attempts where job_id = ${job.id} order by id`);
const [m] = await rows<{ measurements: Record<string, unknown> }>(sql`select measurements from speech_measurements where recording_id = ${id}`);
const [result] = await rows<{ status: string; result: Record<string, unknown> | null }>(sql`select status, result from assessment_jobs where id = ${job.id}`);
const [spend] = await rows<{ usd: number }>(sql`select coalesce(sum(actual_usd), 0)::float8 usd from ai_usage where job_id = ${job.id}`);
const crit = (o: Record<string, unknown> | null | undefined) => (o?.criteria as { criterion: string; band: number | null }[] | undefined)?.map((c) => `${c.criterion}:${c.band}`) ?? null;
const record = {
  at: new Date().toISOString(),
  label,
  job: job.id,
  status: result.status,
  clipSeconds: Math.round(duration),
  totalSeconds: Math.round((Date.now() - submitted) / 1000),
  transcriptEngine: t?.engine ?? null,
  transcriptWords: t?.text.split(/\s+/).length ?? null,
  transcriptionMs: t?.processing_ms ?? null,
  transcriptSegments: t?.segments?.length ?? null,
  structuredAttempts: attempts,
  measurements: m?.measurements ? Object.fromEntries(Object.entries(m.measurements).filter(([k]) => k !== "limitations")) : null,
  runs: runs.map((r) => ({ role: r.role, status: r.status, model: r.model, seconds: r.started && r.finished ? Math.round((Date.parse(r.finished) - Date.parse(r.started)) / 1000) : null, criteria: crit(r.output), heardAudio: (r.output as { heardAudio?: boolean } | null)?.heardAudio ?? null, pronunciationClaimRejected: (r.output as { pronunciationClaimRejected?: boolean } | null)?.pronunciationClaimRejected ?? null, unverifiedQuotes: (r.output as { unverifiedQuotes?: number } | null)?.unverifiedQuotes ?? null, usage: r.usage, started: r.started, finished: r.finished, error: r.error })),
  consolidated: result.result && { practiceBand: result.result.practiceBand ?? null, dual: result.result.dual ?? null, consensus: result.result.consensus ?? null, pronunciationEvidence: result.result.pronunciationEvidence ?? null, improvementsWithTime: (result.result.improvements as { at: number | null }[] | undefined)?.filter((i) => i.at !== null).length ?? null, improvements: (result.result.improvements as unknown[] | undefined)?.length ?? null, criteria: (result.result.criteria as { criterion: string; band: number | null; agreement: string }[] | undefined)?.map((c) => `${c.criterion}:${c.band}(${c.agreement})`) },
  geminiSpendUsd: spend.usd,
};
appendFileSync("/mnt/data/ielts-atlas/benchmarks/real-assessments.jsonl", `${JSON.stringify(record)}\n`);
console.log(JSON.stringify(record, null, 1));
await pool.end();
process.exit(0);
