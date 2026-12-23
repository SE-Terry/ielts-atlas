// Transcribe the handwritten examiner-marked Writing scripts (official sample PDFs, scanned
// images) for calibration. Two independent engines; a transcript is used only where they
// agree. The text is licensed material: results stay on /mnt/data, never in Git or reports.
// Usage:
//   node --env-file=.env --env-file=.env.ai --import tsx scripts/ai-transcribe-scripts.ts gemini
//   node --env-file=.env --import tsx scripts/ai-transcribe-scripts.ts local     (gemma4-12b; unloads Qwen)
//   node --env-file=.env --import tsx scripts/ai-transcribe-scripts.ts compare
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { LocalBusy } from "../packages/ai/workload";
import { aiConfig, GeminiProvider, metered, OpenAICompatibleProvider, Semaphore } from "../packages/ai";
import { costUsd } from "../packages/ai/pricing";
import { generateStructured } from "../packages/ai/structured";
import type { Message } from "../packages/ai/types";
import { env, pool, rows, sql } from "../packages/database";

const OUT = "/mnt/data/ielts-atlas/calibration";
mkdirSync(OUT, { recursive: true, mode: 0o700 });
const [engine] = process.argv.slice(2);
// gemini = gemini-3.5-flash-lite; gemini2 = gemini-3.8-flash (a different model, used as the second
// engine where the local vision model failed: it crashed on some scans and looped on others).
if (!["gemini", "gemini2", "local", "compare"].includes(engine)) throw new Error("usage: ai-transcribe-scripts.ts gemini|gemini2|local|compare");
const GEMINI2 = "gemini-3.8-flash";

const SYSTEM = `You transcribe handwritten exam scripts for research. Copy the candidate's text EXACTLY as written.
- Keep every spelling, grammar and punctuation mistake. Never correct, improve or complete anything.
- Keep the candidate's paragraph breaks (blank line between paragraphs). Join lines that continue the same paragraph.
- Ignore crossed-out text. Write [illegible] for any word you cannot read; do not guess.
- Ignore printed page furniture (titles, page numbers, examiner comments).
Reply with JSON only.`;
const schema = z.object({ text: z.string(), illegibleWords: z.number().int().min(0), notes: z.string().max(300) });

type Script = { id: string; area: string; score: number; path: string; page: number; end_page: number };
const scripts = await rows<Script>(sql`
  select s.id, p.area, s.score::float8 score, a.path, s.page, s.end_page from scripts s
  join publication pub on pub.v = s.v
  join prompts p on p.v = s.v and p.id = s.question_id
  join assets a on a.v = s.v and a.id = s.asset
  where s.answer is null and s.page is not null order by p.area, s.page`);

/** The scanned script images on the script's pages (skips decorative strips and masks). */
function images(s: Script) {
  const dir = mkdtempSync("/tmp/atlas-ocr-");
  execFileSync("pdfimages", ["-png", "-f", String(s.page), "-l", String(s.end_page ?? s.page), join(env.ASSET_ROOT, s.path), join(dir, "i")]);
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".png"))
    .sort()
    .map((f) => join(dir, f))
    .map((f) => readFileSync(f))
    // PNG header: width and height are big-endian at bytes 16 and 20.
    .filter((b) => b.readUInt32BE(16) > 300 && b.readUInt32BE(20) > 200);
  rmSync(dir, { recursive: true, force: true });
  return files;
}

