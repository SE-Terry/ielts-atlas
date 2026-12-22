/**
 * One complete Academic mock with real AI reviewers, through the ordinary API, queue and worker, on
 * an isolated database. Answers, speech and learner are synthetic; the exam material is original.
 *
 *   DATABASE_URL=<.../atlas_e2e_p911bench> BENCH_OUT=<private folder> \
 *     node --env-file=<.env.ai> --import tsx scripts/ai-real-mock.ts [--check]
 *
 * Spending is bounded before anything is sent: this database's ledger starts with what production
 * has already spent today and this month, and the daily limit is lowered to that plus BENCH_USD
 * (at most 1.00), never above the configured limits. `--check` stops before the first request;
 * `--rehearse` runs everything with the scripted reviewers, at no cost.
 */
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { closeSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, freemem } from "node:os";
import { join } from "node:path";

const DB = "atlas_e2e_p911bench";
const url = new URL(String(process.env.DATABASE_URL));
if (url.host !== "127.0.0.1:55491" || url.pathname !== `/${DB}`) throw new Error(`This benchmark only runs on ${DB} in the isolated container`);
const out = String(process.env.BENCH_OUT ?? "");
if (!out.startsWith("/mnt/data/ielts-atlas/")) throw new Error("BENCH_OUT must be a private folder");
const extra = Math.min(1, Number(process.env.BENCH_USD ?? 1));
const checkOnly = process.argv.includes("--check");
const rehearse = process.argv.includes("--rehearse");
const PORT = 3781;
const origin = `http://127.0.0.1:${PORT}`;
const storage = join(out, "storage");
mkdirSync(storage, { recursive: true, mode: 0o700 });

/** Production is only read, inside a read-only session. */
const production = (query: string) =>
  execFileSync("docker", ["exec", "ielts-atlas-postgres-1", "psql", "-XAtq", "-U", "atlas", "-d", "atlas", "-c", "set default_transaction_read_only=on", "-c", query], { encoding: "utf8" }).trim();
const SPENT = "coalesce(sum(case when status='settled' then actual_usd when status in ('reserved','uncertain') then reserved_usd else 0 end),0)";
const productionState = () => {
  const [day, month, open] = production(
    `with bounds as (select date_trunc('day',now(),'UTC') d, date_trunc('month',now(),'UTC') m)
     select (select ${SPENT} from ai_usage,bounds where created>=d) + (select coalesce(sum(usd),0) from ai_operational_costs,bounds where occurred>=d),
            (select ${SPENT} from ai_usage,bounds where created>=m) + (select coalesce(sum(usd),0) from ai_operational_costs,bounds where occurred>=m),
            (select count(*) from assessment_jobs where finished is null)`,
  ).split("|").map(Number);
  return { day, month, open };
};
const before = productionState();
if (before.open) throw new Error("Production has an assessment in progress: not starting");
const daily = Math.min(2, Number(process.env.AI_DAILY_BUDGET_USD ?? 2), before.day + extra);
if (Number(process.env.AI_MONTHLY_BUDGET_USD ?? 20) > 20) throw new Error("The monthly limit is above 20 USD");
// The daily total starts again at midnight UTC, which would allow a second share of BENCH_USD.
if (new Date().getUTCHours() >= 21) throw new Error("Too close to midnight UTC");
Object.assign(process.env, {
  AI_ENABLED: "true", AI_TEST_PROVIDERS: rehearse ? "scripted" : "none", AI_BETA_USERS: "*", AI_DAILY_BUDGET_USD: String(daily), AI_STORAGE_PATH: storage, EXAM_SYNTHETIC: "true",
  API_PORT: String(PORT), AUTH_BASE_URL: origin, ALLOWED_ORIGINS: origin, ALLOW_SIGNUP: "false", AUTH_SECRET: randomBytes(32).toString("hex"), DATASET_ROOT: "/nonexistent",
});

const { pool } = await import("../packages/database");
const { approveFixtures, seedExamFixtures } = await import("./exam-fixtures");
const q = (text: string, values: unknown[] = []) => pool.query(text, values).then((r) => r.rows);
if ((await q('select count(*)::int n from "user"'))[0].n || (await q("select count(*)::int n from ai_usage"))[0].n) throw new Error("Use a fresh database: the benchmark runs once");

