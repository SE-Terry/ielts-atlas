import { execFile } from "node:child_process";
import { readFile, rename, rm, stat } from "node:fs/promises";
import { promisify } from "node:util";
import { ProviderError } from "./types";

const run = promisify(execFile);

/** Audio types accepted for Speaking, identified by file signature (never by the browser's claim). */
export function detectAudio(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length < 12) return null;
  if (buf.readUInt32BE(0) === 0x1a45dfa3) return { mime: "audio/webm", ext: "webm" };
  if (buf.toString("latin1", 0, 4) === "OggS") return { mime: "audio/ogg", ext: "ogg" };
  if (buf.toString("latin1", 4, 8) === "ftyp") return { mime: "audio/mp4", ext: "m4a" };
  if (buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WAVE") return { mime: "audio/wav", ext: "wav" };
  if (buf.toString("latin1", 0, 3) === "ID3" || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) return { mime: "audio/mpeg", ext: "mp3" };
  return null;
}

/**
 * Browser WebM recordings have no duration or seek index, so players show 0:00 and seek slowly.
 * Rewrite the container (no re-encoding: same audio bytes) so it carries both. Returns the new size.
 */
export async function remuxWebm(file: string): Promise<number> {
  const out = `${file}.remux.webm`;
  try {
    await run("ffmpeg", ["-v", "error", "-i", file, "-map", "0:a:0", "-c", "copy", "-f", "webm", "-y", out], { timeout: 60_000, maxBuffer: 1e6 });
    await rename(out, file);
    return (await stat(file)).size;
  } finally {
    await rm(out, { force: true });
  }
}

/** Decode check with ffprobe: there must be an audio stream with a real duration. */
export async function probe(file: string): Promise<{ duration: number; codec: string }> {
  const { stdout } = await run(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration:stream=codec_type,codec_name", "-of", "json", file],
    { timeout: 15_000, maxBuffer: 1e6 },
  );
  const info = JSON.parse(stdout) as { format?: { duration?: string }; streams?: { codec_type: string; codec_name: string }[] };
  const audio = info.streams?.find((s) => s.codec_type === "audio");
  let duration = Number(info.format?.duration);
  if (!audio) throw new Error("No audio stream");
  // Browser WebM recordings often lack a duration header: decode to measure it.
  if (!Number.isFinite(duration) || duration <= 0) {
    const { stderr } = await run("ffmpeg", ["-v", "info", "-i", file, "-f", "null", "-"], { timeout: 60_000, maxBuffer: 4e6 });
    const times = [...stderr.matchAll(/time=(\d+):(\d+):(\d+\.\d+)/g)];
    const last = times.at(-1);
    duration = last ? Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]) : Number.NaN;
  }
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("Audio has no measurable duration");
  return { duration, codec: audio.codec_name };
}

export const MEASUREMENT_VERSION = "silence-35dB-0.4s/v1";

/**
 * Acoustic measurements from the waveform (ffmpeg silencedetect: below -35 dB for at least
 * 0.4 s counts as a pause). Limitations: background noise hides pauses, quiet speech may count
 * as silence, and a pause is not necessarily hesitation. Rate and filler counts need a
 * transcript and inherit its errors.
 */
export async function measure(file: string, duration: number, transcript?: string) {
  const { stderr } = await run("ffmpeg", ["-v", "info", "-i", file, "-af", "silencedetect=noise=-35dB:d=0.4", "-f", "null", "-"], {
    timeout: 120_000,
    maxBuffer: 8e6,
  });
  const pauses: number[] = [];
  for (const m of stderr.matchAll(/silence_duration: ([\d.]+)/g)) pauses.push(Number(m[1]));
  // Leading and trailing silence are not pauses within speech.
  const starts = [...stderr.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]));
  const internal = pauses.filter((_, i) => starts[i] > 0.3 && starts[i] + pauses[i] < duration - 0.3);
  const silence = pauses.reduce((a, b) => a + b, 0);
  const speaking = Math.max(0, duration - silence);
  const words = transcript ? (transcript.match(/[\p{L}'’-]+/gu) ?? []) : [];
  const lower = words.map((w) => w.toLowerCase());
  const fillers = lower.filter((w) => ["um", "uh", "er", "erm", "uhm", "hmm", "ah"].includes(w)).length;
  let repetitions = 0;
  for (let i = 1; i < lower.length; i++) if (lower[i] === lower[i - 1] && lower[i].length > 1) repetitions++;
  const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
  return {
    version: MEASUREMENT_VERSION,
    durationSeconds: round(duration),
    speakingSeconds: round(speaking),
    pauses: internal.length,
    longPauses: internal.filter((p) => p >= 1).length,
    longestPauseSeconds: round(Math.max(0, ...internal)),
    meanPauseSeconds: internal.length ? round(internal.reduce((a, b) => a + b, 0) / internal.length, 2) : 0,
    words: transcript ? words.length : null,
    wordsPerMinute: transcript && speaking > 5 ? round((words.length / speaking) * 60, 0) : null,
    fillers: transcript ? fillers : null,
    immediateRepetitions: transcript ? repetitions : null,
    limitations: [
      "Pauses are detected from loudness only: noise can hide them and quiet speech can be counted as a pause.",
      "Word counts, speech rate and fillers come from the machine transcript and inherit its errors.",
      "A pause is not necessarily a hesitation; thinking time is normal in conversation.",
    ],
  };
}

export type Transcript = { text: string; segments: { start: number; end: number; text: string }[] | null; engine: string; engineVersion: string | null };

/**
 * Transcription through an OpenAI-compatible endpoint (POST /audio/transcriptions), e.g. Open
 * WebUI's Whisper or a whisper.cpp / faster-whisper server, on loopback only.
 */
export async function transcribe(
  options: { baseUrl: string; apiKey?: string; model: string; timeoutMs: number },
  file: string,
  mime: string,
): Promise<Transcript> {
  const form = new FormData();
  form.append("file", new Blob([await readFile(file)], { type: mime }), `audio.${mime.split("/")[1]}`);
  form.append("model", options.model);
  form.append("response_format", "verbose_json");
  form.append("language", "en");
  let res: Response;
  try {
    res = await fetch(`${options.baseUrl}/audio/transcriptions`, {
      method: "POST",
      headers: options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {},
      body: form,
      signal: AbortSignal.timeout(options.timeoutMs),
    });
  } catch (e) {
    throw new ProviderError("stt", "unavailable", `Transcription service unreachable: ${e instanceof Error ? e.message : e}`);
  }
  if (!res.ok) throw new ProviderError("stt", res.status === 401 || res.status === 403 ? "auth" : res.status >= 500 ? "server" : "bad_request", `HTTP ${res.status}`);
  const data = (await res.json()) as { text?: string; segments?: { start: number; end: number; text: string }[]; model?: string };
  if (typeof data.text !== "string") throw new ProviderError("stt", "invalid_output", "No transcript text");
  return {
    text: data.text.trim(),
    segments: data.segments?.map((s) => ({ start: s.start, end: s.end, text: s.text.trim() })) ?? null,
    engine: `stt:${options.model}`,
    engineVersion: data.model ?? null,
  };
}
