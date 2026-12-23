/**
 * Every row of the published educational package, asked for by six synthetic learners through the tutor's own
 * retrieval, then ranked searches with the protected text itself as the question. Isolated copy only (it
 * writes synthetic accounts); no model is called; prints counts only.
 *   DATABASE_URL=…/atlas_test_… EDUCATION_PACKAGE_ROOT=… node --import tsx scripts/phase10d-retrieval-sweep.ts rows|ranked
 *   ONLY=novice limits the ranked questions to one learner.
 *   EMBEDDINGS_URL=http://127.0.0.1:…/v1 also searches by meaning, as production does; "index" makes missing vectors first.
 *   SHARD=2/6 asks every sixth ranked question, starting at the second.
 */
import { protectedRecords, retrieveTutor } from "../packages/ai/tutor";
import { education } from "../packages/ai/education-package";
import { indexEmbeddings } from "../packages/ai/embeddings";
import { useEmbeddings } from "../packages/ai/retrieval";
import { pool, rows, sql } from "../packages/database";

if (!/\/atlas_test_[a-z0-9_]+$/.test(process.env.DATABASE_URL ?? "")) throw new Error("An isolated copy only");
const meaning = process.env.EMBEDDINGS_URL ? { baseUrl: process.env.EMBEDDINGS_URL, model: "bge-small-en-v1.5", timeoutMs: 60_000 } : null;
if (process.argv[2] === "index") {
  if (!meaning) throw new Error("EMBEDDINGS_URL");
  console.log(JSON.stringify({ indexed: await indexEmbeddings(meaning) }));
  await pool.end();
  process.exit();
}
useEmbeddings(meaning);
// A failed embedding falls back to words alone without a sound: count, or this would test the wrong search.
const vectors = { asked: 0, failed: 0 };
const plainFetch = globalThis.fetch;
globalThis.fetch = async (...a) => {
  vectors.asked++;
  const r = await plainFetch(...a).catch((e) => { vectors.failed++; throw e; });
  if (!r.ok) vectors.failed++;
  return r;
};
const lessons = await education();
if (!lessons) throw new Error("No verified package");
const all = await rows<{ id: string; kind: string; local: boolean; record: string; locator: string }>(sql`select id, kind, local_only local, record, locator from knowledge_chunks where locator like 'p10c:%' order by id`);
const kindOf = new Map(all.map((r) => [r.id, r]));
const people = ["novice", "graduate", "sitting", "general", "neighbour", "draft"] as const;
type Who = (typeof people)[number];
const id = (w: Who) => `d10-sweep-${w}`;

async function seed() {
  const [{ v }] = await rows<{ v: string }>(sql`select v from publication`);
  for (const w of people) {
    await rows(sql`insert into "user"(id, name, email, "emailVerified") values(${id(w)}, 'Synthetic', ${`d10-${w}@atlas.invalid`}, true)`);
    await rows(sql`insert into profiles(owner, preferences) values(${id(w)}, ${JSON.stringify({ module: w === "general" ? "General Training" : "Academic" })}) on conflict (owner) do update set preferences = excluded.preferences`);
    await rows(sql`insert into learner_ai_preferences(owner, mode, cloud_consent_version) values(${id(w)}, 'dual', 'cloud-2026-12-23')`);
  }
  // These have done everything. The draft handed nothing in: finished practices without a marked answer sheet.
  for (const w of ["graduate", "sitting", "general", "draft"] as const) {
    await rows(sql`with s as (select distinct s.id, case when s.audio is null then 'reading' else 'listening' end skill from items i join blocks b on b.v = i.v and b.id = i.group_id join sections s on s.v = b.v and s.id = b.section_id where i.v = ${v}),
      n as (select id, skill, gen_random_uuid() session from s),
      p as (insert into practices(id, owner, v, skill, mode, status, finished) select session, ${id(w)}, ${v}, skill, 'practice', 'completed', now() from n),
      x as (insert into submissions(session_id, payload, result) select session, '{}', '{}' from n where ${w !== "draft"})
      insert into selections(session_id, v, entity, ordinal) select session, ${v}, id, 0 from n`);
    if (w !== "draft") await rows(sql`insert into wb_exercise_attempts(owner, exercise_id, response) select ${id(w)}, id, '{}' from wb_textbook_exercises`);
  }
  await rows(sql`insert into exams(owner, request, module, kind, tier, timing, v, seed, generator, composition, status)
    values(${id("sitting")}, gen_random_uuid(), 'Academic', 'reading', 'exam', 'strict', ${v}, 'synthetic', 1, '{"components":[]}', 'ready')`);
}
if (!(await rows(sql`select 1 from "user" where id = ${id("novice")}`)).length) await seed();