// The shared ledger, carried over: this month before today, and today.
for (const [usd, when] of [[before.month - before.day, "date_trunc('day', now() at time zone 'utc') at time zone 'utc' - interval '1 second'"], [before.day, "now()"]] as const)
  if (usd > 0) await q(`insert into ai_usage(created,provider,model,purpose,status,actual_usd,settled) values(greatest(${when}, date_trunc('month', now() at time zone 'utc') at time zone 'utc'),'gemini','carried-from-production','carried','settled',$1,now())`, [usd]);

const fixtures = await seedExamFixtures(pool, String(process.env.ASSET_ROOT));
// Task 1 is a real original visual instead of the drawn test bars, so that the reviewers have something to judge.
const TASK1 = "atlas-academic-p910-island-wetland-reserve-v1";
const [task1] = await q("select p.id, c.body from prompts p join canonical c on c.v=p.v and c.id=p.canonical_id where p.v=$1 and (p.id=$2 or p.canonical_id=$2) limit 1", [fixtures.v, TASK1]);
if (!task1) throw new Error("The original Task 1 visual is missing");
await approveFixtures(pool, { ...fixtures, task1: [task1.id], scenarios: fixtures.scenarios.slice(0, 1) });

const TASK1_ANSWER = readFileSync(join(out, "task1.txt"), "utf8").trim();
const TASK2_ANSWER = readFileSync(join(out, "task2.txt"), "utf8").trim();
const speech = [1, 2, 3].map((n) => {
  const file = join(out, `speech-${n}.webm`);
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `flite=textfile=${join(out, `speech-${n}.txt`)}:voice=slt,atempo=0.8`, "-ac", "1", "-ar", "48000", "-c:a", "libopus", "-b:a", "32k", "-y", file]);
  return { file, seconds: Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" })) };
});
console.log(JSON.stringify({ production: before, dailyLimit: daily, monthlyLimit: Number(process.env.AI_MONTHLY_BUDGET_USD), task1: task1.id, speechSeconds: speech.map((s) => Math.round(s.seconds)) }));
if (checkOnly) {
  await pool.end();
  process.exit(0);
}

const email = "bench-learner@atlas.invalid";
const password = randomBytes(24).toString("hex");
execFileSync("node", ["--import", "tsx", "packages/database/provision.ts", email, "Synthetic Benchmark"], { input: password, stdio: ["pipe", "ignore", "inherit"] });

const children = new Set<ChildProcess>();
function serve(name: string, args: string[]) {
  const log = openSync(join(out, `${name}.log`), "a", 0o600);
  const child = spawn("node", args, { stdio: ["ignore", log, log], env: process.env });
  closeSync(log);
  children.add(child);
  child.once("exit", () => children.delete(child));
  return child;
}
const stop = () => {
  for (const c of children) c.kill();
};
process.once("exit", stop);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function api() {
  const child = serve("api", ["apps/api/dist/main.js"]);
  for (let i = 0; i < 60; i++, await wait(500)) if (await fetch(`${origin}/api/v1/health`).then((r) => r.ok, () => false)) return child;
  throw new Error("The API did not start");
}
let cookie = "";
async function login() {
  const r = await fetch(`${origin}/api/auth/sign-in/email`, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  if (!r.ok) throw new Error(`Sign-in failed (${r.status})`);
  cookie = String(r.headers.get("set-cookie")).split(";")[0];
}
// biome-ignore lint/suspicious/noExplicitAny: a script reading its own API
async function call(path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<any> {
  const r = await fetch(`${origin}/api/v1/${path}`, { method, headers: { origin, cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(json).slice(0, 200)}`);
  return json;
}

// The machine and the live site, every five seconds.
type Sample = { t: number; cpu: number; memAvailableMb: number; swapUsedMb: number; gpu: number; gpuMemMb: number; apiMs: number | null; webMs: number | null; workerRssMb: number | null };
const samples: Sample[] = [];
let zero = Date.now();
const ticks = () => cpus().reduce((a, c) => ({ idle: a.idle + c.times.idle, all: a.all + Object.values(c.times).reduce((x, y) => x + y, 0) }), { idle: 0, all: 0 });
let previous = ticks();
async function reach(target: string) {
  const t = performance.now();
  return fetch(target, { redirect: "manual", signal: AbortSignal.timeout(4500) }).then(async (r) => (await r.arrayBuffer(), r.status < 400 ? Math.round(performance.now() - t) : null), () => null);
}
let workerPid: number | undefined;
async function sample() {
  const now = ticks();
  const mem = Object.fromEntries(readFileSync("/proc/meminfo", "utf8").split("\n").map((l) => l.split(/:\s+/)).filter((x) => x[1]).map(([k, v]) => [k, Number.parseInt(v, 10) / 1024]));
  const [gpu, gpuMemMb] = execFileSync("nvidia-smi", ["--query-gpu=utilization.gpu,memory.used", "--format=csv,noheader,nounits"], { encoding: "utf8" }).split("\n")[0].split(",").map(Number);
  const [apiMs, webMs] = await Promise.all([reach("http://127.0.0.1:3100/api/v1/health"), reach("http://127.0.0.1:3000/")]);
  let workerRssMb: number | null = null;
  try {
    workerRssMb = Math.round(Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${workerPid}/status`, "utf8"))?.[1]) / 1024);
  } catch {}
  samples.push({ t: Math.round((Date.now() - zero) / 1000), cpu: Math.round(100 * (1 - (now.idle - previous.idle) / Math.max(1, now.all - previous.all))), memAvailableMb: Math.round(mem.MemAvailable ?? freemem() / 1e6), swapUsedMb: Math.round(mem.SwapTotal - mem.SwapFree), gpu, gpuMemMb, apiMs, webMs, workerRssMb });
  previous = now;
}

