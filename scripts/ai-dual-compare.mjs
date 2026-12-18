// Compare benchmark reviews of the sample essay (pipeline-detail.jsonl): bands, planted errors
// found, quotes, and the reconciliation decision the worker would make.
// Usage: node scripts/ai-dual-compare.mjs <pipeline.jsonl> <pipeline-detail.jsonl> [label ...]
import { readFileSync } from "node:fs";

const [summaryFile, detailFile, ...labels] = process.argv.slice(2);
const read = (f) => readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const summaries = read(summaryFile);
const details = read(detailFile);
// Errors deliberately written into the sample essay.
const PLANTED = [
  { id: "subject-verb agreement", quote: /often has few/i, fix: /have/i },
  { id: "spelling", quote: /outweight/i, fix: /outweigh\b/i },
];
const pick = (label) => ({ summary: [...summaries].reverse().find((s) => s.label === label), review: [...details].reverse().find((d) => d.label === label)?.review });
const rows = [];
for (const label of labels) {
  const { summary, review } = pick(label);
  if (!review) {
    rows.push({ label, error: summary?.error ?? "no review recorded" });
    continue;
  }
  const found = PLANTED.map((p) => ({
    error: p.id,
    found: review.annotations.some((a) => p.quote.test(a.quote) && p.fix.test(a.suggestion)),
  }));
  rows.push({
    label,
    model: summary?.model,
    ms: summary?.ms,
    promptTokens: summary?.promptTokensCounted ?? summary?.inputTokens,
    outputTokens: summary?.outputTokens,
    thoughtTokens: summary?.thoughtTokens ?? null,
    costUsd: summary?.costUsd ?? 0,
    bands: Object.fromEntries(review.criteria.map((c) => [c.criterion, c.band])),
    estimatedTaskBand: review.estimatedTaskBand,
    plantedErrorsFound: found,
    annotations: review.annotations.length,
    verifiedQuotes: review.annotations.length + review.criteria.reduce((n, c) => n + c.evidence.length, 0),
    rejectedQuotes: review.rejectedQuotes.length,
    annotationList: review.annotations.map((a) => `${a.category}: "${a.quote}" -> "${a.suggestion}"`),
    lengthMentioned: JSON.stringify(review).match(/\b2[0-4]\d words\b|250-word|below the (250|minimum)/gi) ?? [],
  });
}
console.log(JSON.stringify(rows, null, 1));
