/**
 * Optional placement diagnostics (Phase 7). A diagnostic is an ordinary practice session from the
 * verified question bank, run by the existing practice engine and scored with the official key.
 * It is marked as a diagnostic so its results count as diagnostic evidence. No band is derived
 * from it. Writing and Speaking diagnostics never request AI feedback themselves: the learner
 * decides on the practice page, through the existing assessment flow and its limits.
 * See docs/phase7-diagnostic-methodology.md.
 */
import { CALIBRATION_NOTICE } from "../../../../packages/ai/assessment/writing";
import { SPEAKING_CALIBRATION_NOTICE } from "../../../../packages/ai/assessment/speaking";
import type * as L from "../../../../packages/contracts/learning";
import { db, rows, sql } from "../../../../packages/database";
import { startPractice } from "../practice";
import { Problem } from "../routes";
import { questionType, type QuestionType, typeName } from "./evidence";
import { loadCandidates, loadProfile } from "./store";

const SKILLS: L.ExamSkill[] = ["reading", "listening", "writing", "speaking"];
const LIMITS: Record<L.ExamSkill, string[]> = {
  reading: [
    "One passage from the question bank, not a full Reading test: the result is not converted to a band.",
    "Passages differ in difficulty, so compare question types within your own results rather than across learners.",
  ],
  listening: [
    "One recording, not a full Listening test: the result is not converted to a band.",
    "A single exercise covers only a few question types.",
  ],
  writing: [
    "One response shows how you handle one task on one topic.",
    "AI feedback, if you request it, gives AI estimates, not official bands.",
    CALIBRATION_NOTICE,
  ],
  speaking: [
    "One answer shows how you handle one part on one topic.",
    "Pronunciation is only judged when a reviewer actually hears your recording, never from a transcript.",
    SPEAKING_CALIBRATION_NOTICE,
  ],
};

async function aiFlags(owner: string) {
  const { preferences } = await import("../assessments");
  const p = await preferences(owner);
  return { writing: p.enabled, speakingAudio: p.speakingAudio };
}

async function sync(owner: string) {
  await db.execute(sql`update learning_diagnostics d set status=case p.status when 'completed' then 'completed' when 'abandoned' then 'abandoned' else d.status end,
    finished=p.finished from practices p where p.id=d.practice_id and d.owner=${owner} and p.owner=${owner} and d.status='in_progress' and p.status<>'in_progress'`);
}

async function titleOf(v: string, entity: string) {
  const [r] = await rows<{ title: string }>(sql`
    select coalesce((select s.area || case when s.audio is null then ' passage' else ' exercise' end from sections s where s.v=${v} and s.id=${entity}),
      (select p.area || ': ' || left(coalesce(p.cue, p.topic, b.body), 80) from prompts p join canonical b on b.v=p.v and b.id=p.canonical_id where p.v=${v} and p.id=${entity}),
      (select area || ' practice test' from papers where v=${v} and id=${entity}), 'Practice') title`);
  return r.title;
}