if (await fetch(`${origin}/api/v1/health`).then(() => true, () => false)) throw new Error(`Port ${PORT} is in use`);
let server = await api();
await login();
await sample();
const modes = await call("exams/modes");
const exam = await call("exams", { request: randomUUID(), kind: "full", tier: "exam" });
const essays = { kind: "written", responses: [TASK1_ANSWER, TASK2_ANSWER] };
for (const position of [0, 1]) {
  const open = await call(`exams/${exam.id}/sections/${position}/start`, {});
  const ids: string[] = open.active.content.sections.flatMap((s: { groups: { items: { id: string }[] }[] }) => s.groups.flatMap((g) => g.items.map((i) => i.id)));
  const key = new Map((await q("select id, answer from items where v=$1 and id=any($2)", [fixtures.v, ids])).map((r) => [r.id, r.answer]));
  await call(`exams/${exam.id}/sections/${position}/submit`, { payload: { kind: "objective", answers: Object.fromEntries(ids.slice(0, 30).map((id) => [id, { kind: "text", value: key.get(id) }])) } });
}
await call(`exams/${exam.id}/sections/2/start`, {});
await call(`exams/${exam.id}/sections/2/submit`, { payload: essays });
const speaking = await call(`exams/${exam.id}/sections/3/start`, {});
for (const [ordinal, s] of speech.entries()) {
  const r = await fetch(`${origin}/api/v1/recordings?session=${speaking.active.practice}&ordinal=${ordinal}`, { method: "POST", headers: { origin, cookie, "content-type": "audio/webm" }, body: new Uint8Array(readFileSync(s.file)) });
  if (r.status !== 201) throw new Error(`Recording ${ordinal + 1}: ${r.status}`);
}
await call(`exams/${exam.id}/sections/3/submit`, { payload: { kind: "written", responses: ["", "", ""] } });
await call("me/ai", { mode: "dual", cloudConsent: true }, "PUT");
await call("me/ai/audio", { audioConsent: true }, "PUT");

const worker = serve("worker", ["--import", "tsx", "apps/worker/src/main.ts"]);
workerPid = worker.pid;
zero = Date.now();
const requested = new Date().toISOString();
await Promise.all([1, 2, 3].map(() => call(`exams/${exam.id}/assess`, {}))); // pressed three times
const jobsAfterRequest = (await q("select count(*)::int n from assessment_jobs"))[0].n;

