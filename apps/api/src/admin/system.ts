import { execFile } from "node:child_process";
import { readdirSync, readFileSync, statSync, statfsSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { Router } from "express";
import { z } from "zod";
import { aiConfig } from "../../../../packages/ai";
import { rows, sql } from "../../../../packages/database";
import { adminEnv } from "./env";
import { handle, none } from "./http";

/**
 * Read-only operational status. Every probe is bounded (short timeouts, fixed commands with fixed
 * arguments, results cached) and none loads a model. Nothing here can start, stop or change a service.
 */
export const system = Router();
const run = promisify(execFile);

/** Cache results so repeated page loads do not repeat probes. */
const cache = new Map<string, { at: number; value: unknown }>();
async function cached<T>(key: string, ms: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.value as T;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  return value;
}

async function http(url: string) {
  const started = performance.now();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(2000), redirect: "manual" });
    return { ok: r.status < 500, status: r.status, ms: Math.round(performance.now() - started) };
  } catch {
    return { ok: false, status: 0, ms: Math.round(performance.now() - started) };
  }
}

const UNITS = ["atlas-web", "atlas-api", "atlas-assessment-worker", "atlas-stt", "atlas-embeddings", "atlas-admin-web", "atlas-admin-api"] as const;
async function units() {
  try {
    const { stdout } = await run("systemctl", ["--user", "is-active", ...UNITS], { timeout: 3000 });
    return Object.fromEntries(stdout.trim().split("\n").map((s, i) => [UNITS[i], s]));
  } catch (e) {
    // is-active exits non-zero when any unit is inactive; its stdout still lists every state.
    const out = (e as { stdout?: string }).stdout ?? "";
    const lines = out.trim().split("\n");
    return Object.fromEntries(UNITS.map((u, i) => [u, lines[i] || "unknown"]));
  }
}

function memory() {
  const info = Object.fromEntries(
    readFileSync("/proc/meminfo", "utf8").split("\n").filter(Boolean).map((l) => {
      const [k, v] = l.split(":");
      return [k, Number.parseInt(v, 10) * 1024];
    }),
  );
  return { total: info.MemTotal, available: info.MemAvailable, swapTotal: info.SwapTotal, swapFree: info.SwapFree };
}
async function cpu() {
  const sample = () => readFileSync("/proc/stat", "utf8").split("\n")[0].split(/\s+/).slice(1).map(Number);
  const a = sample();
  await new Promise((r) => setTimeout(r, 250));
  const b = sample();
  const idle = b[3] + b[4] - (a[3] + a[4]);
  const total = b.reduce((s, x) => s + x, 0) - a.reduce((s, x) => s + x, 0);
  return { busy: total ? Math.round((1 - idle / total) * 100) : null, load: readFileSync("/proc/loadavg", "utf8").split(" ").slice(0, 3).map(Number) };
}
async function gpu() {
  try {
    const { stdout } = await run("nvidia-smi", ["--query-gpu=name,utilization.gpu,memory.used,memory.total", "--format=csv,noheader,nounits"], { timeout: 3000 });
    const [name, util, used, total] = stdout.trim().split("\n")[0].split(",").map((s) => s.trim());
    return { name, utilization: Number(util), memoryUsedMiB: Number(used), memoryTotalMiB: Number(total) };
  } catch {
    return null;
  }
}
function disk(path: string) {
  try {
    const s = statfsSync(path);
    return { path, total: s.blocks * s.bsize, free: s.bavail * s.bsize };
  } catch {
    return { path, total: null, free: null };
  }
}
async function du(path: string | undefined) {
  if (!path) return null;
  try {
    const { stdout } = await run("du", ["-sb", "--", path], { timeout: 20000 });
    return Number(stdout.split("\t")[0]);
  } catch {
    return null;
  }
}

