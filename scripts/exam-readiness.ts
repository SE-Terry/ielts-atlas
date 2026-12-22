/**
 * Print how much of the published catalogue the exam engine can use, and why the rest is not
 * usable. Read-only; prints ids and counts, never question text or keys.
 *   DATABASE_URL=… node --import tsx scripts/exam-readiness.ts [--json]
 */
import { modes } from "../apps/api/src/exams/modes";
import { loadPool } from "../apps/api/src/exams/pool";
import { ISSUE_TEXT, type Issue } from "../apps/api/src/exams/resource";
import { pool, rows, sql } from "../packages/database";

const [{ v }] = await rows<{ v: string }>(sql`select v from publication`);
const p = await loadPool(v);
type Row = { id: string; issues: Issue[]; certified: unknown };
const listening = p.sections.filter((s) => s.area === "Listening" && s.first % 10 === 1 && s.last === s.first + 9);
const kinds: Record<string, Row[]> = {
  "Reading papers": p.papers.filter((x) => x.skill === "reading"),
  "Listening tests": p.papers.filter((x) => x.skill === "listening"),
  "Reading sections": p.sections.filter((s) => s.area === "Academic Reading"),
  "Listening parts": listening,
  "Writing Task 1": p.tasks.filter((t) => t.part === 1),
  "Writing Task 2": p.tasks.filter((t) => t.part === 2),
  "Speaking Part 1": p.speaking.filter((s) => s.part === 1).map((s) => ({ ...s, certified: null })),
  "Speaking Part 2": p.speaking.filter((s) => s.part === 2).map((s) => ({ ...s, certified: null })),
  "Speaking Part 3": p.speaking.filter((s) => s.part === 3).map((s) => ({ ...s, certified: null })),
};
const report = Object.entries(kinds).map(([kind, list]) => {
  const issues: Record<string, number> = {};
  for (const x of list) for (const i of x.issues) issues[ISSUE_TEXT[i]] = (issues[ISSUE_TEXT[i]] ?? 0) + 1;
  return { kind, total: list.length, complete: list.filter((x) => !x.issues.length).length, approved: list.filter((x) => !x.issues.length && x.certified).length, issues };
});
const m = await modes(v);
if (process.argv.includes("--json")) console.log(JSON.stringify({ v, report, modes: m.modes, types: m.types }, null, 1));
else {
  console.log(`catalogue ${v.slice(0, 12)}`);
  console.table(report.map(({ issues, ...r }) => ({ ...r, issues: Object.entries(issues).map(([k, n]) => `${k}: ${n}`).join("; ") })));
  console.table(m.modes.map((x) => ({ kind: x.kind, tier: x.tier, available: x.available, minutes: x.minutes, reason: x.reason?.slice(0, 90) })));
}
await pool.end();
