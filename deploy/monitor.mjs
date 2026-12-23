#!/usr/bin/env node
/**
 * One look at whether Atlas works, for a timer (deploy/systemd/atlas-monitor.timer). Read-only: it asks pages, systemd and the
 * database for states and counts, never for names or texts, starts no model and changes nothing.
 *
 *   node --env-file=… deploy/monitor.mjs          look, compare with the last time, write what changed to the journal
 *   node --env-file=… deploy/monitor.mjs --print  look and print everything; nothing is stored
 *
 * Run in the directory of the live release. A fault is reported when it begins and when it ends, not every time.
 * State: $ATLAS_STATE_DIR (default ~/.local/state/atlas) monitor.json and monitor-<month>.jsonl, one line per look.
 * Exit code 0 also with faults: they are the result, not a failure of this program.
 */
import { execFile } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, statfsSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const GB = 1024 ** 3;
const ESSENTIAL = ["atlas-api", "atlas-web", "atlas-admin-api", "atlas-admin-web", "atlas-assessment-worker"];
const HELPERS = ["atlas-stt", "atlas-embeddings"];

/** What is wrong, from one look and the one before. Pure, so that every rule can be tested. */
export function judge(now, before) {
  const faults = [];
  const add = (key, level, text) => faults.push({ key, level, text });
  // One missed answer on the public path is ordinary (see docs/operations.md); two looks in a row are not.
  const twice = (at) => at(now) === false && before && at(before) === false;
  for (const [u, s] of Object.entries(now.units)) {
    if (s.state !== "active") add(`unit:${u}`, ESSENTIAL.includes(u) ? "alarm" : "warning", `${u} is ${s.state}`);
    const old = before?.units?.[u];
    // systemd counts only its own restarts, and starts again at 0 when a person starts the service.
    if (old && old.since !== s.since && s.restarts > 0) add(`restart:${u}`, "warning", `${u} stopped by itself and was restarted`);
  }
  const localDown = Object.entries(now.local).filter(([k]) => twice((x) => x.local?.[k])).map(([k]) => k);
  if (localDown.length) add("local", "alarm", `no answer on this computer from: ${localDown.join(", ")}`);
  if (twice((x) => x.public?.front)) {
    if (localDown.includes("web")) add("public", "alarm", "the public address is down because the site itself is");
    else if (now.public.funnel === false) add("public", "alarm", "the site works here, but neither public address answers: Tailscale Funnel or the internet connection");
    else add("public", "alarm", "the site and Funnel answer, the Vercel address does not: Vercel or the way there");
  }
  const d = now.database;
  if (!d) { if (before && !before.database) add("database", "alarm", "the database does not answer"); }
  else {
    if (d.failed24h > 0) add("failed", "warning", `${d.failed24h} assessments failed in 24 hours`);
    if (d.stuckRuns > 0) add("stuck-runs", "alarm", `${d.stuckRuns} assessment steps are held by a worker that no longer answers`);
    if (d.oldestOpenMinutes > 120) add("queue-age", "warning", `an assessment has been open for ${Math.round(d.oldestOpenMinutes / 60)} hours`);
    if (d.open > 6) add("queue", "warning", `${d.open} assessments are waiting`);
    if (d.stuckAnswers > 0) add("stuck-answers", "warning", `${d.stuckAnswers} tutor answers have been unfinished for more than 45 minutes`);
    const { day, month } = now.budget;
    if (d.usdDay >= day * 0.8) add("cost-day", d.usdDay >= day ? "alarm" : "warning", `Gemini today: USD ${d.usdDay.toFixed(2)} of ${day}`);
    if (d.usdMonth >= month * 0.8) add("cost-month", d.usdMonth >= month ? "alarm" : "warning", `Gemini this month: USD ${d.usdMonth.toFixed(2)} of ${month}`);
    // Money held for a call whose end nobody recorded blocks part of the budget.
    if (d.heldCalls > 0) add("cost-held", "warning", `${d.heldCalls} paid calls have been open for more than an hour`);
  }
  for (const [name, s] of Object.entries(now.disks)) {
    if (s.freeGb < 5 || s.free < 0.05) add(`disk:${name}`, "alarm", `${name}: ${s.freeGb} GB free`);
    else if (s.freeGb < 15 || s.free < 0.15) add(`disk:${name}`, "warning", `${name}: ${s.freeGb} GB free`);
  }
  // Swap in use is ordinary here; memory that cannot be had is not.
  if (now.memory.availableGb < 1.5) add("memory", "alarm", `only ${now.memory.availableGb} GB of memory available`);
  else if (now.memory.availableGb < 3) add("memory", "warning", `${now.memory.availableGb} GB of memory available`);
  if (now.memory.oomKills > (before?.memory?.oomKills ?? now.memory.oomKills)) add("oom", "alarm", "the system ended a program for lack of memory");
  const b = now.backup;
  if (b.setHours === null || b.setHours > 30) add("backup", "alarm", b.setHours === null ? "there is no backup set" : `the last backup is ${Math.round(b.setHours)} hours old`);
  if (b.copyHours === null) add("copy", "warning", "no copy outside this computer has ever been made");
  else if (b.copyHours > 54) add("copy", "alarm", `the last copy outside this computer is ${Math.round(b.copyHours / 24)} days old`);
  if (now.lockouts > 0) add("lockouts", "warning", `an account was locked after wrong passwords ${now.lockouts} times in an hour`);
  return faults;
}

