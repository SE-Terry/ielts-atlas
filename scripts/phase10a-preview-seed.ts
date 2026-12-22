/** Synthetic records for the Phase 10A preview: finished practice, feedback requests, a mock exam and a plan. Test databases only. */
import { pool } from "../packages/database";

const { rows: [{ db }] } = await pool.query("select current_database() db");
if (db !== "atlas_e2e_d10") throw new Error("This seed belongs to the Phase 10A preview database");
Object.assign(process.env, { AI_ENABLED: "true", AI_TEST_PROVIDERS: "scripted", AI_WRITING_ENABLED: "true", AI_SPEAKING_ENABLED: "true", AI_TUTOR_ENABLED: "true", AI_BETA_USERS: "*", COMPANION_ENABLED: "true" });
const { startPractice, savePractice } = await import("../apps/api/src/practice");
const { startAssessment } = await import("../apps/api/src/assessments");
const { createExam, startComponent, submitComponent, endExam } = await import("../apps/api/src/exams/service");
const { materialize } = await import("../apps/api/src/learning/store");
const { fixtureId } = await import("./exam-fixtures");

const { rows: [{ v }] } = await pool.query("select v from publication");
const owner = async (who: string) => (await pool.query('select id from "user" where email=$1', [`p10a-${who}@atlas.invalid`])).rows[0].id as string;
const learner = await owner("learner");
const exam45 = new Date(Date.now() + 45 * 86_400_000).toISOString().slice(0, 10);
await pool.query("insert into profiles values($1,$2) on conflict(owner) do update set preferences=excluded.preferences", [learner, JSON.stringify({ module: "Academic", target: 7, exam: exam45 })]);

for (const paper of ["reading-a", "reading-b"]) {
  const { rows: items } = await pool.query("select i.id, i.answer, b.kind from items i join blocks b on b.v=i.v and b.id=i.group_id join sections s on s.v=b.v and s.id=b.section_id where s.test_id=$1 and i.v=$2 order by i.number", [fixtureId(paper), v]);
  const p = await startPractice(learner, v, { skill: "reading", selection: [{ id: fixtureId(paper) }] });
  const answers = Object.fromEntries(items.map((i, n) => [i.id, { kind: "text" as const, value: ["TFNG", "YNNG"].includes(i.kind) || n % 5 === 0 ? "NOT SURE" : i.answer }]));
  await savePractice(learner, p.id, { kind: "objective", answers }, false);
}
const { rows: tasks } = await pool.query("select id from prompts where v=$1 and skill='writing' and ready and area like '%Task 2%' order by id limit 2", [v]);
const essay = "Many people believe that public libraries are no longer necessary because information is available online. I disagree with this view. Firstly, libraries give everyone a quiet place to study, which is important for students who share a small home. Secondly, librarians helps people to find reliable sources, and this skill matter more than ever. However, governments should also invest in digital services, since many readers cannot travel. In conclusion, libraries should change with the times, but they should not be closed, because they offer more than books.";
for (const t of tasks) {
  const p = await startPractice(learner, v, { skill: "writing", selection: [{ id: t.id }] });
  await savePractice(learner, p.id, { kind: "written", responses: [essay] }, false);
  await startAssessment(learner, { session: p.id, ordinal: 0 });
}
const exam = await createExam(learner, v, { request: crypto.randomUUID(), kind: "reading", tier: "exam" } as never);
const id = typeof exam === "string" ? exam : (exam as { id: string }).id;
await startComponent(learner, id, 0);
await submitComponent(learner, id, 0, null);
await endExam(learner, id).catch(() => {});
await materialize(learner, v, "created", ["Preview plan"], { create: true });
// A commercial paper of the real catalogue, handed in last: only the AI on this server may read it, and its
// published notes hold every kind of evidence.
const lessons = await (await import("../packages/ai/education-package")).education();
if (!lessons) throw new Error("The preview needs the verified educational package");
const kinds = new Map<string, Set<string>>();
for (const n of lessons.notes.values()) {
  const paper = n.sourceEvidenceRef.paperId;
  if (n.skill === "reading" && n.localOnly && paper && n.passagePosition) kinds.set(paper, (kinds.get(paper) ?? new Set()).add(n.passagePosition.verificationMethod));
}
const paper = [...kinds].filter(([, k]) => k.size === 4).map(([id]) => id).sort()[0];
const real = await startPractice(learner, v, { skill: "reading", selection: [{ id: paper }] });
const { rows: asked } = await pool.query("select i.id, i.answer from items i join blocks b on b.v=i.v and b.id=i.group_id join sections s on s.v=b.v and s.id=b.section_id where s.test_id=$1 and i.v=$2 order by i.number", [paper, v]);
await savePractice(learner, real.id, { kind: "objective", answers: Object.fromEntries(asked.map((i, n) => [i.id, { kind: "text" as const, value: n % 2 ? i.answer : "NOT SURE" }])) }, false);
console.log("Preview records are ready");
await pool.end();
process.exit(0);
