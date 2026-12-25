import { z } from "zod";
import { type Connection, db, sql, rows } from "../../../packages/database";
import * as c from "../../../packages/contracts";
import { one, limit, Problem, route } from "./routes";
import { sections } from "./materials";
import { score, type Item } from "./scoring";
const { empty, sessionId, practice } = c;
const history = sql`select p.*, (select json_agg(json_build_object('id',entity,'index',prompt_index) order by ordinal) from selections where session_id=p.id) selection,
  (select exam_id from exam_components x where x.practice_id=p.id) exam,
  exists(select 1 from learning_diagnostics d where d.practice_id=p.id) diagnostic from practices p`;
/** Exam work is saved, submitted and timed by the exam engine only (exams/service.ts). */
async function refuseExam(id: string, tx: Connection = db) {
  if ((await rows(sql`select 1 from exam_components where practice_id=${id}`, tx)).length)
    throw new Problem(409, "This work belongs to an exam. Continue it from the exam page.");
}
const invalid = () => {
  throw new Problem(422, "Selection or answer incompatible with session");
};
/** Create a practice session. Shared with Phase 7 diagnostics and plan activities (same checks). */
export function startPractice(owner: string, v: string, q: z.infer<typeof c.start>) {
  return db.transaction(async (tx) => {
    const objective = ["reading", "listening"].includes(q.skill);
    const list = q.selection;
    if ((objective || q.skill === "writing") && list.length !== 1) invalid();
    if (new Set(list.map((s) => `${s.id}:${s.index}`)).size !== list.length) invalid();
    const ids = `{${list.map((s) => s.id).join(",")}}`;
    const eligible = await rows<{ id: string; n: number; mode: string }>(
      objective
        ? sql`
 select id,0 n,'section' mode from sections s where v=${v} and id=any(${ids}::text[]) and (audio is not null)=${q.skill === "listening"} and (passage is not null or audio is not null)
 and exists(select from blocks where v=s.v and section_id=s.id and ready)
 and not exists(select from blocks where v=s.v and section_id=s.id and not ready)
 union all select id,0,'paper' from papers where v=${v} and complete and area like '%Reading' and ${q.skill}='reading' and id=any(${ids}::text[])`
        : sql`select id,cardinality(questions) n,'individual' mode from prompts where v=${v} and skill=${q.skill} and ready and id=any(${ids}::text[])`,
      tx,
    );
    for (const s of list)
      if (!eligible.some((r) => r.id === s.id && (s.index === undefined || s.index < r.n))) invalid();
    const mode = list.length > 1 ? "independent" : eligible[0].mode;
    const session = await one(
      sql`insert into practices(owner,v,skill,mode,seconds,status) values(${owner},${v},${q.skill},${mode},${q.seconds ?? null},'in_progress') returning *`,
      tx,
    );
    for (const [ordinal, item] of list.entries())
      await tx.execute(
        sql`insert into selections values(${session.id},${v},${item.id},${ordinal},${item.index ?? null})`,
      );
    return one<c.Practice>(sql`${history} where p.id=${session.id}`, tx);
  });
}
route("POST", "practice", empty, c.start, practice, ({ v, owner, q }) => startPractice(owner, v, q));
route(
  "GET",
  "practice",
  empty,
  c.page.extend({ skill: c.skill.optional() }),
  practice.array(),
  ({ owner, q }) =>
    rows(
      sql`${history} where owner=${owner} ${q.skill ? sql`and skill=${q.skill}` : sql``} order by started desc,id ${limit(q)}`,
    ),
);
const { receipt } = c;
route(
  "GET",
  "practice/:id",
  sessionId,
  empty,
  c.practiceDetail,
  async ({ owner, p }) => {
    const session = practice.parse(
      JSON.parse(JSON.stringify(await one(sql`${history} where p.id=${p.id} and owner=${owner}`))),
    );
    const content = ["reading", "listening"].includes(session.skill)
      ? await sections(
          session.v,
          session.selection.map((x) => x.id),
        )
      : await rows(
          sql`select a.id,b.body,a.cue,a.questions,a.area,a.asset,a.page from selections i join prompts a on i.entity=a.id and i.v=a.v join canonical b on b.id=a.canonical_id and b.v=a.v where i.session_id=${p.id} order by i.ordinal`,
        );
    // Exam answers and keys are released by the exam itself, when the whole exam is finished.
    const [submission] = session.exam ? [] : await rows(sql`select * from submissions where session_id=${p.id}`);
    return { ...session, content, submission: submission ?? null };
  },
);
route(
  "POST",
  "practice/:id/abandon",
  sessionId,
  empty,
  z.object({ status: z.literal("abandoned") }),
  async ({ p, owner }) => {
    await refuseExam(p.id);
    return one(
      sql`update practices set status='abandoned',finished=now() where id=${p.id} and owner=${owner} and status='in_progress' returning status`,
    );
  },
);
/**
 * Save a draft or hand in a practice. `partly` is for an interview that was ended early: parts
 * without a recording stay empty, but at least one must have been recorded.
 */
