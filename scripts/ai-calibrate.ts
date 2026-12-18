// Writing calibration against examiner-marked scripts: each script goes through the real dual
// assessment (worker, both providers, reconciliation) and the AI estimates are compared with
// the published band. Leakage guard: the job excludes every examiner-marked record for the same
// question and every copy of the same answer, so no published score for it reaches a prompt.
// No prompt was changed in response to these results: every script is a held-out sample.
// Usage (isolated database only):
//   node --env-file=.env --env-file=.env.ai --import tsx scripts/ai-calibrate.ts --estimate
//   node --env-file=.env --env-file=.env.ai --import tsx scripts/ai-calibrate.ts [--limit N] [--only id,id]
//   node --env-file=.env --import tsx scripts/ai-calibrate.ts --report
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { pool, rows, sql } from "../packages/database";
import { assertIsolated, runAssessment } from "./lib/real-run";

const DIR = "/mnt/data/ielts-atlas/calibration";
const RESULTS = `${DIR}/calibration-runs.jsonl`;
const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const value = (f: string) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);

type Sample = { id: string; area: string; score: number; question: string; questionId: string; asset: string | null; page: number | null; answer: string; answerSource: "text" | "transcript"; exclude: string[] };

async function samples(): Promise<Sample[]> {
  const all = await rows<{ id: string; question_id: string | null; answer: string | null; area: string | null; score: number; question: string | null; asset: string | null; page: number | null }>(sql`
    select s.id, s.question_id, s.answer, p.area, s.score::float8 score, b.body question, p.asset, p.page
    from scripts s join publication pub on pub.v = s.v
    left join prompts p on p.v = s.v and p.id = s.question_id
    left join canonical b on b.v = p.v and b.id = p.canonical_id`);
  const agreement = existsSync(`${DIR}/transcripts-agreement.json`) ? (JSON.parse(readFileSync(`${DIR}/transcripts-agreement.json`, "utf8")) as Record<string, { accepted: boolean }>) : {};
  const transcripts = existsSync(`${DIR}/transcripts-gemini.json`) ? (JSON.parse(readFileSync(`${DIR}/transcripts-gemini.json`, "utf8")) as Record<string, { text: string }>) : {};
  const local = existsSync(`${DIR}/transcripts-local.json`) ? (JSON.parse(readFileSync(`${DIR}/transcripts-local.json`, "utf8")) as Record<string, { text: string }>) : {};
  const hash = (t: string) => createHash("sha256").update(t.replace(/\s+/g, " ").trim()).digest("hex");
  const out: Sample[] = [];
  const seen = new Set<string>();
  for (const s of all) {
    if (!s.question || !s.area || !s.question_id) continue; // never assess without the real question
    let answer: string | null = s.answer;
    let source: Sample["answerSource"] = "text";
    if (!answer && agreement[s.id]?.accepted) {
      answer = transcripts[s.id]?.text ?? local[s.id]?.text ?? null;
      source = "transcript";
    }
    if (!answer || seen.has(hash(answer))) continue;
    seen.add(hash(answer));
    const sameQuestion = all.filter((x) => x.question_id === s.question_id).map((x) => x.id);
    const sameAnswer = all.filter((x) => x.answer && hash(x.answer) === hash(answer as string)).map((x) => x.id);
    out.push({ id: s.id, area: s.area, score: s.score, question: s.question, questionId: s.question_id, asset: s.asset, page: s.page, answer, answerSource: source, exclude: [...new Set([...sameQuestion, ...sameAnswer])] });
  }
  return out.sort((a, b) => a.area.localeCompare(b.area) || a.score - b.score);
}

