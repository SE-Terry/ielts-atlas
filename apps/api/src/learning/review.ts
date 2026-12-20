/**
 * Weekly review and readiness (Phase 7). Both are built only from the learner's own records. No
 * combined band, no probability of reaching a target, no streaks. Missed days are never counted
 * against the learner.
 */
import { CALIBRATION_NOTICE } from "../../../../packages/ai/assessment/writing";
import { SPEAKING_CALIBRATION_NOTICE } from "../../../../packages/ai/assessment/speaking";
import type * as L from "../../../../packages/contracts/learning";
import { rows, sql } from "../../../../packages/database";
import { addDays, daysBetween, weekday } from "./engine";
import { questionType, type QuestionType, typeName } from "./evidence";
import { getPlan, loadCandidates, loadEvidence } from "./store";

const NAME: Record<string, string> = { reading: "Reading", listening: "Listening", writing: "Writing", speaking: "Speaking", language: "Vocabulary and grammar" };
const DONE = "('completed','completed_with_uncertainty','partially_completed')";

export async function weeklyReviewFor(owner: string, _v: string, profile: L.LearningProfile, start: string): Promise<L.WeeklyReview> {
  const tz = profile.timezone ?? "UTC";
  const end = addDays(start, 6);
  const inWeek = (col: string) => sql`(${sql.raw(col)} at time zone ${tz})::date between ${start}::date and ${end}::date`;
  const sessions = await rows<{ skill: L.ExamSkill; n: number; minutes: number; correct: number; total: number }>(sql`
    select p.skill, count(*)::int n, coalesce(sum(least(extract(epoch from p.finished-p.started)/60, 180)),0)::int minutes,
      coalesce(sum((s.result->>'raw')::int),0)::int correct, coalesce(sum((s.result->>'maximum')::int),0)::int total
    from practices p left join submissions s on s.session_id=p.id where p.owner=${owner} and p.status='completed' and ${inWeek("p.finished")} group by p.skill`);
  const activeDays = await rows<{ day: string }>(sql`
    select distinct d as day from (
      select to_char((finished at time zone ${tz})::date,'YYYY-MM-DD') d from practices where owner=${owner} and status='completed' and ${inWeek("finished")}
      union all select to_char((reviewed at time zone ${tz})::date,'YYYY-MM-DD') from reviews where owner=${owner} and ${inWeek("reviewed")}
      union all select to_char((a.created at time zone ${tz})::date,'YYYY-MM-DD') from wb_attempts a join wb_sessions s on s.id=a.session_id where s.owner=${owner} and ${inWeek("a.created")}) x`);
  const [planned] = await rows<{ total: number; completed: number; skipped: number; open: number }>(sql`
    select count(*) filter(where required)::int total, count(*) filter(where status='completed')::int completed,
      count(*) filter(where status='skipped')::int skipped, count(*) filter(where required and status in ('planned','in_progress'))::int open
    from learning_activities where owner=${owner} and day between ${start}::date and ${end}::date and status not in ('replaced','deferred','withdrawn')`);
  const [vocab] = await rows<{ reviews: number; recalled: number; added: number }>(sql`
    select count(*)::int reviews, count(*) filter(where grade>1)::int recalled,
      (select count(*)::int from (select entry, min(reviewed) first from reviews where owner=${owner} group by entry) f where ${inWeek("f.first")}) added
    from reviews where owner=${owner} and ${inWeek("reviewed")}`);
  const [wb] = await rows<{ attempts: number; correct: number }>(sql`
    select count(*)::int attempts, count(*) filter(where a.correct)::int correct from wb_attempts a join wb_sessions s on s.id=a.session_id where s.owner=${owner} and ${inWeek("a.created")}`);
  const [{ lessons }] = await rows<{ lessons: number }>(sql`select count(*)::int lessons from learning_activities where owner=${owner} and kind='course_lesson' and status='completed' and ${inWeek("completed")}`);
  const assessments = await rows<{ id: string; skill: string; at: string; estimate: number | null; status: string; annotations: string[] | null }>(sql`
    select id, skill, created::text at, coalesce((result->>'estimatedTaskBand')::numeric, (result->>'practiceBand')::numeric)::float estimate, status,
      (select array_agg(a->>'category') from jsonb_array_elements(case when jsonb_typeof(result->'annotations')='array' then result->'annotations' else '[]' end) a) annotations
    from assessment_jobs where owner=${owner} and ${inWeek("created")} order by created`);
  const items = await rows<{ skill: string; kind: string | null; correct: boolean }>(sql`
    select p.skill, b.kind, (x->>'correct')::boolean correct from practices p join submissions sub on sub.session_id=p.id
    cross join lateral jsonb_array_elements(sub.result->'details') x left join items i on i.v=p.v and i.id=x->>'id' left join blocks b on b.v=i.v and b.id=i.group_id
    where p.owner=${owner} and p.status='completed' and sub.result is not null and ${inWeek("p.finished")}`);
  const byType = new Map<string, { skill: string; type: QuestionType; correct: number; total: number }>();
  for (const i of items) {
    const t = questionType(i.kind);
    if (t === "other") continue;
    const key = `${i.skill}:${t}`;
    const e = byType.get(key) ?? { skill: i.skill, type: t, correct: 0, total: 0 };
    e.total++;
    if (i.correct) e.correct++;
    byType.set(key, e);
  }
  const mistakes: L.WeeklyReview["mistakes"] = [];
  const strengths: L.WeeklyReview["strengths"] = [];
  for (const e of byType.values()) {
    const label = `${NAME[e.skill]}: ${typeName[e.type].toLowerCase()}`;
    if (e.total - e.correct >= 3 && e.correct / e.total < 0.6) mistakes.push({ label, detail: `${e.correct} of ${e.total} correct this week` });
    else if (e.total >= 5 && e.correct / e.total >= 0.8) strengths.push({ label, detail: `${e.correct} of ${e.total} correct this week` });
  }
  const cats = new Map<string, number>();
  for (const a of assessments) for (const c of new Set(a.annotations ?? [])) cats.set(c, (cats.get(c) ?? 0) + 1);
  for (const [cat, n] of cats) if (n >= 2) mistakes.push({ label: `Writing: ${cat}`, detail: `Noted in ${n} AI reports this week` });
  if (vocab.reviews >= 20 && vocab.recalled / vocab.reviews >= 0.85) strengths.push({ label: "Vocabulary recall", detail: `${vocab.recalled} of ${vocab.reviews} reviews recalled` });
  const plan = await getPlan(owner);
  const focus: L.WeeklyReview["focus"] = plan
    ? plan.state.priorities.slice(0, 2).map((p) => ({ skill: p.skill, text: p.reason.text }))
    : (await loadEvidence(owner, profile)).competencies
        .filter((c) => c.state === "needs_work")
        .slice(0, 2)
        .map((c) => ({ skill: c.skill, text: `${c.name}: ${c.note}` }));
  const minutes = sessions.reduce((n, s) => n + s.minutes, 0);
  const count = sessions.reduce((n, s) => n + s.n, 0);
  const summary: string[] = [];
  if (!count && !vocab.reviews && !wb.attempts) summary.push("No study was recorded this week. That is fine: your plan carries on from today.");
  else {
    summary.push(`You studied on ${activeDays.length} ${activeDays.length === 1 ? "day" : "days"}${count ? `, completing ${count} practice ${count === 1 ? "session" : "sessions"}` : ""}.`);
    if (planned.total) summary.push(`${planned.completed} of ${planned.total} planned activities done${planned.skipped ? `, ${planned.skipped} skipped by choice` : ""}.`);
    if (vocab.reviews) summary.push(`${vocab.reviews} vocabulary reviews, ${vocab.recalled} recalled.`);
    if (minutes) summary.push(`About ${minutes} minutes in practice sessions (reviews and Workbook exercises are not timed).`);
  }
  return {
    start,
    end,
    minutes,
    days: activeDays.length,
    planned,
    sessions: sessions.map((s) => ({ skill: s.skill, completed: s.n, correct: s.correct, total: s.total })),
    vocabulary: vocab,
    workbook: { attempts: wb.attempts, correct: wb.correct, lessons },
    assessments: assessments.map(({ annotations: _, ...a }) => a),
    mistakes,
    strengths,
    focus,
    summary,
  };
}