const file = (e: string) => join(OUT, `transcripts-${e}.json`);
if (engine === "compare") {
  const a = JSON.parse(readFileSync(file("gemini"), "utf8")) as Record<string, { text: string }>;
  const read = (e: string) => (existsSync(file(e)) ? (JSON.parse(readFileSync(file(e), "utf8")) as Record<string, { text: string }>) : {});
  const local = read("local");
  const second = read("gemini2");
  const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}'’-]+/gu) ?? [];
  // Word-level similarity: 2 * LCS / (|a| + |b|).
  const similarity = (x: string[], y: string[]) => {
    const dp = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
    for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) dp[i][j] = x[i - 1] === y[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    return (2 * dp[x.length][y.length]) / (x.length + y.length || 1);
  };
  const result: Record<string, { area: string; score: number; pair: string; similarity: number; words: number; accepted: boolean }> = {};
  for (const s of scripts) {
    // Primary: flash-lite; else gemini-3.8-flash is primary (flash-lite refused it). Second: local if present, else the other Gemini.
    const primary = a[s.id] ? { e: "gemini-3.5-flash-lite", t: a[s.id].text } : second[s.id] ? { e: GEMINI2, t: second[s.id].text } : null;
    // The two Gemini models are the main pair; the local vision model (crashed and looped on most
    // scans) is used only where gemini-3.8-flash has no transcript.
    const other = a[s.id] && second[s.id] ? { e: GEMINI2, t: second[s.id].text } : local[s.id] ? { e: "gemma4-12b (local)", t: local[s.id].text } : null;
    if (!primary || !other) continue;
    const sim = similarity(words(primary.t), words(other.t));
    result[s.id] = { area: s.area, score: s.score, pair: `${primary.e} vs ${other.e}`, similarity: Math.round(sim * 1000) / 1000, words: words(primary.t).length, accepted: sim >= 0.97 };
  }
  writeFileSync(join(OUT, "transcripts-agreement.json"), JSON.stringify(result, null, 1));
  console.table(result);
  console.log("accepted", Object.values(result).filter((r) => r.accepted).length, "of", Object.keys(result).length);
} else {
  const config = aiConfig();
  const raw =
    engine.startsWith("gemini")
      ? new GeminiProvider({ apiKey: String(config.GEMINI_API_KEY), baseUrl: config.GEMINI_BASE_URL, apiRevision: config.GEMINI_API_REVISION, defaultModel: engine === "gemini2" ? GEMINI2 : config.GEMINI_FAST_MODEL, timeoutMs: 120_000, thinkingLevel: "low" })
      : new OpenAICompatibleProvider({
          baseUrl: config.LOCAL_AI_BASE_URL,
          defaultModel: "gemma4-12b",
          timeoutMs: 1_800_000,
          imageModels: ["gemma4-12b"],
          // A second pass (RETRY_PENALTY=1) adds a mild repeat penalty for scripts that looped.
          extraBody: process.env.RETRY_PENALTY ? { repeat_penalty: 1.08, repeat_last_n: 128 } : undefined,
        });
  // A manual local batch must yield between calls, including before a repair.
  const provider = engine === "local"
    ? metered(config, raw, new Semaphore(1), { purpose: "enrichment", owner: null, jobId: null })
    : raw;
  const out: Record<string, unknown> = existsSync(file(engine)) ? JSON.parse(readFileSync(file(engine), "utf8")) : {};
  let spent = 0;
  for (const s of scripts) {
    if (out[s.id]) continue;
    const imgs = images(s);
    const parts: Message["parts"] = [{ kind: "text", text: `Transcribe the candidate's handwritten answer (${imgs.length} image${imgs.length > 1 ? "s" : ""}, in order).` }, ...imgs.map((data) => ({ kind: "image" as const, mime: "image/png", data }))];
    const t = Date.now();
    try {
      const r = await generateStructured(provider, { purpose: "enrichment", system: SYSTEM, messages: [{ role: "user", parts }], maxOutputTokens: engine === "local" ? 1500 : 4000, model: engine === "gemini" ? config.GEMINI_FAST_MODEL : engine === "gemini2" ? GEMINI2 : "gemma4-12b" }, schema, 1);
      const usd = engine.startsWith("gemini") ? costUsd(r.model, r.usage) : 0;
      spent += usd;
      out[s.id] = { ...r.value, engine: r.model, images: imgs.length, seconds: Math.round((Date.now() - t) / 1000), usd };
      console.log(s.id.slice(0, 10), s.area, s.score, `${imgs.length} img`, `${r.value.text.split(/\s+/).length} words`, `${Math.round((Date.now() - t) / 1000)}s`, `$${usd.toFixed(4)}`);
    } catch (e) {
      if (e instanceof LocalBusy) {
        console.log("Stopping local transcription to let learners go first.");
        break;
      }
      console.log(s.id.slice(0, 10), "FAILED", String(e).slice(0, 200));
      appendFileSync(join(OUT, `transcribe-${engine}-failures.log`), `${new Date().toISOString()} ${s.id} ${String(e).slice(0, 300)}\n`);
    }
    writeFileSync(file(engine), JSON.stringify(out, null, 1), { mode: 0o600 });
  }
  console.log("done", Object.keys(out).length, "of", scripts.length, `spent $${spent.toFixed(4)}`);
}
await pool.end();