handle(system, "get", "/system/health", none, z.object({ fresh: z.enum(["1"]).optional() }), async ({ q }) => {
  if (q.fresh) cache.delete("health");
  return cached("health", 30_000, async () => {
    const c = aiConfig();
    const started = performance.now();
    const [db] = await rows<{ size: number; connections: number }>(sql`select pg_database_size(current_database())::bigint size,
      (select count(*)::int from pg_stat_activity where datname=current_database()) connections`);
    const dbMs = Math.round(performance.now() - started);
    const [queue] = await rows(sql`select
      count(*) filter (where status in ('queued','preparing','evaluating','reconciling','finalizing','retry_scheduled'))::int open,
      (select count(*)::int from assessment_runs where status in ('pending','retry_scheduled')) runs_waiting,
      (select count(*)::int from assessment_runs where status='running') runs_running,
      (select count(*)::int from admin_imports where status in ('waiting','validating','storing')) imports
      from assessment_jobs`);
    const [webCheck, apiCheck, local, stt, emb, services, cpuNow, gpuNow] = await Promise.all([
      http(`${adminEnv.LEARNER_WEB_URL}/login`),
      http(`${adminEnv.LEARNER_API_URL}/api/v1/health`),
      http(`${new URL(c.LOCAL_AI_BASE_URL).origin}/running`),
      http(`${new URL(c.STT_BASE_URL).origin}/health`),
      http(`${new URL(c.EMBEDDINGS_BASE_URL).origin}/health`),
      units(),
      cpu(),
      gpu(),
    ]);
    return {
      checked: new Date().toISOString(),
      services: [
        { id: "learner-web", label: "Learner web", ok: webCheck.ok, detail: `HTTP ${webCheck.status || "no answer"}`, ms: webCheck.ms, unit: services["atlas-web"] },
        { id: "learner-api", label: "Learner API", ok: apiCheck.ok && apiCheck.status === 200, detail: `HTTP ${apiCheck.status || "no answer"}`, ms: apiCheck.ms, unit: services["atlas-api"] },
        { id: "admin-api", label: "Admin API", ok: true, detail: "Answering this request", ms: 0, unit: services["atlas-admin-api"] },
        { id: "postgres", label: "PostgreSQL", ok: true, detail: `${db.connections} connections`, ms: dbMs, unit: null },
        { id: "worker", label: "Assessment worker", ok: services["atlas-assessment-worker"] === "active", detail: services["atlas-assessment-worker"], ms: null, unit: services["atlas-assessment-worker"] },
        { id: "llama-swap", label: "Local model server (llama-swap)", ok: local.ok, detail: local.ok ? "Reachable; models load on demand" : "Not answering", ms: local.ms, unit: null },
        { id: "whisper", label: "Whisper speech recognition", ok: stt.ok, detail: `HTTP ${stt.status || "no answer"}`, ms: stt.ms, unit: services["atlas-stt"] },
        { id: "embeddings", label: "Embeddings", ok: emb.ok, detail: `HTTP ${emb.status || "no answer"}`, ms: emb.ms, unit: services["atlas-embeddings"] },
      ],
      host: { cpu: cpuNow, memory: memory(), gpu: gpuNow, disks: [disk("/"), disk("/mnt/data")] },
      database: { bytes: Number(db.size) },
      queue,
    };
  });
});

handle(system, "get", "/system/storage", none, none, async () =>
  cached("storage", 10 * 60_000, async () => ({
    checked: new Date().toISOString(),
    textbooks: { path: "TEXTBOOK_ROOT", bytes: await du(adminEnv.TEXTBOOK_ROOT) },
    staging: { path: "ADMIN_STAGING_ROOT", bytes: await du(adminEnv.ADMIN_STAGING_ROOT) },
    recordings: { path: "AI_STORAGE_PATH", bytes: await du(join(aiConfig().AI_STORAGE_PATH, "recordings")) },
    attachments: { path: "ASSET_ROOT", bytes: await du(process.env.ASSET_ROOT) },
  })),
);

function listing(dir: string | undefined, pattern: RegExp) {
  if (!dir) return { configured: false, files: [] as { name: string; bytes: number; modified: string }[] };
  try {
    const files = readdirSync(dir)
      .filter((n) => pattern.test(n))
      .map((name) => {
        const s = statSync(join(dir, name));
        return { name, bytes: s.size, modified: s.mtime.toISOString() };
      })
      .sort((a, b) => b.modified.localeCompare(a.modified));
    return { configured: true, files };
  } catch {
    return { configured: true, files: [], unreadable: true };
  }
}

/** Backup visibility: names, sizes and ages only. No download and no restore from the browser. */
handle(system, "get", "/system/backups", none, none, async () => {
  const main = listing(adminEnv.ATLAS_BACKUP_DIR, /^(atlas-.*\.dump|config-.*\.tar\.gz|data-.*\.tar\.gz)$/);
  const aiFiles = listing(adminEnv.ATLAS_AI_BACKUP_DIR, /^ai-.*\.tar\.gz$/);
  const latest = (prefix: string) => main.files.find((f) => f.name.startsWith(prefix)) ?? null;
  let timer: Record<string, string> = {};
  try {
    const { stdout } = await run("systemctl", ["--user", "show", "atlas-backup.service", "-p", "Result", "-p", "ExecMainExitTimestamp", "-p", "ExecMainStatus"], { timeout: 3000 });
    timer = Object.fromEntries(stdout.trim().split("\n").map((l) => l.split("=", 2) as [string, string]));
  } catch {
    timer = {};
  }
  return {
    location: adminEnv.ATLAS_BACKUP_DIR ? "Private backup folder on this server (ATLAS_BACKUP_DIR)" : null,
    lastRun: { result: timer.Result ?? null, finished: timer.ExecMainExitTimestamp || null, exitStatus: timer.ExecMainStatus ?? null },
    database: latest("atlas-"),
    configuration: latest("config-"),
    educational: latest("data-"),
    recordings: aiFiles.files[0] ?? null,
    counts: { main: main.files.length, recordings: aiFiles.files.length },
    // deploy/restore-check.sh prints its result but does not record it anywhere this API can read.
    restoreVerification: null,
  };
});
