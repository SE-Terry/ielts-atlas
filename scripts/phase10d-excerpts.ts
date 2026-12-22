/**
 * Read-only check of the evidence behind the study notes, on an isolated database: which records quote the
 * passage, which quotations are found in it, and whether the corrected positions select that sentence in
 * the units a browser uses. Prints counts only, never text.
 *   DATABASE_URL=… EDUCATION_PACKAGE_ROOT=… EDUCATION_OFFSETS_FILE=… node --import tsx scripts/phase10d-excerpts.ts
 */
import { studyNote } from "../apps/api/src/companion/education";
import { education, spanIn } from "../packages/ai/education-package";
import { pool, rows, sql } from "../packages/database";

const e = await education();
if (!e) throw new Error("No verified package");
const text = new Map(
  (await rows<{ id: string; passage: string | null; transcript: string | null }>(sql`select i.id, s.passage, s.transcript from items i join publication p on p.v = i.v join blocks b on b.v = i.v and b.id = i.group_id join sections s on s.v = b.v and s.id = b.section_id`)).map((r) => [r.id, r]),
);
const n: Record<string, number> = {};
const add = (k: string) => (n[k] = (n[k] ?? 0) + 1);
const flat = (s: string) => s.replace(/\s+/g, " ").trim();
for (const [item, r] of e.notes) {
  const source = text.get(item);
  const body = (r.skill === "listening" ? source?.transcript : source?.passage) ?? "";
  const excerpt = r.sourceEvidenceRef.excerpt ?? null;
  const method = (r.passagePosition ?? r.transcriptPosition)?.verificationMethod;
  add(`${r.skill}.records`);
  if (excerpt) {
    add(`${r.skill}.with excerpt`);
    if (body.includes(excerpt.replace(/…$/, "").trim())) add(`${r.skill}.excerpt verbatim, spaces as they are`);
    if (flat(body).includes(flat(excerpt.replace(/…$/, "")))) add(`${r.skill}.excerpt verbatim, any spacing`);
  }
  const note = studyNote(r, body);
  add(`${r.skill}.method ${method}`);
  if (note.excerpt) add(`${r.skill}.quoted to the learner`);
  if (note.method === "section_level_only" && note.excerpt) throw new Error("A section-only record was quoted");
  const at = e.positions.get(item);
  if (at) {
    const span = spanIn(body, at, excerpt);
    add(span ? "positions.select their sentence" : "positions.refused");
    if (span && !flat(body.slice(span.start, span.end)).startsWith(flat((excerpt ?? "").replace(/…$/, "")))) throw new Error("A position selects another sentence");
    if (span && /^\s|\s$/.test(body.slice(span.start, span.end))) add("positions.with loose space");
    if (body !== body.trim()) add("positions.in a text with outer space");
    if (/[\u{10000}-\u{10ffff}]/u.test(body)) add("positions.in a text with wide characters");
  } else if (method === "exact_substring_match") add("positions.missing");
  if (Object.keys(note).some((k) => /time|start|position|offset/i.test(k))) throw new Error("A note carries a position or time");
}
console.log(JSON.stringify(n, null, 1));
await pool.end();