export async function readinessFor(owner: string, v: string, profile: L.LearningProfile): Promise<L.Readiness> {
  const tz = profile.timezone ?? "UTC";
  const evidence = await loadEvidence(owner, profile);
  const candidates = await loadCandidates(owner, v, profile.module);
  const counts = await rows<{ skill: L.ExamSkill; n: number; last: string }>(sql`select skill, count(*)::int n, max(finished)::text last from practices where owner=${owner} and status='completed' group by skill`);
  const seenTasks = await rows<{ skill: string; part: number }>(sql`select distinct p.skill, pr.part from practices p join selections s on s.session_id=p.id join prompts pr on pr.v=s.v and pr.id=s.entity where p.owner=${owner} and p.status='completed'`);
  const answered = await rows<{ skill: string; kind: string | null }>(sql`
    select distinct p.skill, b.kind from practices p join submissions sub on sub.session_id=p.id cross join lateral jsonb_array_elements(sub.result->'details') x
    left join items i on i.v=p.v and i.id=x->>'id' left join blocks b on b.v=i.v and b.id=i.group_id where p.owner=${owner} and p.status='completed' and sub.result is not null`);
  const estimates = await rows<{ id: string; skill: string; at: string; band: number | null; reviewers: string[] | null }>(sql`
    select distinct on (skill) id, skill, coalesce(finished,updated)::text at, coalesce((result->>'estimatedTaskBand')::numeric,(result->>'practiceBand')::numeric)::float band,
      (select array_agg(x) from jsonb_array_elements_text(case when jsonb_typeof(result->'reviewers')='array' then result->'reviewers' else '[]' end) x) reviewers
    from assessment_jobs where owner=${owner} and status in ${sql.raw(DONE)} and result is not null order by skill, created desc`);
  const skills: L.Readiness["skills"] = (["reading", "listening", "writing", "speaking"] as const).map((skill) => {
    const c = counts.find((x) => x.skill === skill);
    const comps = evidence.competencies.filter((x) => x.skill === skill);
    const settled = comps.filter((x) => x.state !== "insufficient");
    const level: L.Readiness["skills"][number]["evidence"] = !c ? "none" : c.n < 3 || !settled.length ? "limited" : c.n >= 10 && settled.some((x) => x.confidence === "high" || x.confidence === "moderate") ? "substantial" : "some";
    let typesSeen: string[] = [];
    let typesUnseen: string[] = [];
    const gaps: string[] = [];
    if (skill === "reading" || skill === "listening") {
      const available = new Set(candidates.filter((x) => x.skill === skill).flatMap((x) => x.types).filter((t) => t !== "other"));
      const seen = new Set(answered.filter((a) => a.skill === skill).map((a) => questionType(a.kind)).filter((t) => t !== "other"));
      typesSeen = [...seen].map((t) => typeName[t]);
      typesUnseen = [...available].filter((t) => !seen.has(t)).map((t) => typeName[t]);
      if (typesUnseen.length) gaps.push(`Not yet practised: ${typesUnseen.join(", ").toLowerCase()}.`);
    } else {
      const parts = skill === "writing" ? [1, 2] : [1, 2, 3];
      const seen = new Set(seenTasks.filter((t) => t.skill === skill).map((t) => t.part));
      const label = (n: number) => (skill === "writing" ? `Task ${n}` : `Part ${n}`);
      typesSeen = parts.filter((n) => seen.has(n)).map(label);
      typesUnseen = parts.filter((n) => !seen.has(n)).map(label);
      if (typesUnseen.length) gaps.push(`No completed practice yet for ${typesUnseen.join(" and ")}.`);
      for (const x of comps.filter((x) => x.state === "insufficient" && x.confidence === "none")) gaps.push(`${x.name}: ${x.note}`);
    }
    for (const x of comps.filter((x) => x.state === "needs_work")) gaps.push(`${x.name} needs work (${x.confidence} confidence).`);
    const e = estimates.find((x) => x.skill === skill);
    return {
      skill,
      sessions: c?.n ?? 0,
      recent: c?.last ?? null,
      evidence: level,
      typesSeen,
      typesUnseen,
      estimate:
        e && e.band !== null && (skill === "writing" || skill === "speaking")
          ? { band: e.band, at: e.at, source: `AI estimate${e.reviewers?.length ? ` (${e.reviewers.join(" and ")})` : ""}`, notice: skill === "writing" ? CALIBRATION_NOTICE : SPEAKING_CALIBRATION_NOTICE }
          : null,
      gaps,
    };
  });
  const [{ days28 }] = await rows<{ days28: number }>(sql`select count(distinct d)::int days28 from (
    select (finished at time zone ${tz})::date d from practices where owner=${owner} and status='completed' and finished>now()-interval '28 days'
    union all select (reviewed at time zone ${tz})::date from reviews where owner=${owner} and reviewed>now()-interval '28 days') x`);
  const [vocab] = await rows<{ cards: number; due: number; reviews28: number }>(sql`select count(*)::int cards, count(*) filter(where not suspended and due<=now())::int due,
    (select count(*)::int from reviews where owner=${owner} and reviewed>now()-interval '28 days') reviews28 from cards where owner=${owner}`);
  const perWeek = profile.days.length || 7;
  const daysToExam = profile.daysToExam;
  const gaps = skills.filter((s) => s.evidence === "none").map((s) => `${NAME[s.skill]}: no completed practice yet.`);
  return {
    daysToExam,
    studyMinutesAhead: daysToExam !== null ? Math.round((daysToExam * perWeek) / 7) * (profile.minutes ?? 30) : null,
    official: profile.official,
    level: profile.level,
    skills,
    consistency: { studyDays28: days28, plannedDays28: Math.round((28 * perWeek) / 7) },
    vocabulary: vocab,
    gaps,
    notes: [
      "Readiness shows what you have practised and how much evidence there is. It does not predict your exam result.",
      "Exercise scores, AI estimates and official results are shown separately because they are not comparable.",
      ...(profile.official ? [] : ["No official result entered. You can add one in Learning settings if you have it."]),
    ],
  };
}

export { daysBetween, weekday };
