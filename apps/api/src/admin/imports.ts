import { type ChildProcess, spawn } from "node:child_process";
import { createWriteStream, existsSync, lstatSync, mkdirSync, realpathSync, renameSync, rmSync, statfsSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import { Router } from "express";
import { z } from "zod";
import { log, rows, sql } from "../../../../packages/database";
import { audit } from "./auth";
import { adminEnv } from "./env";
import { first, handle, none, owner, Problem, checkWrite, textArray, uuidParam } from "./http";

/**
 * Import Centre. The browser only uploads and reviews. Validation, hashing, archive safety
 * (depth, size and member budgets, no symlinks, nothing executed), classification and storage are
 * done by the existing Python intake, `ielts-kb textbooks import`, run here with fixed arguments:
 *   inspect: `--source <staging> --dry-run`  (reads only; produces the review)
 *   store:   `--source <staging>`            (copies verified originals into TEXTBOOK_ROOT/objects,
 *                                             content-addressed and idempotent; never publishes)
 * Jobs persist in admin_imports; one runs at a time; an interrupted job is resumed on restart.
 */
export const imports = Router();

const GB = 1024 ** 3;
const CHUNK_MAX = 64 * 1024 ** 2;
type FileEntry = { name: string; size: number; received: number };

export function stagingDir(id: string) {
  const root = realpathSync(adminEnv.ADMIN_STAGING_ROOT);
  const dir = join(root, id, "files");
  if (!dir.startsWith(root + sep)) throw new Problem(400, "Invalid job");
  return dir;
}
/** Keep a plain file name: no folders, no leading dot, no control characters. */
export function safeName(name: string) {
  const base = name.split(/[\\/]/).pop() ?? "";
  const clean = base.normalize("NFC").replace(/[^\p{L}\p{N} ._()+,&'-]/gu, "_").replace(/^\.+/, "").slice(0, 180);
  if (!clean || clean === "." || clean === "..") throw new Problem(400, "Invalid file name");
  return clean;
}
const EXT = /\.(pdf|md|txt|csv|json|jsonl|mp3|m4a|wav|aac|flac|ogg|zip|rar|7z|tar|gz|tgz|docx|png|jpe?g|srt|xlsx|pptx|mp4)$/i;

function freeBytes(path: string) {
  const s = statfsSync(path);
  return s.bavail * s.bsize;
}

handle(imports, "get", "/imports", none, none, async () =>
  rows(sql`select i.id,i.label,i.book_hint,i.status,i.created,i.updated,i.finished,u.name actor,
      jsonb_array_length(i.files) files, (select coalesce(sum((f->>'size')::bigint),0) from jsonb_array_elements(i.files) f)::bigint bytes,
      i.result->'summary' summary, i.error
    from admin_imports i left join "user" u on u.id=i.actor order by i.created desc limit 200`),
);

handle(imports, "get", "/imports/:id", uuidParam, none, async ({ p }) => {
  const job = await first<Record<string, unknown>>(sql`select i.*,u.name actor_name from admin_imports i left join "user" u on u.id=i.actor where i.id=${p.id}`);
  return { ...job, running: running?.id === p.id };
});

handle(
  imports,
  "post",
  "/imports",
  none,
  z.strictObject({ label: z.string().trim().min(1).max(160), bookHint: z.string().max(80).nullable().optional() }),
  async ({ q, owner: who, audit: log }) => {
    const [job] = await rows<{ id: string }>(sql`insert into admin_imports(label,book_hint,status,actor) values(${q.label},${q.bookHint ?? null},'uploading',${who.id}) returning id`);
    mkdirSync(stagingDir(job.id), { recursive: true, mode: 0o700 });
    await log({ action: "import.create", type: "import", target: job.id, summary: { label: q.label, bookHint: q.bookHint } });
    return job;
  },
);

/**
 * Upload one chunk of one file. The body is streamed straight to disk (never buffered whole);
 * `offset` must equal the bytes already received, so an interrupted upload resumes where it stopped.
 */
imports.put("/imports/:id/files/:name", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    checkWrite(req);
    const who = await owner(req);
    const id = z.uuid().parse(req.params.id);
    const name = safeName(String(req.params.name));
    if (!EXT.test(name)) throw new Problem(415, "This file type is not supported by the importer");
    const offset = z.coerce.number().int().min(0).parse(req.query.offset);
    const total = z.coerce.number().int().positive().max(adminEnv.ADMIN_UPLOAD_MAX_GB * GB).parse(req.headers["x-upload-length"]);
    const length = z.coerce.number().int().min(1).max(CHUNK_MAX).parse(req.headers["content-length"]);
    if (offset + length > total) throw new Problem(400, "Chunk past the end of the file");
    const job = await first<{ status: string; files: FileEntry[] }>(sql`select status,files from admin_imports where id=${id}`);
    if (job.status !== "uploading") throw new Problem(409, "This import no longer accepts files");
    const files = job.files;
    const entry = files.find((f) => f.name === name);
    if (entry && entry.size !== total) throw new Problem(409, "A different file with this name is already in this import");
    const jobBytes = files.reduce((s, f) => s + (f.name === name ? 0 : f.size), 0) + total;
    if (jobBytes > adminEnv.ADMIN_UPLOAD_MAX_GB * GB) throw new Problem(413, `One import is limited to ${adminEnv.ADMIN_UPLOAD_MAX_GB} GB`);
    const dir = stagingDir(id);
    const path = join(dir, name);
    if (existsSync(path) && lstatSync(path).isSymbolicLink()) throw new Problem(400, "Invalid staged file");
    const have = existsSync(path) ? statSync(path).size : 0;
    if (have !== offset) {
      res.status(409).json({ status: 409, error: "Resume from the received size", received: have });
      return;
    }
    if (offset === 0 && freeBytes(dir) - total < adminEnv.ADMIN_UPLOAD_RESERVE_GB * GB)
      throw new Problem(507, "Not enough free space on the data disk for this file");
    let seen = 0;
    const counter = new Transform({
      transform(chunk, _e, cb) {
        seen += chunk.length;
        if (seen > length) return cb(new Problem(400, "Body longer than declared"));
        cb(null, chunk);
      },
    });
    await pipeline(req, counter, createWriteStream(path, { flags: offset ? "r+" : "w", start: offset, mode: 0o600 }));
    const received = statSync(path).size;
    const next = [...files.filter((f) => f.name !== name), { name, size: total, received }].sort((a, b) => a.name.localeCompare(b.name));
    await rows(sql`update admin_imports set files=${JSON.stringify(next)},updated=now() where id=${id}`);
    if (received === total)
      await audit({ actor: who.id, label: who.email, action: "import.upload", type: "import", target: id, outcome: "success", summary: { file: name, bytes: total } });
    res.json({ received, complete: received === total });
  } catch (e) {
    const problem =
      e instanceof Problem
        ? e
        : e instanceof z.ZodError
          ? new Problem(400, `Invalid upload request (${e.issues.map((i) => i.path.join(".") || "value").join(", ")})`)
          : new Problem(500, "Upload failed");
    if (problem.status === 500) log.error({ admin: "upload", error: e instanceof Error ? e.message.slice(0, 200) : "unknown" });
    if (!res.headersSent) res.status(problem.status).json({ status: problem.status, error: problem.message });
  }
});

handle(imports, "delete", "/imports/:id/files/:name", uuidParam.extend({ name: z.string().max(255) }), none, async ({ p, audit: log }) => {
  const job = await first<{ status: string; files: FileEntry[] }>(sql`select status,files from admin_imports where id=${p.id}`);
  if (job.status !== "uploading") throw new Problem(409, "Files can only be removed before checking starts");
  const name = safeName(p.name);
  rmSync(join(stagingDir(p.id), name), { force: true });
  await rows(sql`update admin_imports set files=${JSON.stringify(job.files.filter((f) => f.name !== name))},updated=now() where id=${p.id}`);
  await log({ action: "import.remove_file", type: "import", target: p.id, summary: { file: name } });
  return { ok: true };
});

/** Queue the read-only inspection once every file is complete. */
handle(imports, "post", "/imports/:id/inspect", uuidParam, none, async ({ p, audit: log }) => {
  const job = await first<{ status: string; files: FileEntry[] }>(sql`select status,files from admin_imports where id=${p.id}`);
  if (!["uploading", "reviewing", "failed"].includes(job.status)) throw new Problem(409, "This import cannot be checked now");
  if (!job.files.length) throw new Problem(400, "Upload at least one file first");
  if (job.files.some((f) => f.received !== f.size)) throw new Problem(409, "Some files are still uploading");
  await rows(sql`update admin_imports set status='waiting',error=null,updated=now() where id=${p.id}`);
  await log({ action: "import.inspect", type: "import", target: p.id, summary: { files: job.files.length } });
  kick();
  return { ok: true };
});

/** Owner decisions on uncertain rows. Stored with the job and shown with the stored result. */
handle(
  imports,
  "post",
  "/imports/:id/review",
  uuidParam,
  z.strictObject({
    decisions: z.record(z.string().regex(/^[a-f0-9]{64}$/), z.strictObject({ bookId: z.string().max(80).nullable(), exclude: z.boolean(), note: z.string().max(500).optional() })),
  }),
  async ({ p, q, audit: log }) => {
    const job = await first<{ status: string; review: Record<string, unknown> }>(sql`select status,review from admin_imports where id=${p.id}`);
    if (job.status !== "reviewing") throw new Problem(409, "Review is possible after checking and before storing");
    await rows(sql`update admin_imports set review=${JSON.stringify({ ...job.review, ...q.decisions })},updated=now() where id=${p.id}`);
    await log({ action: "import.review", type: "import", target: p.id, summary: { decisions: Object.keys(q.decisions).length } });
    return { ok: true };
  },
);

/** Store the verified originals in private textbook storage. Excluded files stay in staging only. */
handle(imports, "post", "/imports/:id/store", uuidParam, none, async ({ p, audit: log }) => {
  const job = await first<{ status: string }>(sql`select status from admin_imports where id=${p.id}`);
  if (job.status !== "reviewing") throw new Problem(409, "Check the files and review them first");
  if (!adminEnv.TEXTBOOK_ROOT) throw new Problem(409, "Textbook storage is not configured");
  await rows(sql`update admin_imports set status='storing',updated=now() where id=${p.id}`);
  await log({ action: "import.store", type: "import", target: p.id });
  kick();
  return { ok: true };
});

handle(imports, "post", "/imports/:id/cancel", uuidParam, none, async ({ p, audit: log }) => {
  const job = await first<{ status: string }>(sql`select status from admin_imports where id=${p.id}`);
  if (["completed", "partially_completed", "cancelled"].includes(job.status)) throw new Problem(409, "This import has finished");
  if (running?.id === p.id) running.child.kill("SIGTERM");
  await rows(sql`update admin_imports set status='cancelled',finished=now(),updated=now() where id=${p.id}`);
  await log({ action: "import.cancel", type: "import", target: p.id, summary: { from: job.status } });
  return { ok: true };
});

/** Remove the staged copies of a finished import. Stored originals are never touched here. */
handle(imports, "delete", "/imports/:id/staging", uuidParam, none, async ({ p, audit: log }) => {
  const job = await first<{ status: string }>(sql`select status from admin_imports where id=${p.id}`);
  if (!["completed", "partially_completed", "cancelled", "failed"].includes(job.status)) throw new Problem(409, "Finish or cancel the import first");
  rmSync(join(stagingDir(p.id), ".."), { recursive: true, force: true });
  await rows(sql`update admin_imports set files='[]',updated=now() where id=${p.id}`);
  await log({ action: "import.cleanup", type: "import", target: p.id });
  return { ok: true };
});

/* ---------- Background runner: one job at a time, bounded, resumable ---------- */

type IntakeRow = {
  source: string;
  archive?: string | null;
  originalName?: string;
  status?: string;
  validated?: boolean;
  bytes?: number;
  sha256?: string;
  duplicateOf?: string | null;
  category?: string;
  kind?: string;
  bookId?: string | null;
  confidence?: string;
  review?: string;
  pages?: number;
  duration?: number;
  [k: string]: unknown;
};
let running: { id: string; child: ChildProcess } | null = null;
let scheduled = false;

function intake(id: string, args: string[]) {
  return new Promise<string>((resolve, reject) => {
    // Fixed argument lists only: no shell, no user-supplied command text.
    const cli = ["import", "--root", String(adminEnv.TEXTBOOK_ROOT), "--source", stagingDir(id), "--intake-id", id, ...args];
    const python = adminEnv.ADMIN_INTAKE_PYTHON;
    // With an interpreter, load only the textbook intake (not the whole CLI and its browser tooling).
    const command = python
      ? [python, "-c", "from ielts_kb.acquisition.textbooks import app; app()", ...cli]
      : ["uv", "run", "--offline", "ielts-kb", "textbooks", ...cli];
    const child = spawn("nice", ["-n", "10", ...command], {
      cwd: process.cwd(),
      env: {
        PATH: process.env.PATH ?? "/usr/bin:/bin",
        HOME: process.env.HOME ?? "",
        LANG: "C.UTF-8",
        UV_NO_PROGRESS: "1",
        ...(python ? { PYTHONPATH: join(process.cwd(), "src") } : {}),
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    running = { id, child };
    let out = "";
    let err = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), 3 * 3600_000);
    child.stdout.on("data", (d) => {
      if (out.length < 64 * 1024 ** 2) out += d;
    });
    child.stderr.on("data", (d) => {
      err = (err + d).slice(-4000);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      running = null;
      if (code === 0) resolve(out);
      else reject(new Error(signal ? `Stopped (${signal})` : (err.trim().split("\n").pop() ?? `Exit ${code}`).slice(0, 300)));
    });
    child.on("error", (e) => reject(e));
  });
}

/** Summarise the intake rows and compare them with what the library already holds. */
export async function summarise(rowsIn: IntakeRow[]) {
  const shas = [...new Set(rowsIn.map((r) => r.sha256).filter((s): s is string => !!s))];
  const known = shas.length
    ? await rows<{ asset: string; book: string | null; published: boolean }>(sql`select asset,book,published from wb_resources where asset = any(${textArray(shas)})`)
    : [];
  const library = Object.fromEntries(known.map((k) => [k.asset, { book: k.book, published: k.published }]));
  const items = rowsIn.map((r) => ({
    source: r.source.split("/files/").pop() ?? r.originalName,
    archive: r.archive ?? null,
    name: r.originalName ?? r.source,
    sha256: r.sha256 ?? null,
    bytes: r.bytes ?? null,
    category: r.category ?? null,
    kind: r.kind ?? null,
    bookId: r.bookId ?? null,
    confidence: r.confidence ?? null,
    validated: !!r.validated,
    status: r.status ?? null,
    duplicateOf: r.duplicateOf?.split("/files/").pop() ?? null,
    review: r.review ?? null,
    pages: typeof r.pageCount === "number" ? r.pageCount : null,
    duration: typeof r.duration === "number" ? r.duration : null,
    inLibrary: r.sha256 ? (library[r.sha256] ?? null) : null,
  }));
  return {
    items,
    summary: {
      files: items.length,
      distinct: shas.length,
      duplicates: items.filter((i) => i.duplicateOf).length,
      validated: items.filter((i) => i.validated).length,
      unresolved: items.filter((i) => !i.bookId || i.confidence === "unresolved" || i.confidence === "provisional").length,
      rejected: items.filter((i) => i.review).length,
      inLibrary: items.filter((i) => i.inLibrary).length,
      pdfPages: items.reduce((s, i) => s + (i.pages ?? 0), 0),
      audioSeconds: Math.round(items.reduce((s, i) => s + (i.duration ?? 0), 0)),
    },
  };
}

async function step() {
  if (running) return;
  const [job] = await rows<{ id: string; status: string; result: { items?: unknown[] } | null }>(
    sql`select id,status,result from admin_imports where status in ('waiting','validating','storing') order by updated limit 1`,
  );
  if (!job) return;
  const storing = job.status === "storing";
  if (!storing) await rows(sql`update admin_imports set status='validating',updated=now() where id=${job.id}`);
  try {
    if (storing) await setAsideExcluded(job.id);
    const out = await intake(job.id, storing ? [] : ["--dry-run"]);
    const [state] = await rows<{ status: string }>(sql`select status from admin_imports where id=${job.id}`);
    if (state?.status === "cancelled") return;
    if (!storing) {
      const parsed = JSON.parse(out) as IntakeRow[];
      const result = await summarise(Array.isArray(parsed) ? parsed : []);
      await rows(sql`update admin_imports set status='reviewing',result=${JSON.stringify(result)},updated=now() where id=${job.id}`);
      await audit({ actor: null, label: "import runner", action: "import.inspected", type: "import", target: job.id, outcome: "success", summary: result.summary });
    } else {
      // Bind publication to the validated bytes that were stored, not the preliminary inspection.
      const verified = await summarise(z.array(z.looseObject({source:z.string()})).parse(JSON.parse(out)));
      const stored = { records: verified.summary.files, validated: verified.summary.validated };
      const partial = stored.validated < stored.records;
      await rows(sql`update admin_imports set status=${partial ? "partially_completed" : "completed"},
        result=${JSON.stringify({...verified,stored})},finished=now(),updated=now() where id=${job.id}`);
      await audit({ actor: null, label: "import runner", action: "import.stored", type: "import", target: job.id, outcome: "success", summary: stored });
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Import failed";
    const [state] = await rows<{ status: string }>(sql`select status from admin_imports where id=${job.id}`);
    if (state?.status !== "cancelled")
      await rows(sql`update admin_imports set status=${storing ? "reviewing" : "failed"},error=${message.slice(0, 500)},updated=now() where id=${job.id}`);
    log.warn({ admin: "import", job: job.id, error: message.slice(0, 200) });
  }
}

/**
 * Files the owner excluded in review are moved out of the intake folder before storing, so the
 * intake never sees them. Exclusion works per uploaded file; members of an archive go together.
 */
async function setAsideExcluded(id: string) {
  const [job] = await rows<{ review: Record<string, { exclude?: boolean }>; result: { items?: { source: string; sha256: string | null; archive: string | null }[] } | null }>(
    sql`select review,result from admin_imports where id=${id}`,
  );
  const excluded = new Set(Object.entries(job?.review ?? {}).filter(([, d]) => d.exclude).map(([sha]) => sha));
  if (!excluded.size) return;
  const dir = stagingDir(id);
  const aside = join(dir, "..", "excluded");
  mkdirSync(aside, { recursive: true, mode: 0o700 });
  for (const item of job?.result?.items ?? []) {
    if (item.archive || !item.sha256 || !excluded.has(item.sha256) || item.source.includes("!")) continue;
    const name = safeName(item.source);
    if (existsSync(join(dir, name))) renameSync(join(dir, name), join(aside, name));
  }
}

export function kick() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(async () => {
    scheduled = false;
    try {
      await step();
    } finally {
      const [more] = await rows(sql`select 1 from admin_imports where status in ('waiting','validating','storing') limit 1`);
      if (more && !running) kick();
    }
  }, 200);
}

/** On start: anything left mid-step by a restart runs again (both steps are idempotent). */
export async function resumeImports() {
  await rows(sql`update admin_imports set status='waiting',updated=now() where status='validating'`);
  kick();
}