export async function diagnosticsFor(owner: string, v: string): Promise<L.Diagnostics> {
  await sync(owner);
  const profile = await loadProfile(owner);
  const [candidates, ai, seen] = await Promise.all([
    loadCandidates(owner, v, profile.module),
    aiFlags(owner),
    rows<{ entity: string }>(sql`select distinct s.entity from practices p join selections s on s.session_id=p.id where p.owner=${owner}`),
  ]);
  const exposed = new Set(seen.map((s) => s.entity));
  const reusable = await rows<{ skill: L.ExamSkill; id: string; entity: string; at: string; assessment: string | null }>(sql`
    select p.skill, p.id, s.entity, p.finished::text at,
      (select j.status from submission_revisions r join assessment_jobs j on j.revision_id=r.id where r.session_id=p.id and j.owner=${owner} order by j.created desc limit 1) assessment
    from practices p join selections s on s.session_id=p.id and s.ordinal=0
    where p.owner=${owner} and p.status='completed' and p.finished>now()-interval '90 days'
      and not exists(select from learning_diagnostics d where d.practice_id=p.id)
    order by p.finished desc limit 40`);
  const options: L.DiagnosticOption[] = [];
  for (const skill of SKILLS) {
    const pool = candidates.filter((c) => c.skill === skill && !c.paper && !exposed.has(c.id) && (skill !== "writing" || c.task === 2) && (skill !== "speaking" || c.task === 2));
    const variety = (types: QuestionType[]) => new Set(types.filter((t) => t !== "other")).size;
    const item = [...pool].sort((a, b) => variety(b.types) - variety(a.types) || a.id.localeCompare(b.id))[0] ?? null;
    const why = {
      reading: "One passage with several question types, scored with its official answer key. It shows which question types to practise; it is not a test score.",
      listening: "One recording with its questions, scored with the official key. Audio plays as in ordinary practice; answers and the transcript appear only after you submit.",
      writing: ai.writing
        ? "One Task 2 response. After submitting you can choose to request AI feedback, as with any Writing practice (Estimated assessment time: 5–15 minutes)."
        : "One Task 2 response, saved for your own review. AI feedback is not available for your account, so the diagnostic records only that you completed it.",
      speaking: ai.speakingAudio
        ? "One Part 2 answer. Recording is optional and no microphone is needed to use the rest of Atlas; recorded answers can get AI feedback if you ask."
        : "One Part 2 answer, with notes. Recorded assessment is not available for your account, so this diagnostic records only that you practised.",
    }[skill];
    options.push({
      skill,
      available: Boolean(item),
      why: item ? why : "Every suitable item has already been practised. Your earlier results already count as evidence.",
      minutes: item?.minutes ?? 0,
      item: item ? { id: item.id, title: item.title, detail: item.types.length ? item.types.filter((t) => t !== "other").map((t) => typeName[t]).join(", ") : item.detail } : null,
      reusable: (await Promise.all(reusable.filter((r) => r.skill === skill).slice(0, 4).map(async (r) => ({ practiceId: r.id, title: await titleOf(v, r.entity), at: r.at, assessment: r.assessment })))),
    });
  }
  const list = await rows<{ id: string }>(sql`select id from learning_diagnostics where owner=${owner} order by started desc limit 20`);
  return { options, results: await Promise.all(list.map((d) => resultOf(owner, v, d.id))) };
}