export const savePractice = (owner: string, id: string, q: z.infer<typeof c.submission>, draft: boolean, partly = false) =>
  db.transaction(async (tx) => {
    const s = await one(
      sql`select *,seconds is not null and now()>started+seconds*interval '1 second' expired from practices where id=${id} and owner=${owner} for update`,
      tx,
    );
    await refuseExam(id, tx);
    if (s.status !== "in_progress" || s.expired) throw new Problem(409, "Session closed or expired");
    const selection = await rows(sql`select entity from selections where session_id=${id}`, tx);
    let words = null,
      result = null;
    if (q.kind === "written") {
      // A Speaking prompt may be answered by a recording instead of written notes.
      const recorded = new Set(
        String(s.skill) === "speaking"
          ? (await rows<{ ordinal: number }>(sql`select distinct ordinal from speech_recordings where session_id=${id}`, tx)).map((r) => r.ordinal)
          : [],
      );
      if (
        !["writing", "speaking"].includes(String(s.skill)) ||
        q.responses.length !== selection.length ||
        (!draft && (partly ? !recorded.size : q.responses.some((t, i) => !t.trim() && !recorded.has(i))))
      )
        invalid();
      words = q.responses.reduce((n, t) => n + (t.match(/\S+/gu)?.length ?? 0), 0);
    } else {
      if (!["reading", "listening"].includes(String(s.skill))) invalid();
      const target = selection[0].entity;
      const sectionFilter = sql`s.v=${s.v} and (s.id=${target} or s.test_id=${target})`;
      const items = await rows<Item>(
        sql`select i.* from sections s join blocks b on b.section_id=s.id and b.v=s.v join items i on i.group_id=b.id and i.v=b.v where ${sectionFilter} order by s.page,b.first,i.number`,
        tx,
      );
      if (
        !items.length ||
        Object.keys(q.answers).some((k) => !items.some((i) => i.id === k)) ||
        (!draft && !Object.keys(q.answers).length)
      )
        invalid();
      if (!draft) {
        const transcripts = await rows(
          sql`select id,transcript from sections s where ${sectionFilter} and transcript is not null order by page`,
          tx,
        );
        result = { ...score(items, q.answers), transcripts };
      }
    }
    if (!draft)
      await tx.execute(sql`update practices set status='completed',finished=now() where id=${id}`);
    return one(
      sql`insert into submissions(session_id,payload,words,evaluation,result) values(${id},${JSON.stringify(q)},${words},${draft ? "draft" : result ? "objective" : "unassessed"},${result ? JSON.stringify(result) : null})
  on conflict(session_id) do update set payload=excluded.payload,words=excluded.words,evaluation=excluded.evaluation,result=excluded.result,updated=now() returning *`,
      tx,
    );
  });
for (const draft of [true, false])
  route(draft ? "PUT" : "POST", `practice/:id/${draft ? "draft" : "submit"}`, sessionId, c.submission, receipt, ({ owner, p, q }) => savePractice(owner, p.id, q, draft));
