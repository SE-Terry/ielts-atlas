import { randomUUID, createHash } from "node:crypto";
import { mkdir, rm, writeFile, readFile, realpath } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { fromNodeHeaders } from "better-auth/node";
import express, { type Express, type Request, type Response } from "express";
import { aiAccess } from "../../../packages/ai";
import { config as apiConfig } from "./assessments";
import { detectAudio, probe, remuxWebm } from "../../../packages/ai/speech";
import { auth, env, log, rows, sql } from "../../../packages/database";

/**
 * Speaking recordings: upload (raw audio body, one recording per request), authenticated
 * streaming with byte ranges, and deletion. Files are stored outside any web root under
 * AI_STORAGE_PATH/recordings/<owner>/ with mode 600. The browser's Content-Type is not
 * trusted: the type comes from the file signature and ffprobe must decode it.
 */
// One configuration object for the whole API (feature switches and the beta list live here).
const config = apiConfig;

async function owner(req: Request, res: Response): Promise<string | null> {
  if (req.method !== "GET" && req.headers.origin && !env.ALLOWED_ORIGINS.includes(req.headers.origin)) {
    res.status(403).json({ status: 403, error: "Origin not allowed" });
    return null;
  }
  const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session) {
    res.status(401).json({ status: 401, error: "Authentication required" });
    return null;
  }
  return session.user.id;
}

const problem = (res: Response, status: number, error: string) => res.status(status).json({ status, error });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function storagePath(relative: string) {
  const root = await realpath(config.AI_STORAGE_PATH);
  const file = resolve(root, relative);
  if (!file.startsWith(root + sep)) throw new Error("Path outside storage");
  return file;
}

export function registerRecordingRoutes(server: Express) {
  server.post(
    "/api/v1/recordings",
    express.raw({ type: () => true, limit: config.AI_MAX_RECORDING_BYTES }),
    async (req: Request, res: Response) => {
      res.set("Cache-Control", "private, no-store");
      try {
        if (!config.AI_ENABLED || !config.AI_SPEAKING_ENABLED || !config.SPEAKING_AUDIO_ENABLED)
          return problem(res, 503, "Speaking recordings are not enabled on this server yet");
        const who = await owner(req, res);
        if (!who) return;
        if (!aiAccess(config, who).speaking) return problem(res, 403, "Speaking recordings are not available for your account yet");
        const session = String(req.query.session ?? "");
        const ordinal = Number(req.query.ordinal ?? 0);
        if (!uuid.test(session) || !Number.isInteger(ordinal) || ordinal < 0 || ordinal > 19) return problem(res, 400, "Invalid parameters");
        const [practice] = await rows<{ skill: string; status: string }>(sql`select skill, status from practices where id = ${session} and owner = ${who}`);
        if (!practice) return problem(res, 404, "Not found");
        if (practice.skill !== "speaking") return problem(res, 400, "Recordings belong to Speaking practice");
        if (practice.status !== "in_progress") return problem(res, 409, "This practice is already finished");
        const body = req.body as Buffer;
        if (!Buffer.isBuffer(body) || body.length === 0) return problem(res, 400, "No audio received");
        const kind = detectAudio(body);
        if (!kind) return problem(res, 415, "This is not a supported audio file");
        const [{ total }] = await rows<{ total: number }>(sql`select count(*)::int total from speech_recordings where owner = ${who} and created > now() - interval '1 day'`);
        if (total >= 100) return problem(res, 429, "Too many recordings today");

        const id = randomUUID();
        const relative = join("recordings", who, `${id}.${kind.ext}`);
        const file = await storagePath(relative);
        await mkdir(resolve(file, ".."), { recursive: true, mode: 0o700 });
        await writeFile(file, body, { mode: 0o600 });
        let duration: number;
        try {
          duration = (await probe(file)).duration;
        } catch {
          await rm(file, { force: true });
          return problem(res, 415, "The recording could not be decoded");
        }
        if (duration < config.AI_MIN_RECORDING_SECONDS || duration > config.AI_MAX_RECORDING_SECONDS + 1) {
          await rm(file, { force: true });
          return problem(res, 422, `Recordings must be between ${config.AI_MIN_RECORDING_SECONDS} seconds and ${Math.round(config.AI_MAX_RECORDING_SECONDS / 60)} minutes`);
        }
        // Give browser WebM a duration and seek index (container only; the audio is unchanged).
        // The hash stays that of the upload, so identical re-uploads are still recognised.
        let bytes = body.length;
        if (kind.ext === "webm") {
          try {
            bytes = await remuxWebm(file);
          } catch {
            // Keep the original: it plays, only without a known length.
          }
        }
        const sha256 = createHash("sha256").update(body).digest("hex");
        const [row] = await rows<{ id: string }>(sql`
          insert into speech_recordings(id, owner, session_id, ordinal, path, mime, bytes, duration_s, sha256, expires)
          values(${id}, ${who}, ${session}, ${ordinal}, ${relative}, ${kind.mime}, ${bytes}, ${duration}, ${sha256},
                 now() + make_interval(days => ${config.AI_RECORDING_RETENTION_DAYS}))
          on conflict(session_id, ordinal, sha256) do nothing returning id`);
        if (!row) await rm(file, { force: true }); // identical upload already stored
        const [stored] = await rows(sql`select id, ordinal, mime, bytes, duration_s::float8 duration, created::text from speech_recordings
                                         where session_id = ${session} and ordinal = ${ordinal} and sha256 = ${sha256}`);
        res.status(201).json(stored);
      } catch (e) {
        log.error({ route: "POST_recordings", reason: e instanceof Error ? e.name : "unknown" });
        if (!res.headersSent) problem(res, 500, "Internal error");
      }
    },
    // Body too large or unreadable.
    ((err, _req, res, _next) => problem(res, err.status === 413 ? 413 : 400, err.status === 413 ? "The recording is too large" : "Invalid upload")) as express.ErrorRequestHandler,
  );

  server.get("/api/v1/recordings/:id", async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const who = await owner(req, res);
    if (!who) return;
    if (!uuid.test(req.params.id)) return problem(res, 404, "Not found");
    const [rec] = await rows<{ path: string; mime: string }>(sql`select path, mime from speech_recordings where id = ${req.params.id} and owner = ${who}`);
    if (!rec) return problem(res, 404, "Not found");
    let data: Buffer;
    try {
      data = await readFile(await storagePath(rec.path));
    } catch {
      return problem(res, 404, "Not found");
    }
    res.type(rec.mime).set({ "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff" });
    const ranges = req.headers.range ? req.range(data.length) : null;
    if (!ranges) return res.send(data);
    if (typeof ranges === "number" || ranges.type !== "bytes" || ranges.length !== 1)
      return res.status(416).set("Content-Range", `bytes */${data.length}`).end();
    const { start, end } = ranges[0];
    return res.status(206).set("Content-Range", `bytes ${start}-${end}/${data.length}`).send(data.subarray(start, end + 1));
  });

  server.delete("/api/v1/recordings/:id", async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const who = await owner(req, res);
    if (!who) return;
    if (!uuid.test(req.params.id)) return problem(res, 404, "Not found");
    const [rec] = await rows<{ path: string }>(sql`delete from speech_recordings where id = ${req.params.id} and owner = ${who} returning path`);
    if (!rec) return problem(res, 404, "Not found");
    await rm(await storagePath(rec.path), { force: true });
    res.json({ id: req.params.id, deleted: true });
  });
}