const FINAL = ["completed", "completed_with_uncertainty", "partially_completed", "failed", "cancelled"];
const timeline: unknown[] = [];
const recovery: Record<string, unknown> = {};
let last = "";
let sampling = Date.now();
const LIMIT = Number(process.env.BENCH_MINUTES ?? 150) * 60_000;
for (;;) {
  await wait(1000);
  if (Date.now() - sampling >= 5000) {
    sampling = Date.now();
    await sample();
  }
  const jobs = await q("select id, skill, status from assessment_jobs order by created");
  const line = jobs.map((j) => `${j.skill}:${j.status}`).join(" ");
  if (line !== last) {
    last = line;
    const view = await call(`exams/${exam.id}`);
    const r = view.results;
    const entry = { t: Math.round((Date.now() - zero) / 1000), jobs: line, overall: r.overall, overallState: r.overallState, assess: r.assess, bands: r.components.map((c: { skill: string; band: unknown; note?: string }) => ({ skill: c.skill, band: c.band })) };
    timeline.push(entry);
    console.log(JSON.stringify(entry));
    if (!recovery.apiRestart && jobs.some((j) => FINAL.includes(j.status))) {
      // The learner closes the page, the API restarts, the learner signs in again.
      const seen = JSON.stringify([r.overallState, r.components]);
      server.kill();
      await wait(1500);
      server = await api();
      await login();
      const again = (await call(`exams/${exam.id}`)).results;
      recovery.apiRestart = { t: entry.t, sameResultAfterReload: JSON.stringify([again.overallState, again.components]) === seen, before: r.assess.done, after: again.assess.done };
    }
  }
  if (jobs.length === 5 && jobs.every((j) => FINAL.includes(j.status))) break;
  if (Date.now() - zero > LIMIT) {
    recovery.stoppedAtLimit = true;
    break;
  }
}
const wallSeconds = Math.round((Date.now() - zero) / 1000);
await sample();
await call(`exams/${exam.id}/assess`, {});
await wait(3000);
const final = await call(`exams/${exam.id}`);
const jobs = await q(`
  select j.id, j.skill, j.status, j.created, (select min(a.started) from assessment_runs a where a.job_id=j.id) started, j.finished, r.ordinal, r.prompt->>'task' task, r.prompt->>'part' part, r.words, j.result,
    (select json_agg(json_build_object('role', a.role, 'provider', a.provider, 'status', a.status, 'attempts', a.attempts, 'model', a.model, 'started', a.started, 'finished', a.finished, 'error', a.error, 'usage', a.usage, 'criteria', a.output->'criteria', 'band', a.output->'estimatedTaskBand') order by a.started nulls last) from assessment_runs a where a.job_id=j.id) runs,
    (select json_agg(json_build_object('stage', e.stage, 'status', e.status, 'at', e.at) order by e.at) from assessment_events e where e.job_id=j.id) events
  from assessment_jobs j join submission_revisions r on r.id=j.revision_id order by j.created`);
const usage = await q("select job_id, provider, model, purpose, status, reserved_usd::float8, actual_usd::float8, input_tokens, output_tokens, thought_tokens, audio_input_tokens, latency_ms, created from ai_usage where purpose<>'carried' order by id");
const attempts = await q("select job_id, provider, purpose, role, attempt, outcome, category, reason, output_tokens, truncated, ms from ai_structured_attempts order by id");
const transcripts = await q("select engine, processing_ms, length(text) characters from speech_transcripts");
const metrics = await fetch("http://127.0.0.1:11434/api/metrics").then((r) => r.json(), () => []);
const local = (Array.isArray(metrics) ? metrics : []).filter((m: { timestamp: string }) => Date.parse(m.timestamp) >= zero).map((m: { timestamp: string; model: string; tokens: unknown; duration_ms: number }) => ({ timestamp: m.timestamp, model: m.model, tokens: m.tokens, duration_ms: m.duration_ms }));
const record = { requested, wallSeconds, modes: modes.capacity, before, after: productionState(), dailyLimit: daily, jobsAfterRequest, jobsAtEnd: jobs.length, speechSeconds: speech.map((s) => s.seconds), timeline, recovery, final: final.results, jobs, usage, attempts, transcripts, local, samples };
writeFileSync(join(out, rehearse ? "rehearsal.json" : "record.json"), JSON.stringify(record, null, 1), { mode: 0o600 });
const spent = usage.filter((u) => u.status !== "released").reduce((n, u) => n + (u.actual_usd ?? u.reserved_usd ?? 0), 0);
console.log(JSON.stringify({ wallSeconds, spentUsd: spent, overall: final.results.overall, states: jobs.map((j) => `${j.skill}:${j.status}`) }));
stop();
await wait(3000);
await pool.end();
process.exit(0);