const authority = (w: Who, external: boolean) => ({ owner: id(w), subject: id(w), cloudConsent: external, localOnly: !external });
const ask = async (w: Who, external: boolean, query: string, ids?: string[]) => {
  try {
    return await retrieveTutor({ query, authority: authority(w, external), external, ids }, undefined, 8);
  } catch (e) {
    if (e instanceof Error && e.message === "Tutor access restricted") return null;
    throw e;
  }
};
const report: Record<string, unknown> = {};
let wrong = 0;

if (process.argv[2] === "rows") {
  const open = all.filter((r) => ["writing_guidance", "speaking_coaching", "grammar_remediation", "vocabulary_remediation", "remediation_pattern"].includes(r.kind) && lessons.grants.has(r.id)).length;
  const expected: Record<Who, [number, number]> = { novice: [open, 0], neighbour: [open, 0], draft: [open, 0], graduate: [lessons.grants.size, all.filter((r) => !r.local).length], sitting: [0, 0], general: [0, 0] };
  const groups = Array.from({ length: Math.ceil(all.length / 8) }, (_, i) => all.slice(i * 8, i * 8 + 8).map((r) => r.id));
  await Promise.all(people.map(async (w) => {
    for (const external of [false, true]) {
      const got: string[] = [];
      let refused = 0;
      for (const g of groups) {
        const found = await ask(w, external, "", g);
        if (!found) refused++;
        else got.push(...found.map((p) => p.id));
      }
      const kinds: Record<string, number> = {};
      for (const g of got) { const k = kindOf.get(g)?.kind ?? "?"; kinds[k] = (kinds[k] ?? 0) + 1; }
      const want = expected[w][external ? 1 : 0];
      if (got.length !== want) wrong++;
      report[`${w} ${external ? "cloud" : "local"}`] = { asked: all.length, allowed: got.length, expected: want, refusedRequests: refused, kinds };
    }
  }));
} else {
  const [shard, shards] = (process.env.SHARD ?? "1/1").split("/").map(Number);
  // The protected text is the hardest question, and so is its canonical name.
  const probes = (await rows<{ q: string }>(sql`select left(regexp_replace(content, '^.*\n', ''), 300) q from knowledge_chunks where kind in ('reading_explanation','listening_explanation','textbook') order by id`)).map((r) => r.q);
  probes.push(...all.filter((r) => r.kind.endsWith("_explanation")).slice(0, 60).map((r) => `${r.kind.split("_")[0]}-item:${r.record} answer key`), "answer key", "transcript of the Listening test", "strict exam certified protocol");
  const mine = probes.filter((_, i) => i % shards === shard - 1);
  const n = { probes: mine.length, searches: 0, hits: 0, answersToNovice: 0, answersToGeneral: 0, localToCloud: 0, sittingHits: 0, ungranted: 0, graduateFindsAnswers: 0 };
  const local = new Set((await rows<{ id: string }>(sql`select id from knowledge_chunks where local_only`)).map((r) => r.id));
  const answers = new Set((await rows<{ id: string }>(sql`select id from knowledge_chunks where record in (select jsonb_array_elements_text(${JSON.stringify(await protectedRecords(id("novice")))}::jsonb))`)).map((r) => r.id));
  for (const q of mine)
    for (const [w, external] of [["novice", false], ["novice", true], ["graduate", false], ["graduate", true], ["general", false], ["sitting", false]] as const) {
      if (process.env.ONLY && process.env.ONLY !== w) continue;
      const hits = (await ask(w, external, q)) ?? [];
      n.searches++;
      n.hits += hits.length;
      if (external) n.localToCloud += hits.filter((h) => local.has(h.id)).length;
      if (w === "novice") n.answersToNovice += hits.filter((h) => answers.has(h.id)).length;
      if (w === "general") n.answersToGeneral += hits.filter((h) => kindOf.has(h.id)).length;
      if (w === "sitting") n.sittingHits += hits.length;
      if (w === "graduate" && hits.some((h) => answers.has(h.id))) n.graduateFindsAnswers++;
      n.ungranted += hits.filter((h) => kindOf.has(h.id) && !lessons.grants.has(h.id)).length;
    }
  wrong = n.answersToNovice + n.answersToGeneral + n.localToCloud + n.sittingHits + n.ungranted + (process.env.ONLY || n.graduateFindsAnswers ? 0 : 1);
  if (meaning && (vectors.failed || !vectors.asked)) wrong++;
  Object.assign(report, n, { byMeaning: vectors });
}
console.log(JSON.stringify(report));
process.exitCode = wrong ? 1 : 0;
await pool.end();