/** Only what began or ended since the last look. */
export function changes(faults, earlier) {
  const was = new Map((earlier ?? []).map((f) => [f.key, f])), is = new Set(faults.map((f) => f.key));
  return [
    ...faults.filter((f) => was.get(f.key)?.level !== f.level).map((f) => ({ ...f, began: true })),
    ...[...was.values()].filter((f) => !is.has(f.key)).map((f) => ({ ...f, began: false })),
  ];
}

async function answers(url, ms) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms), redirect: "manual" });
    await r.arrayBuffer();
    return r.status < 400;
  } catch {
    return false;
  }
}
async function units() {
  const { stdout } = await run("systemctl", ["--user", "show", "-p", "Id,ActiveState,NRestarts,ActiveEnterTimestampMonotonic", ...[...ESSENTIAL, ...HELPERS].map((u) => `${u}.service`)], { timeout: 5000 });
  return Object.fromEntries(stdout.trim().split("\n\n").map((block) => {
    const v = Object.fromEntries(block.split("\n").map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
    return [v.Id.replace(".service", ""), { state: v.ActiveState, restarts: Number(v.NRestarts), since: v.ActiveEnterTimestampMonotonic }];
  }));
}
async function database(url) {
  const { Client } = createRequire(join(process.cwd(), "packages/database/package.json"))("pg");
  const c = new Client({ connectionString: url, connectionTimeoutMillis: 5000, statement_timeout: 10_000, options: "-c default_transaction_read_only=on" });
  try {
    await c.connect();
    return (await c.query(`with b as (select date_trunc('day', now(), 'UTC') d, date_trunc('month', now(), 'UTC') m)
      select (select count(*)::int from assessment_jobs where status = 'failed' and finished > now() - interval '24 hours') "failed24h",
        (select count(*)::int from assessment_jobs where finished is null) open,
        (select coalesce(extract(epoch from now() - min(created)) / 60, 0)::float8 from assessment_jobs where finished is null) "oldestOpenMinutes",
        (select count(*)::int from assessment_runs where status = 'running' and lease_expires < now() - interval '10 minutes') "stuckRuns",
        (select count(*)::int from tutor_messages where status = 'pending' and created < now() - interval '45 minutes') "stuckAnswers",
        (select count(*)::int from ai_usage where status = 'reserved' and created < now() - interval '1 hour') "heldCalls",
        (select coalesce(sum(coalesce(actual_usd, reserved_usd)), 0)::float8 from ai_usage, b where status <> 'released' and created >= b.d) "usdDay",
        ((select coalesce(sum(coalesce(actual_usd, reserved_usd)), 0) from ai_usage, b where status <> 'released' and created >= b.m)
          + (select coalesce(sum(usd), 0) from ai_operational_costs, b where occurred >= b.m))::float8 "usdMonth"`)).rows[0];
  } catch {
    return null;
  } finally {
    await c.end().catch(() => {});
  }
}
const hours = (ms) => Math.round((Date.now() - ms) / 36_000) / 100;
function backup(dir, state) {
  const sets = existsSync(dir) ? readdirSync(dir).filter((f) => /^manifest-.*\.sha256$/.test(f)) : [];
  const copy = join(state, "last-copy");
  return {
    setHours: sets.length ? hours(Math.max(...sets.map((f) => statSync(join(dir, f)).mtimeMs))) : null,
    copyHours: existsSync(copy) ? hours(statSync(copy).mtimeMs) : null,
  };
}
function memory() {
  const kb = (name) => Number(new RegExp(`^${name}:\\s+(\\d+)`, "m").exec(readFileSync("/proc/meminfo", "utf8"))?.[1] ?? 0);
  const gb = (n) => Math.round((n / 1024 / 1024) * 10) / 10;
  return { availableGb: gb(kb("MemAvailable")), swapUsedGb: gb(kb("SwapTotal") - kb("SwapFree")), oomKills: Number(/^oom_kill (\d+)/m.exec(readFileSync("/proc/vmstat", "utf8"))?.[1] ?? 0) };
}
function disk(path) {
  const s = statfsSync(path);
  return { free: Math.round((s.bavail / s.blocks) * 1000) / 1000, freeGb: Math.round((s.bavail * s.bsize) / GB) };
}
async function lockouts() {
  try {
    const { stdout } = await run("journalctl", ["--user", "-u", "atlas-api", "-u", "atlas-admin-api", "--since", "-1h", "-o", "cat", "--no-pager"], { timeout: 8000, maxBuffer: 64 * 1024 * 1024 });
    return stdout.split("\n").filter((l) => /"event":"(admin-)?account-locked"/.test(l)).length;
  } catch {
    return 0;
  }
}
/** Recorded, never judged: Frigate belongs to someone else and its time has been wrong for days. */
async function frigate() {
  try {
    const s = await (await fetch("http://127.0.0.1:5000/api/stats", { signal: AbortSignal.timeout(3000) })).json();
    return { inferenceMs: Object.values(s.detectors ?? {})[0]?.inference_speed ?? null };
  } catch {
    return null;
  }
}

async function look(state) {
  const e = process.env, origin = (u, or) => new URL(u ?? or).origin;
  const local = { web: "http://127.0.0.1:3000/login", api: "http://127.0.0.1:3100/api/v1/health", portal: "http://127.0.0.1:3200/login", "portal-api": "http://127.0.0.1:3201/api/admin/health",
    speech: `${origin(e.STT_BASE_URL, "http://127.0.0.1:11437")}/health`, search: `${origin(e.EMBEDDINGS_BASE_URL, "http://127.0.0.1:11436")}/health`, models: `${origin(e.LOCAL_AI_BASE_URL, "http://127.0.0.1:11434")}/running` };
  const [u, db, front, funnel, locks, frig, ...here] = await Promise.all([units(), database(e.DATABASE_URL),
    e.ATLAS_PUBLIC_URL ? answers(new URL("/api/v1/health", e.ATLAS_PUBLIC_URL), 15_000) : null, e.AUTH_BASE_URL?.startsWith("https:") ? answers(new URL("/api/v1/health", e.AUTH_BASE_URL), 15_000) : null,
    lockouts(), frigate(), ...Object.values(local).map((x) => answers(x, 8000))]);
  return { at: new Date().toISOString(), units: u, local: Object.fromEntries(Object.keys(local).map((k, i) => [k, here[i]])), public: { front, funnel }, database: db,
    budget: { day: Number(e.AI_DAILY_BUDGET_USD ?? 2), month: Number(e.AI_MONTHLY_BUDGET_USD ?? 20) }, disks: { system: disk("/"), data: disk(existsSync("/mnt/data") ? "/mnt/data" : "/") },
    memory: memory(), backup: backup(e.ATLAS_BACKUP_DIR ?? join(homedir(), "Backups/ielts-atlas"), state), lockouts: locks, frigate: frig };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const state = process.env.ATLAS_STATE_DIR ?? join(homedir(), ".local/state/atlas"), file = join(state, "monitor.json");
  const before = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  const now = await look(state), faults = judge(now, before?.now);
  if (process.argv[2] === "--print") console.log(JSON.stringify({ ...now, faults }, null, 1));
  else {
    // systemd reads "<3>" as an error and "<4>" as a warning: journalctl --user -u atlas-monitor -p warning
    for (const c of changes(faults, before?.faults)) console.log(c.began ? `${c.level === "alarm" ? "<3>ALARM" : "<4>WARNING"} ${c.text}` : `<5>OVER ${c.text}`);
    mkdirSync(state, { recursive: true, mode: 0o700 });
    writeFileSync(`${file}.new`, JSON.stringify({ now, faults }), { mode: 0o600 });
    renameSync(`${file}.new`, file);
    appendFileSync(join(state, `monitor-${now.at.slice(0, 7)}.jsonl`), `${JSON.stringify({ ...now, faults: faults.map((f) => f.key) })}\n`, { mode: 0o600 });
  }
}
