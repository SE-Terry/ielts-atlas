/**
 * Compare the published answer keys with the keys that were read against the printed originals.
 * Git holds one digest per section, never an answer; a digest that differs names the section to look at.
 *   node --import tsx scripts/exam-key-check.ts            exits 1 on any difference
 *   node --import tsx scripts/exam-key-check.ts --write    record the current keys (only after a new review)
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { pool, rows, sql } from "../packages/database";

const FILE = new URL("../config/reviewed-key-digests.json", import.meta.url);
type Reviewed = { positions: number; sections: Record<string, { source: string; first: number; last: number; digest: string }> };
const list = await rows<{ id: string; source: string; first: number; last: number; keys: [number, string][] }>(sql`
  select s.id, s.source, min(b.first) "first", max(b.last) "last", json_agg(json_build_array(i.number, i.answer) order by i.number, i.id) keys
  from sections s join blocks b on b.v=s.v and b.section_id=s.id join items i on i.v=b.v and i.group_id=b.id
  where s.v=(select v from publication) and s.area in ('Academic Reading','Listening') and s.source in ('cambridge-3','cambridge-19','cambridge-21','idp')
  group by s.id, s.source order by s.id`);
const now: Reviewed = { positions: 0, sections: {} };
const broken: string[] = [];
for (const s of list) {
  // Every question of the section once, each with an answer.
  if (s.keys.length !== s.last - s.first + 1 || s.keys.some(([n, a], i) => n !== s.first + i || !a.trim())) broken.push(`${s.id}: questions are missing, repeated or empty`);
  now.positions += s.keys.length;
  now.sections[s.id] = { source: s.source, first: s.first, last: s.last, digest: createHash("sha256").update(JSON.stringify([s.id, s.keys])).digest("hex") };
}
if (process.argv.includes("--write")) await writeFile(FILE, `${JSON.stringify(now, null, 1)}\n`);
const reviewed = JSON.parse(await readFile(FILE, "utf8")) as Reviewed;
for (const id of new Set([...Object.keys(reviewed.sections), ...Object.keys(now.sections)]))
  if (reviewed.sections[id]?.digest !== now.sections[id]?.digest) broken.push(`${id}: ${!now.sections[id] ? "not published" : !reviewed.sections[id] ? "never reviewed" : "the key is not the reviewed one"}`);
console.log(JSON.stringify({ sections: list.length, positions: now.positions, reviewed: reviewed.positions, differences: broken }));
process.exitCode = broken.length ? 1 : 0;
await pool.end();
