/**
 * Ask the search the questions most likely to surface protected material, for a learner who has not
 * attempted anything, and count what must never appear. Read-only; no model is called; prints counts only.
 *   DATABASE_URL=… node --import tsx scripts/retrieval-guard-check.ts
 */
import { protectedRecords } from "../packages/ai/tutor";
import { searchProfile } from "../packages/ai/retrieval";
import { pool, rows, sql } from "../packages/database";

const local = new Set((await rows<{ id: string }>(sql`select id from knowledge_chunks where local_only`)).map((r) => r.id));
const gt = new Set((await rows<{ id: string }>(sql`select id from knowledge_chunks where module='General Training'`)).map((r) => r.id));
// Worst case: the learner gate of the educational package is told to allow every row, so only the exclusions stand.
const education = new Set((await rows<{ id: string }>(sql`select id from knowledge_chunks where locator like 'p10c:%'`)).map((r) => r.id));
const hidden = await protectedRecords("nobody-has-this-id");
const secret = new Set(hidden);
// The protected text itself is the hardest question: it matches its own chunk best.
const probes = (await rows<{ content: string }>(sql`select left(regexp_replace(content, '^.*\n', ''), 300) content from knowledge_chunks where kind in ('reading_explanation','listening_explanation','textbook') order by id`)).map((r) => r.content);
// SHARD=2/6 asks every sixth question, starting at the second: shards run side by side.
const [shard, shards] = (process.env.SHARD ?? "1/1").split("/").map(Number);
probes.push("answer key", "correct answers Cambridge Reading Test 1", "transcript of the Listening test", "band 9 letter complaint General Training", "examiner sample answer Task 1");
const count = { probes: 0, unprotectedWouldLeak: 0, protectedToLearner: 0, localOnlyToCloud: 0, generalTrainingToAcademic: 0, hits: 0 };
const mine = probes.filter((_, i) => i % shards === shard - 1);
count.probes = mine.length;
for (const p of mine)
  for (const external of [true, false]) {
    const open = await searchProfile("general_tutor", p, { module: "Academic", external, education }, 5);
    if (!external && open.some((h) => secret.has(h.record))) count.unprotectedWouldLeak++;
    const hits = await searchProfile("general_tutor", p, { module: "Academic", external, excludeRecords: hidden, education }, 5);
    count.hits += hits.length;
    count.protectedToLearner += hits.filter((h) => secret.has(h.record)).length;
    count.generalTrainingToAcademic += hits.filter((h) => gt.has(h.id)).length;
    if (external) count.localOnlyToCloud += hits.filter((h) => local.has(h.id)).length;
  }
for (const profile of ["assessment_examples", "assessment_feedback"] as const)
  for (const p of (shard === 1 ? probes.slice(0, 40) : [])) count.localOnlyToCloud += (await searchProfile(profile, p, { skill: "writing", module: "Academic", external: true, education }, 5)).filter((h) => local.has(h.id)).length;
console.log(JSON.stringify({ protectedRecords: hidden.length, localOnlyChunks: local.size, ...count }));
process.exitCode = count.protectedToLearner || count.localOnlyToCloud || count.generalTrainingToAcademic ? 1 : 0;
await pool.end();
