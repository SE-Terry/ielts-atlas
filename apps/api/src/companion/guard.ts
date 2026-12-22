import { type Connection, rows, sql } from "../../../../packages/database";
import { Problem } from "../routes";

export type Sitting = "waiting" | "section" | "break";
/**
 * Has this learner an open examination under test conditions? The rule is that of `assertTutorAccess`
 * in Phase 10B: prepared or begun closes the companion, until it is finished or cancelled. Read from the
 * database on every request, so another conversation, tab or device changes nothing.
 */
export async function sitting(owner: string, tx?: Connection): Promise<Sitting | null> {
  const [r] = await rows<{ status: string; section: boolean }>(
    sql`select e.status, exists(select 1 from exam_components x where x.exam_id = e.id and x.status = 'in_progress' and x.deadline > now()) section
      from exams e where e.owner = ${owner} and e.tier = 'exam' and e.status in ('ready','in_progress') order by section desc, (e.status = 'in_progress') desc limit 1`,
    tx,
  );
  return r ? (r.section ? "section" : r.status === "ready" ? "waiting" : "break") : null;
}

const WHY: Record<Sitting, string> = {
  waiting: "is closed because a mock exam is ready for you. Take the exam, or cancel it in Exams, to open this again.",
  section: "is closed while a section of your mock exam is running. It opens again when the exam is finished.",
  break: "is closed until your mock exam is finished. Take the next section, or end the exam.",
};
/** Every companion route calls this: asking, reading, streaming, coaching and the practice examiner. */
export async function refuseDuringExam(owner: string, what = "The tutor", tx?: Connection) {
  const state = await sitting(owner, tx);
  if (state) throw new Problem(409, `${what} ${WHY[state]}`);
}
