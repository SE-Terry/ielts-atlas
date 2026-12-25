import { type Connection, rows, sql } from "../database";
import { onPublishedImport } from "./edition";

/**
 * Records the tutor must not quote to this learner yet:
 * 1. Textbook exercises the learner has not submitted an attempt for.
 * 2. Examiner-marked scripts for any writing prompt open in one of their active exams.
 * 3. Reading & Listening item explanations (`items.id`) for any section/paper the learner has
 *    not completed in a submitted session, OR that is currently open in an active exam.
 *
 * Enforces post-submission visibility and strict examination security so answers, explanations,
 * and transcripts cannot leak through canonical IDs, keyword search, or direct record lookups.
 */
export async function protectedRecords(owner: string, c?: Connection): Promise<string[]> {
  const found = await rows<{ id: string }>(
    sql`select e.id from wb_textbook_exercises e where not exists (select 1 from wb_exercise_attempts a where a.exercise_id = e.id and a.owner = ${owner})
        union
        select s.id from scripts s join publication p on p.v = s.v
          join (select t->>'id' id from exams x, jsonb_array_elements(x.composition->'components') k, jsonb_array_elements(coalesce(k->'tasks', '[]'::jsonb)) t
                where x.owner = ${owner} and x.status in ('ready','in_progress')) o on true
          join prompts mine on mine.v = p.v and mine.id = o.id
          join prompts asked on asked.v = p.v and asked.id = s.question_id and asked.canonical_id = mine.canonical_id
        union
        select i.id
          from items i
          join publication p on p.v = i.v
          join blocks b on b.v = i.v and b.id = i.group_id
          join sections sec on sec.v = i.v and sec.id = b.section_id
         where not exists (
           select 1 from practices pr
           join selections sel on sel.session_id = pr.id and sel.v = pr.v
           join submissions done on done.session_id = pr.id and done.result is not null
           where pr.owner = ${owner} and pr.status = 'completed' and ${onPublishedImport(sql`pr.v`)}
             and not exists (select 1 from exam_components xc join exams xe on xe.id = xc.exam_id where xc.practice_id = pr.id and xe.status in ('ready','in_progress'))
             and (sel.entity = sec.id or (sec.test_id is not null and sel.entity = sec.test_id))
         )
         or exists (
           select 1 from exams x, jsonb_array_elements(x.composition->'components') k
           where x.owner = ${owner} and x.status in ('ready','in_progress')
             and (
               (k->>'paper' is not null and (k->>'paper' = sec.id or k->>'paper' = sec.test_id))
               or exists (
                 select 1 from jsonb_array_elements(coalesce(k->'sections', '[]'::jsonb)) sx
                 where sx->>'id' = sec.id
               )
             )
         )`,
    c,
  );
  return found.map((r) => r.id);
}
