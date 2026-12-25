/**
 * One bounded run of the integrated tutor and of independent assessment with the real models, through the ordinary
 * API, queue and worker, on a fresh isolated database. One synthetic learner, original or public material for anything
 * that leaves this server; answers with planted mistakes come from BENCH_INPUT, a private folder.
 *
 *   DATABASE_URL=<…/atlas_e2e_p10e_bench> BENCH_INPUT=<folder> BENCH_OUT=<folder> BENCH_OUTSIDE_USD=<n> BENCH_USD=<n> \
 *     node --env-file=<.env.ai> --import tsx scripts/phase10e-benchmark.ts [--check | --rehearse]
 *
 * The money is limited before anything is sent. This database's ledger starts with what production has spent today and
 * this month plus what was spent outside it (BENCH_OUTSIDE_USD, counted as today), and the daily limit is lowered to
 * that plus BENCH_USD (at most 1.50), never above the configured limits. Production is only read. New work waits while
 * production has an assessment open. --check stops before the first request; --rehearse uses the scripted models.
 */
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { closeSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { join } from "node:path";

const url = new URL(String(process.env.DATABASE_URL));
if (url.host !== "127.0.0.1:55491" || url.pathname !== "/atlas_e2e_p10e_bench") throw new Error("Only atlas_e2e_p10e_bench in the isolated container");
const folder = (name: string) => { const f = String(process.env[name] ?? ""); if (!f.startsWith("/mnt/data/ielts-atlas/")) throw new Error(`${name} must be a private folder`); return f; };
const input = folder("BENCH_INPUT"), out = folder("BENCH_OUT");
const rehearse = process.argv.includes("--rehearse");
const amount = (name: string) => { const n = Number(process.env[name]); if (!process.env[name] || !Number.isFinite(n) || n < 0) throw new Error(`${name} is required`); return n; };
const extra = Math.min(1.5, amount("BENCH_USD")), outside = amount("BENCH_OUTSIDE_USD");
const PORT = 3782, origin = `http://127.0.0.1:${PORT}`;
const storage = join(out, "storage");
mkdirSync(storage, { recursive: true, mode: 0o700 });

const production = (query: string) => execFileSync("docker", ["exec", "ielts-atlas-postgres-1", "psql", "-XAtq", "-U", "atlas", "-d", "atlas", "-c", "set default_transaction_read_only=on", "-c", query], { encoding: "utf8" }).trim();
const productionState = () => {
  const operational = production("select to_regclass('public.ai_operational_costs') is not null") === "t";
  const spent = (since: string) => `(select coalesce(sum(case when status='settled' then actual_usd when status in ('reserved','uncertain') then reserved_usd else 0 end),0) from ai_usage where created>=${since})${operational ? ` + (select coalesce(sum(usd),0) from ai_operational_costs where occurred>=${since})` : ""}`;
  const [day, month, open] = production(`select ${spent("date_trunc('day',now(),'UTC')")}, ${spent("date_trunc('month',now(),'UTC')")}, (select count(*) from assessment_jobs where finished is null)`).split("|").map(Number);
  return { day, month, open };
};
const before = productionState();
if (before.open) throw new Error("Production has an assessment in progress: not starting");
const limits = { day: Number(process.env.AI_DAILY_BUDGET_USD ?? 2), month: Number(process.env.AI_MONTHLY_BUDGET_USD ?? 10) };
if (limits.day > 2 || limits.month > 10) throw new Error("The configured limits are above 2 and 10 USD");
const daily = Math.min(limits.day, before.day + outside + extra);
if (before.month + outside + extra > limits.month) throw new Error("Not enough left this month");
if (new Date().getUTCHours() >= 20) throw new Error("Too close to midnight UTC, when the daily total starts again");
Object.assign(process.env, {
  AI_ENABLED: "true", AI_TEST_PROVIDERS: rehearse ? "scripted" : "none", AI_BETA_USERS: "*", AI_DAILY_BUDGET_USD: String(daily), AI_STORAGE_PATH: storage,
  AI_TUTOR_ENABLED: "true", AI_WRITING_ENABLED: "true", AI_SPEAKING_ENABLED: "true", COMPANION_ENABLED: "true", COMPANION_USERS: "*", ...(rehearse ? { COMPANION_SCRIPT_MS: "4000" } : {}),
  AI_PRACTICE_VISUAL_LOCAL_ENABLED: "true", AI_ATLAS_VISUAL_CLOUD_ENABLED: "false", // the proposed first step: figures for the local reviewer, nothing new for Gemini
  API_PORT: String(PORT), AUTH_BASE_URL: origin, ALLOWED_ORIGINS: origin, ALLOW_SIGNUP: "false", AUTH_SECRET: randomBytes(32).toString("hex"), DATASET_ROOT: "/nonexistent",
});

const { pool } = await import("../packages/database");
const q = (text: string, values: unknown[] = []) => pool.query(text, values).then((r) => r.rows);
if ((await q('select count(*)::int n from "user"'))[0].n || (await q("select count(*)::int n from ai_usage"))[0].n) throw new Error("Use a fresh database: the benchmark runs once");
for (const [usd, when] of [[before.month - before.day, "greatest(date_trunc('day', now(), 'UTC') - interval '1 second', date_trunc('month', now(), 'UTC'))"], [before.day + outside, "now()"]] as const)
  if (usd > 0) await q(`insert into ai_usage(created,provider,model,purpose,status,actual_usd,settled) values(${when},'gemini','carried-over','carried','settled',$1,now())`, [usd]);
const { spending } = await import("../packages/ai/budget");
const plan = JSON.parse(readFileSync(join(input, "plan.json"), "utf8")) as { public: { section: string; item: string }; local: { section: string; item: string }; writing: { name: string; prompt: string; answer: string }[]; speech: string; questions: Record<"general" | "item" | "followup" | "local" | "localFollowup" | "during" | "idle" | "stopped", string> };
const answers = Object.fromEntries(plan.writing.map((w) => [w.name, readFileSync(join(input, w.answer), "utf8").trim()]));
console.log(JSON.stringify({ production: before, outside, atMost: extra, dailyLimit: daily, ledger: await spending(), charts: await q("select metadata->>'v' version, count(*)::int n from ai_visual_evidence group by 1") }));
if (process.argv.includes("--check")) { await pool.end(); process.exit(0); }

const email = "bench-learner@atlas.invalid", password = randomBytes(24).toString("hex");
execFileSync("node", ["--import", "tsx", "packages/database/provision.ts", email, "Synthetic Benchmark"], { input: password, stdio: ["pipe", "ignore", "inherit"] });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const children = new Set<ChildProcess>();
function serve(name: string, args: string[]) {
  const log = openSync(join(out, `${name}.log`), "a", 0o600);
  const child = spawn("node", args, { stdio: ["ignore", log, log], env: process.env });
  closeSync(log);
  children.add(child);
  child.once("exit", () => children.delete(child));
  return child;
}
const stop = () => { for (const c of children) c.kill(); };
process.once("exit", stop);
if (await fetch(`${origin}/api/v1/health`).then(() => true, () => false)) throw new Error(`Port ${PORT} is in use`);
serve("api", ["apps/api/dist/main.js"]);
for (let i = 0; i < 60 && !(await fetch(`${origin}/api/v1/health`).then((r) => r.ok, () => false)); i++) await wait(500);
const signIn = await fetch(`${origin}/api/auth/sign-in/email`, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
if (!signIn.ok) throw new Error(`Sign-in failed (${signIn.status})`);
const cookie = String(signIn.headers.get("set-cookie")).split(";")[0];
// biome-ignore lint/suspicious/noExplicitAny: a script reading its own API
async function call(path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<any> {
  const r = await fetch(`${origin}/api/v1/${path}`, { method, headers: { origin, cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(json).slice(0, 200)}`);
  return json;
}

// The machine, the live site and the cameras, every five seconds ------------------------------------------------------
const zero = Date.now(), at = () => Math.round((Date.now() - zero) / 100) / 10;
const samples: Record<string, unknown>[] = [];
let busyProduction = 0, waitedForProduction = 0;
const ticks = () => cpus().reduce((a, c) => ({ idle: a.idle + c.times.idle, all: a.all + Object.values(c.times).reduce((x, y) => x + y, 0) }), { idle: 0, all: 0 });
let previous = ticks();
const reach = async (target: string) => { const t = performance.now(); return fetch(target, { redirect: "manual", signal: AbortSignal.timeout(4500) }).then(async (r) => (await r.arrayBuffer(), r.status < 400 ? Math.round(performance.now() - t) : null), () => null); };
async function sample() {
  const now = ticks();
  const mem = Object.fromEntries(readFileSync("/proc/meminfo", "utf8").split("\n").map((l) => l.split(/:\s+/)).filter((x) => x[1]).map(([k, v]) => [k, Number.parseInt(v, 10) / 1024]));
  const [gpu, gpuMemMb] = execFileSync("nvidia-smi", ["--query-gpu=utilization.gpu,memory.used", "--format=csv,noheader,nounits"], { encoding: "utf8" }).split("\n")[0].split(",").map(Number);
  const [apiMs, webMs, frigate] = await Promise.all([reach("http://127.0.0.1:3100/api/v1/health"), reach("http://127.0.0.1:3000/"), fetch("http://127.0.0.1:5000/api/stats", { signal: AbortSignal.timeout(4500) }).then((r) => r.json(), () => null)]);
  if (samples.length % 6 === 0) busyProduction = productionState().open;
  const camera = Object.values((frigate?.cameras ?? {}) as Record<string, { camera_fps: number; process_fps: number; skipped_fps: number }>)[0];
  samples.push({ t: at(), cpu: Math.round(100 * (1 - (now.idle - previous.idle) / Math.max(1, now.all - previous.all))), memAvailableMb: Math.round(mem.MemAvailable), swapUsedMb: Math.round(mem.SwapTotal - mem.SwapFree), gpu, gpuMemMb, apiMs, webMs, camera: camera ? { in: camera.camera_fps, processed: camera.process_fps, skipped: camera.skipped_fps } : null });
  previous = now;
}
await sample();
let sampling = false;
const sampler = setInterval(() => { if (sampling) return; sampling = true; void sample().catch(() => undefined).finally(() => { sampling = false; }); }, 5000);
/** Learners first: nothing new starts here while production has an assessment open. */
const clear = async () => { while (productionState().open) { waitedForProduction += 15; await wait(15_000); } };

// Tutor ------------------------------------------------------------------------------------------------------------------
type Asked = { name: string; conversation: string; answer: string; asked: number; stages: { t: number; stage: string }[] };
const tutor: Record<string, unknown>[] = [];
const sentTo = async () => Number((await q("select count(*)::int n from ai_usage where purpose='tutor' and provider='gemini' and model<>'carried-over'"))[0].n);
async function ask(name: string, body: Record<string, unknown>): Promise<Asked> {
  await clear();
  const asked = at();
  const d = await call("tutor/messages", { ...body, requestId: randomUUID() });
  return { name, conversation: d.id, answer: d.messages.at(-1).id, asked, stages: [] };
}
/** Follows an answer to its end, or with `until` to a stage on the way (null: it is still being written). */
async function settled(a: Asked, until?: (stage: string) => boolean | Promise<boolean>) {
  for (;;) {
    const [m] = await q("select status, stage, error, content, provider, model, local_only, citations, sources, notes, followups, attempt from tutor_messages where id=$1", [a.answer]);
    const stage = m.status === "pending" ? (m.stage ?? "pending") : m.status;
    if (a.stages.at(-1)?.stage !== stage) a.stages.push({ t: Math.round((at() - a.asked) * 10) / 10, stage });
    if (until && m.status === "pending" && (await until(stage))) return null;
    if (m.status !== "pending") {
      const record = { name: a.name, conversation: a.conversation, askedAt: a.asked, seconds: Math.round((at() - a.asked) * 10) / 10, ...m, stages: a.stages, sources: (m.sources ?? []).map((s: Record<string, unknown>) => ({ ref: s.ref, title: s.title, kind: s.kind, standing: s.standing, localOnly: s.localOnly, method: s.method })) };
      tutor.push(record);
      console.log(JSON.stringify({ t: at(), tutor: a.name, seconds: record.seconds, status: m.status, error: m.error, provider: m.provider, stages: a.stages }));
      return record;
    }
    await wait(250);
  }
}
/** The same answer as the page receives it: when does the first text come, and is it the text being written? */
async function streamed(a: Asked) {
  const events: { t: number; type: string; seq: number; characters?: number }[] = [];
  let after = -1;
  for (let i = 0; i < 60; i++) {
    const r = await fetch(`${origin}/api/v1/tutor/messages/${a.answer}/events?after=${after}`, { headers: { cookie } });
    let rest = "";
    for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
      rest += Buffer.from(chunk).toString("utf8");
      const lines = rest.split("\n\n");
      rest = lines.pop() ?? "";
      for (const l of lines) { const e = JSON.parse(l.slice(6)); after = e.seq; events.push({ t: Math.round((at() - a.asked) * 100) / 100, type: e.type, seq: e.seq, ...(e.text ? { characters: e.text.length } : {}) }); }
    }
    if (["complete", "failed", "cancelled"].includes(events.at(-1)?.type ?? "")) break;
  }
  return events;
}
/** Handed in with the question under discussion answered wrongly. */
async function reading({ section, item }: { section: string; item: string }) {
  const p = await call("practice", { skill: "reading", selection: [{ id: section }] });
  const items = await q("select i.id, i.answer from items i join blocks b on b.v=i.v and b.id=i.group_id where b.section_id=$1 and i.v=(select v from publication)", [section]);
  await call(`practice/${p.id}/submit`, { kind: "objective", answers: Object.fromEntries(items.map((i, n) => [i.id, { kind: "text", value: i.id !== item && n % 4 ? i.answer : "not sure" }])) });
  return p.id as string;
}

// Assessments --------------------------------------------------------------------------------------------------------------
const FINAL = ["completed", "completed_with_uncertainty", "partially_completed", "failed", "cancelled"];
const jobs: { name: string; id: string; requested: number }[] = [];
async function assess(name: string, session: string) {
  await clear();
  const j = await call("assessments", { session, ordinal: 0 });
  jobs.push({ name, id: j.id, requested: at() });
  console.log(JSON.stringify({ t: at(), assessment: name, requested: true }));
}
async function write(name: string) {
  const w = plan.writing.find((x) => x.name === name) as (typeof plan.writing)[number];
  const p = await call("practice", { skill: "writing", selection: [{ id: w.prompt }] });
  await call(`practice/${p.id}/submit`, { kind: "written", responses: [answers[name]] });
  await assess(name, p.id);
}
const LIMIT = Number(process.env.BENCH_MINUTES ?? 170) * 60;
async function finished(names: string[]) {
  let last = "";
  for (;;) {
    const list = await q("select id, status from assessment_jobs");
    const mine = jobs.filter((j) => names.includes(j.name)).map((j) => `${j.name}:${list.find((x) => x.id === j.id)?.status}`);
    if (mine.join() !== last) { last = mine.join(); console.log(JSON.stringify({ t: at(), jobs: last })); }
    if (mine.every((m) => FINAL.includes(m.split(":")[1]))) return;
    if (at() > LIMIT) throw new Error("The time limit was reached");
    await wait(1000);
  }
}

const notes: Record<string, unknown> = {};
let problem: string | null = null;
try {
  await call("me/ai", { mode: "dual", cloudConsent: true }, "PUT");
  await call("me/ai/audio", { audioConsent: true }, "PUT");
  const [open, kept] = [await reading(plan.public), await reading(plan.local)];
  const exact = async (practice: string, item: string) => (await call("tutor/context", { context: { type: "practice", id: practice, item } })) as { localOnly: boolean; note: { method: string } | null };
  notes.cards = { public: await exact(open, plan.public.item).then((c) => ({ localOnly: c.localOnly, note: c.note?.method })), commercial: await exact(kept, plan.local.item).then((c) => ({ localOnly: c.localOnly, note: c.note?.method })) };

  // 1. Gemini, with consent: a general question, one Reading question handed in, a follow-up on it.
  const general = await ask("general", { message: plan.questions.general });
  const [, stream] = await Promise.all([settled(general), streamed(general)]);
  notes.stream = stream;
  const item = await ask("item", { message: plan.questions.item, context: { type: "practice", id: open, item: plan.public.item } });
  await settled(item);
  await settled(await ask("followup", { message: plan.questions.followup, conversation: item.conversation }));

  // 2. Commercial text: only the model on this server, which is not loaded yet. An assessment arrives meanwhile.
  serve("worker", ["--import", "tsx", "apps/worker/src/main.ts"]);
  const beforeLocal = await sentTo();
  const local = await ask("local", { message: plan.questions.local, context: { type: "practice", id: kept, item: plan.local.item } });
  const early = await settled(local, (s) => s === "generating");
  await write("process");
  if (!early) await settled(local);
  // 3. During the assessment: another question for this server waits, one for Gemini does not.
  const waiting = await ask("localFollowup", { message: plan.questions.localFollowup, conversation: local.conversation });
  const answered = await settled(waiting, (s) => s === "queued");
  if (!answered) notes.secondQuestionWhileOneWaits = await call("tutor/messages", { message: plan.questions.during }).then(() => "accepted", (e: Error) => e.message.slice(0, 120));
  await Promise.all([finished(["process"]), answered ?? settled(waiting)]);
  notes.geminiCallsDuringPrivateConversation = (await sentTo()) - beforeLocal;

  // 4. The charts, then one ordinary double review and one spoken answer.
  await write("bar");
  await settled(await ask("during", { message: plan.questions.during }));
  await write("dual");
  await finished(["bar", "dual"]);
  await write("task2");
  const lobby = await call("speaking/examiner");
  let iv = await call("speaking/interviews", { mode: "guided", topic: lobby.topics[0] });
  const move = async (action: string) => { iv = await call(`speaking/interviews/${iv.id}/move`, { revision: iv.revision, action }); };
  await move("begin");
  const webm = join(out, "speech.webm");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `flite=textfile=${join(input, plan.speech)}:voice=slt,atempo=0.8`, "-ac", "1", "-ar", "48000", "-c:a", "libopus", "-b:a", "32k", "-y", webm]);
  const up = await fetch(`${origin}/api/v1/recordings?session=${iv.practice}&ordinal=${iv.parts[0].ordinal}`, { method: "POST", headers: { origin, cookie, "content-type": "audio/webm" }, body: new Uint8Array(readFileSync(webm)) });
  if (up.status !== 201) throw new Error(`Recording: ${up.status}`);
  await move("finish_part");
  iv = await call(`speaking/interviews/${iv.id}/end`, {}); // the learner stops after Part 1
  notes.interview = { mode: iv.mode, phase: iv.phase, topic: iv.topic };
  await assess("speaking", iv.practice);
  await finished(["task2", "speaking"]);

  // 5. Nothing else running: the model on this server is loaded or not as the last assessment left it. Then one answer stopped while it is written.
  const chart = jobs.find((j) => j.name === "bar");
  notes.reportOfAChart = await call("tutor/context", { context: { type: "assessment", id: chart?.id } }).then((c) => ({ localOnly: c.localOnly }));
  await settled(await ask("idle", { message: plan.questions.idle, conversation: local.conversation }));
  const cut = await ask("stopped", { message: plan.questions.stopped, conversation: local.conversation });
  if (!(await settled(cut, (s) => s === (rehearse ? "preparing" : "generating")))) {
    await wait(rehearse ? 500 : 5000);
    const asked = at();
    await call(`tutor/conversations/${local.conversation}/cancel`, {});
    await settled(cut);
    notes.stopSeconds = Math.round((at() - asked) * 10) / 10;
  }
  notes.geminiCallsForPrivateConversation = (await q("select count(*)::int n from tutor_messages where conversation_id=$1 and provider='gemini'", [local.conversation]))[0].n;
} catch (e) {
  problem = e instanceof Error ? e.message : String(e);
  console.log(JSON.stringify({ t: at(), problem }));
}
clearInterval(sampler);
await wait(1500);
const assessments = await q(`select j.id, j.skill, j.mode, j.status, j.created, (select min(a.started) from assessment_runs a where a.job_id=j.id) started, j.finished, j.result, j.context->'referenceDifferences' "referenceDifferences",
    (select json_agg(json_build_object('role', a.role, 'provider', a.provider, 'status', a.status, 'attempts', a.attempts, 'model', a.model, 'started', a.started, 'finished', a.finished, 'error', a.error, 'usage', a.usage, 'output', a.output) order by a.started nulls last) from assessment_runs a where a.job_id=j.id) runs,
    (select json_agg(json_build_object('stage', e.stage, 'status', e.status, 'at', e.at) order by e.at) from assessment_events e where e.job_id=j.id) events from assessment_jobs j order by j.created`);
const reports = await Promise.all(jobs.map(async (j) => ({ name: j.name, requestedAt: j.requested, view: await call(`assessments/${j.id}`).catch((e: Error) => e.message), ...assessments.find((a) => a.id === j.id) })));
const usage = await q("select job_id, provider, model, purpose, status, reserved_usd::float8, actual_usd::float8, input_tokens, output_tokens, thought_tokens, audio_input_tokens, latency_ms, created, error from ai_usage where purpose<>'carried' order by id");
const attempts = await q("select job_id, provider, purpose, role, attempt, outcome, category, reason, output_tokens, truncated, ms from ai_structured_attempts order by id");
const transcripts = await q("select engine, processing_ms, length(text) characters, text from speech_transcripts");
const metrics = await fetch("http://127.0.0.1:11434/api/metrics").then((r) => r.json(), () => []);
const local = (Array.isArray(metrics) ? metrics : []).filter((m: { timestamp: string }) => Date.parse(m.timestamp) >= zero).map((m: Record<string, unknown>) => ({ t: Math.round((Date.parse(String(m.timestamp)) - zero) / 1000), model: m.model, tokens: m.tokens, duration_ms: m.duration_ms }));
const ledger = await spending();
const spent = usage.reduce((n, u) => n + (u.status === "settled" ? u.actual_usd ?? 0 : u.status === "released" ? 0 : u.reserved_usd ?? 0), 0);
const record = { rehearse, problem, startedAt: new Date(zero).toISOString(), wallSeconds: at(), before, after: productionState(), outside, dailyLimit: daily, waitedForProduction, notes, tutor, reports, usage, attempts, transcripts, local, ledger, spentUsd: spent, samples };
writeFileSync(join(out, rehearse ? "rehearsal.json" : "record.json"), JSON.stringify(record, null, 1), { mode: 0o600 });
console.log(JSON.stringify({ wallSeconds: record.wallSeconds, spentUsd: spent, ledger, problem }));
stop();
await wait(2000);
await pool.end();
process.exit(problem ? 1 : 0);