if (flag("--report")) {
  const runs = readFileSync(RESULTS, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const latest = new Map<string, (typeof runs)[number]>();
  for (const r of runs) latest.set(r.script, r);
  const rowsOut = [...latest.values()].filter((r) => r.status !== "failed");
  const metric = (pick: (r: (typeof runs)[number]) => number | null) => {
    const pairs = rowsOut.map((r) => [pick(r), r.published] as const).filter(([a]) => typeof a === "number") as [number, number][];
    const d = pairs.map(([a, b]) => a - b);
    const n = d.length;
    const r2 = (x: number) => Math.round(x * 100) / 100;
    return n
      ? { n, meanAbsoluteError: r2(d.reduce((a, x) => a + Math.abs(x), 0) / n), signedBias: r2(d.reduce((a, x) => a + x, 0) / n), exact: r2(d.filter((x) => x === 0).length / n), within05: r2(d.filter((x) => Math.abs(x) <= 0.5).length / n), within10: r2(d.filter((x) => Math.abs(x) <= 1).length / n) }
      : { n: 0 };
  };
  const summary = {
    scripts: rowsOut.length,
    failedRuns: [...latest.values()].filter((r) => r.status === "failed").length,
    gemini: metric((r) => r.gemini.band),
    local: metric((r) => r.local.band),
    consolidated: metric((r) => r.consolidated?.band ?? null),
    invalidEvidence: { gemini: rowsOut.reduce((a, r) => a + (r.gemini.rejectedQuotes ?? 0), 0), local: rowsOut.reduce((a, r) => a + (r.local.rejectedQuotes ?? 0), 0) },
    geminiSpendUsd: Math.round(rowsOut.reduce((a, r) => a + r.geminiSpendUsd, 0) * 10000) / 10000,
    medianSeconds: rowsOut.map((r) => r.totalSeconds).sort((a, b) => a - b)[Math.floor(rowsOut.length / 2)] ?? null,
    perScript: rowsOut.map((r) => ({ script: r.script.slice(0, 10), area: r.area, source: r.answerSource, words: r.words, published: r.published, gemini: r.gemini.band, local: r.local.band, consolidated: r.consolidated?.band ?? null, status: r.status, seconds: r.totalSeconds })),
  };
  writeFileSync(`${DIR}/calibration-summary.json`, JSON.stringify(summary, null, 1));
  console.log(JSON.stringify(summary, null, 1));
  await pool.end();
  process.exit(0);
}

assertIsolated();
const list = await samples();
const only = value("--only")?.split(",");
const chosen = list.filter((s) => !only || only.some((o) => s.id.startsWith(o))).slice(0, Number(value("--limit") ?? list.length));
if (flag("--estimate")) {
  // Measured 2026-12-18: one Gemini review of a 225-word essay $0.035; consolidation adds a
  // smaller call; cross-review only on disagreement. Upper bound per script: $0.08.
  console.table(list.map((s) => ({ id: s.id.slice(0, 10), area: s.area, published: s.score, words: s.answer.split(/\s+/).length, source: s.answerSource, excluded: s.exclude.length })));
  console.log(`${list.length} scripts; Gemini upper bound ~$${(list.length * 0.08).toFixed(2)} (typical ~$${(list.length * 0.045).toFixed(2)}); local time ~${Math.round((list.length * 9) / 60)} h at ~9 min per review`);
  await pool.end();
  process.exit(0);
}
for (const s of chosen) {
  const run = await runAssessment({
    label: `calibration:${s.id.slice(0, 10)}`,
    question: s.question,
    essay: s.answer,
    module: s.area.startsWith("General") ? "General Training" : "Academic",
    task: s.area.endsWith("1") ? 1 : 2,
    asset: s.asset,
    page: s.page,
    excludeRecords: s.exclude,
  });
  appendFileSync(RESULTS, `${JSON.stringify({ script: s.id, area: s.area, published: s.score, answerSource: s.answerSource, ...run })}\n`);
  console.log(`[${s.id.slice(0, 10)}] published ${s.score} | gemini ${run.gemini.band} | local ${run.local.band} | consolidated ${run.consolidated?.band} | ${run.status} ${run.totalSeconds}s $${run.geminiSpendUsd.toFixed(3)}`);
}
await pool.end();
process.exit(0);