async function resultOf(owner: string, v: string, id: string): Promise<L.DiagnosticResult> {
  const [d] = await rows<{ id: string; skill: L.ExamSkill; status: L.DiagnosticResult["status"]; reused: boolean; practice_id: string; started: string; finished: string | null; entity: string; pv: string }>(sql`
    select d.id, d.skill, d.status, d.reused, d.practice_id, d.started::text, d.finished::text, s.entity, p.v pv
    from learning_diagnostics d join practices p on p.id=d.practice_id join selections s on s.session_id=p.id and s.ordinal=0 where d.id=${id} and d.owner=${owner} and p.owner=${owner}`);
  if (!d) throw new Problem(404, "Not found");
  const base = { id: d.id, skill: d.skill, status: d.status, reused: d.reused, practiceId: d.practice_id, started: d.started, finished: d.finished, title: await titleOf(d.pv || v, d.entity), limitations: LIMITS[d.skill] };
  if (d.skill === "reading" || d.skill === "listening") {
    const items = await rows<{ kind: string | null; correct: boolean }>(sql`
      select b.kind, (x->>'correct')::boolean correct from submissions sub cross join lateral jsonb_array_elements(sub.result->'details') x
      join practices p on p.id=sub.session_id left join items i on i.v=p.v and i.id=x->>'id' left join blocks b on b.v=i.v and b.id=i.group_id
      where sub.session_id=${d.practice_id} and p.owner=${owner} and sub.result is not null`);
    if (!items.length) return { ...base, scored: null, assessment: null, findings: d.status === "completed" ? [] : ["Finish and submit the exercise to see your results."] };
    const byType = new Map<QuestionType, { correct: number; total: number }>();
    for (const i of items) {
      const t = questionType(i.kind);
      const e = byType.get(t) ?? { correct: 0, total: 0 };
      e.total++;
      if (i.correct) e.correct++;
      byType.set(t, e);
    }
    const findings: string[] = [];
    for (const [t, e] of byType) {
      if (e.total >= 2 && e.correct / e.total < 0.5) findings.push(`${typeName[t]}: ${e.correct} of ${e.total} correct. A type to practise.`);
      else if (e.total >= 3 && e.correct === e.total) findings.push(`${typeName[t]}: all ${e.total} correct.`);
    }
    if (!findings.length) findings.push("No single question type stands out yet; more practice will show a clearer picture.");
    return {
      ...base,
      scored: { correct: items.filter((i) => i.correct).length, total: items.length, byType: [...byType].map(([t, e]) => ({ type: typeName[t], ...e })) },
      assessment: null,
      findings,
    };
  }
  const [job] = await rows<{ id: string; status: string; criteria: { name?: string; criterion: string; band: number | null }[] | null }>(sql`
    select j.id, j.status, j.result->'criteria' criteria from submission_revisions r join assessment_jobs j on j.revision_id=r.id
    where r.session_id=${d.practice_id} and r.owner=${owner} and j.owner=${owner} order by j.created desc limit 1`);
  const done = job && ["completed", "completed_with_uncertainty", "partially_completed"].includes(job.status);
  const findings =
    d.status !== "completed"
      ? ["Finish and submit your response first."]
      : !job
        ? ["Completed. You can request AI feedback from the practice page if you want an estimate; it is optional."]
        : !done
          ? [job.status === "failed" ? "The AI feedback could not be completed. You can retry it from the assessment page; nothing was guessed." : "AI feedback is in progress. You can keep studying; the plan updates when it is ready."]
          : [];
  const criteria = done && Array.isArray(job.criteria) ? job.criteria.map((x) => ({ name: x.name ?? x.criterion, band: typeof x.band === "number" ? x.band : null })) : [];
  if (done && criteria.length) {
    const known = criteria.filter((x) => x.band !== null) as { name: string; band: number }[];
    const low = [...known].sort((a, b) => a.band - b.band)[0];
    if (low && known.some((x) => x.band - low.band >= 1)) findings.push(`${low.name} is your lowest criterion in this AI estimate; the plan uses it as a starting focus.`);
    else findings.push("Your criteria are close together in this AI estimate; the plan keeps practice balanced.");
    if (d.skill === "speaking" && criteria.find((x) => x.name.toLowerCase().includes("pronunciation"))?.band === null)
      findings.push("Pronunciation was not assessed because no reviewer heard the recording.");
  }
  return {
    ...base,
    scored: null,
    assessment: job ? { id: job.id, status: job.status, criteria, notice: d.skill === "writing" ? CALIBRATION_NOTICE : SPEAKING_CALIBRATION_NOTICE } : null,
    findings,
  };
}

export async function startDiagnostic(owner: string, v: string, q: { skill: L.ExamSkill; reuse?: string }): Promise<L.DiagnosticResult> {
  await sync(owner);
  const [open] = await rows<{ id: string }>(sql`select id from learning_diagnostics where owner=${owner} and skill=${q.skill} and status='in_progress'`);
  if (open && !q.reuse) return resultOf(owner, v, open.id);
  if (q.reuse) {
    // The learner chose to count earlier work. Only their own completed session of that skill.
    const [p] = await rows<{ id: string }>(sql`select id from practices where id=${q.reuse} and owner=${owner} and skill=${q.skill} and status='completed'`);
    if (!p) throw new Problem(404, "Not found");
    const [row] = await rows<{ id: string }>(sql`insert into learning_diagnostics(owner, skill, practice_id, reused, status, finished)
      select ${owner}, ${q.skill}, id, true, 'completed', finished from practices where id=${p.id}
      on conflict(owner, practice_id) do update set reused=learning_diagnostics.reused returning id`);
    return resultOf(owner, v, row.id);
  }
  const options = await diagnosticsFor(owner, v);
  const option = options.options.find((o) => o.skill === q.skill);
  if (!option?.item) throw new Problem(409, "No diagnostic item is available for this skill right now");
  const session = await startPractice(owner, v, { skill: q.skill, selection: [{ id: option.item.id }] });
  const [row] = await rows<{ id: string }>(sql`insert into learning_diagnostics(owner, skill, practice_id) values(${owner}, ${q.skill}, ${session.id}) returning id`);
  return resultOf(owner, v, row.id);
}
