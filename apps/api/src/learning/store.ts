/**
 * Phase 7 data access. Every query is filtered by the session's owner. Evidence is read from the
 * authoritative tables (practices, submissions, assessment_jobs, wb_*, cards, reviews); the only
 * rows Phase 7 writes are learning_* rows. Loads are bounded (time windows and limits) so opening
 * the dashboard never scans the whole catalogue.
 */
import { createHash } from "node:crypto";
import * as c from "../../../../packages/contracts";
import type * as L from "../../../../packages/contracts/learning";
import { type Connection, db, rows, sql } from "../../../../packages/database";
import { activities as courseActivities, type Package } from "../course-package";
import { Problem } from "../routes";
import { buildEvidence, CRITERIA, OBJECTIVE_COMPETENCIES, type ObjectiveRecord, questionType, type ReportRecord } from "./evidence";
import { modes } from "../exams/modes";
import { addDays, type Candidate, type CourseState, DEFAULT_MINUTES, type EngineInput, type EngineOutput, type Locked, plan, type PlanItem, SKILLS } from "./engine";
import type { BookInfo } from "./programmes";

export const HORIZON = 7;
const OPEN_ASSESSMENT = ["completed", "completed_with_uncertainty", "partially_completed"];

/** Browsers still give some time zones their old names, which the database does not know. */
const RENAMED: Record<string, string> = {
  "Africa/Asmera": "Africa/Asmara",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Catamarca": "America/Argentina/Catamarca",
  "America/Cordoba": "America/Argentina/Cordoba",
  "America/Godthab": "America/Nuuk",
  "America/Indianapolis": "America/Indiana/Indianapolis",
  "America/Jujuy": "America/Argentina/Jujuy",
  "America/Louisville": "America/Kentucky/Louisville",
  "America/Mendoza": "America/Argentina/Mendoza",
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Europe/Kiev": "Europe/Kyiv",
  "Pacific/Enderbury": "Pacific/Kanton",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Truk": "Pacific/Chuuk",
};
export const zoneName = (zone: string) => RENAMED[zone] ?? zone;

export function todayIn(tz: string | null | undefined, now = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/* ------------------------------------------------------------------ profile */

type ProfileRow = {
  preferences: c.Preferences | null;
  objective: L.LearningFields["objective"];
  level: L.LearningFields["level"];
  official: L.LearningFields["official"];
  skill_targets: L.LearningFields["skillTargets"] | null;
  exam_plan: L.LearningFields["examPlan"];
  days: number[] | null;
  minutes: number | null;
  session_minutes: number | null;
  unavailable: string[] | null;
  style: L.LearningFields["style"];
  emphasis: L.LearningFields["emphasis"];
  focus: L.ExamSkill[] | null;
  series: L.LearningFields["series"] | null;
  starting_resource: string | null;
  onboarding_status: L.LearningFields["onboarding"]["status"] | null;
  onboarding_step: number | null;
};

export async function loadProfile(owner: string, tx: Connection = db): Promise<L.LearningProfile> {
  const [r] = await rows<ProfileRow>(
    sql`select p.preferences, l.objective, l.level, l.official, l.skill_targets, l.exam_plan, l.days, l.minutes, l.session_minutes,
    (select array_agg(to_char(d,'YYYY-MM-DD') order by d) from unnest(l.unavailable) d) unavailable, l.style, l.emphasis, l.focus, l.series,
    l.starting_resource, l.onboarding_status, l.onboarding_step
    from "user" u left join profiles p on p.owner=u.id left join learning_profiles l on l.owner=u.id where u.id=${owner}`,
    tx,
  );
  if (!r) throw new Problem(404, "Not found");
  const pref = r.preferences ?? {};
  const today = todayIn(pref.timezone);
  const days = pref.exam ? Math.round((Date.parse(`${pref.exam}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : null;
  // Existing learners keep their settings: a daily goal or preferred skills set before Phase 7 count as answers.
  return {
    module: pref.module ?? null,
    target: pref.target ?? null,
    exam: pref.exam ?? null,
    timezone: pref.timezone ? zoneName(pref.timezone) : null,
    daysToExam: days !== null && days >= 0 ? days : null,
    objective: r.objective ?? null,
    level: r.level ?? null,
    official: r.official ?? null,
    skillTargets: r.skill_targets ?? {},
    examPlan: r.exam_plan ?? (pref.exam ? "booked" : null),
    days: r.days ?? [],
    minutes: r.minutes ?? null,
    sessionMinutes: r.session_minutes ?? null,
    unavailable: r.unavailable ?? [],
    style: r.style ?? null,
    emphasis: r.emphasis ?? null,
    focus: r.focus ?? (pref.skills ?? []),
    series: r.series ?? "auto",
    startingResource: r.starting_resource ?? null,
    onboarding: { status: r.onboarding_status ?? "not_started", step: r.onboarding_step ?? 0 },
  };
}

/** Material fields: changing one of these revises the future plan. */
export const MATERIAL: (keyof L.LearningProfileUpdate)[] = ["module", "target", "exam", "objective", "level", "official", "days", "minutes", "unavailable", "style", "emphasis", "focus", "series", "startingResource", "skillTargets"];

export async function saveProfile(owner: string, q: L.LearningProfileUpdate) {
  return db.transaction(async (tx) => {
    const before = await loadProfile(owner, tx);
    // Shared settings live in profiles.preferences; merge, never replace the learner's other preferences.
    const shared: Partial<c.Preferences> = {};
    for (const k of ["module", "target", "exam"] as const) if (k in q) (shared as Record<string, unknown>)[k] = q[k] ?? undefined;
    if (Object.keys(shared).length) {
      const [row] = await rows<{ preferences: c.Preferences }>(sql`select preferences from profiles where owner=${owner} for update`, tx);
      const merged: Record<string, unknown> = { ...(row?.preferences ?? {}) };
      for (const [k, v] of Object.entries(shared)) if (v === undefined) delete merged[k];
      else merged[k] = v;
      const checked = c.preferences.parse(merged);
      await tx.execute(sql`insert into profiles values(${owner},${JSON.stringify(checked)}) on conflict(owner) do update set preferences=excluded.preferences`);
    }
    const next = { ...before, ...q };
    const focus = q.focus ?? before.focus;
    await tx.execute(sql`insert into learning_profiles(owner, objective, level, official, skill_targets, exam_plan, days, minutes, session_minutes, unavailable,
      style, emphasis, focus, series, starting_resource, onboarding_status, onboarding_step, updated)
      values(${owner}, ${next.objective}, ${next.level}, ${next.official ? JSON.stringify(next.official) : null}, ${JSON.stringify(next.skillTargets)}, ${next.examPlan},
      ${`{${next.days.join(",")}}`}::smallint[], ${next.minutes}, ${next.sessionMinutes}, ${`{${next.unavailable.join(",")}}`}::date[], ${next.style}, ${next.emphasis},
      ${`{${focus.join(",")}}`}::text[], ${next.series}, ${next.startingResource}, ${next.onboarding.status}, ${next.onboarding.step}, now())
      on conflict(owner) do update set objective=excluded.objective, level=excluded.level, official=excluded.official, skill_targets=excluded.skill_targets,
      exam_plan=excluded.exam_plan, days=excluded.days, minutes=excluded.minutes, session_minutes=excluded.session_minutes, unavailable=excluded.unavailable,
      style=excluded.style, emphasis=excluded.emphasis, focus=excluded.focus, series=excluded.series, starting_resource=excluded.starting_resource,
      onboarding_status=excluded.onboarding_status, onboarding_step=excluded.onboarding_step, updated=now()`);
    const after = await loadProfile(owner, tx);
    return { before, after, changes: describeChanges(before, after) };
  });
}

const show = (v: unknown) => (v === null || v === undefined || (Array.isArray(v) && !v.length) ? "not set" : Array.isArray(v) ? v.join(", ") : String(v));
const DAY_NAMES = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function describeChanges(a: L.LearningProfile, b: L.LearningProfile): string[] {
  const out: string[] = [];
  if (a.target !== b.target) out.push(`Target band changed from ${show(a.target)} to ${show(b.target)}.`);
  if (a.exam !== b.exam) out.push(`Exam date changed from ${show(a.exam)} to ${show(b.exam)}.`);
  if (a.module !== b.module) out.push(`Module changed from ${show(a.module)} to ${show(b.module)}.`);
  if (a.minutes !== b.minutes) out.push(`Study time changed from ${show(a.minutes)} to ${show(b.minutes)} minutes a day.`);
  if (a.days.join() !== b.days.join()) out.push(`Study days changed to ${b.days.length ? b.days.map((d) => DAY_NAMES[d]).join(", ") : "every day"}.`);
  if (a.focus.join() !== b.focus.join()) out.push(`Focus skills changed to ${show(b.focus)}.`);
  if (a.style !== b.style) out.push(`Study style changed to ${show(b.style)}.`);
  if (a.series !== b.series || a.startingResource !== b.startingResource) out.push("Preferred starting resource changed.");
  if (a.emphasis !== b.emphasis) out.push(`Emphasis changed to ${show(b.emphasis)}.`);
  if (a.level !== b.level) out.push("Your description of your level changed.");
  if (JSON.stringify(a.official) !== JSON.stringify(b.official)) out.push("Official score details changed.");
  if (a.unavailable.join() !== b.unavailable.join()) out.push("Unavailable days changed.");
  if (JSON.stringify(a.skillTargets) !== JSON.stringify(b.skillTargets)) out.push("Skill targets changed.");
  return out;
}

/* ----------------------------------------------------------------- evidence */

export async function loadEvidence(owner: string, profile: L.LearningProfile) {
  const objective = await rows<{ session: string; skill: "reading" | "listening"; at: string; entity: string; correct: boolean; kind: string | null; prior: number; diagnostic: boolean; exam: string | null }>(sql`
    select p.id session, p.skill, p.finished::text at, s.entity, (d->>'correct')::boolean correct, b.kind,
      (select count(*)::int from practices p2 join selections s2 on s2.session_id=p2.id where p2.owner=p.owner and s2.entity=s.entity and p2.status='completed' and p2.finished<p.finished) prior,
      exists(select from learning_diagnostics ld where ld.practice_id=p.id and ld.owner=p.owner) diagnostic,
      (select x.exam_id from exam_components x where x.practice_id=p.id) exam
    from practices p join selections s on s.session_id=p.id and s.ordinal=0 join submissions sub on sub.session_id=p.id
    cross join lateral jsonb_array_elements(sub.result->'details') d
    left join items i on i.v=p.v and i.id=d->>'id' left join blocks b on b.v=i.v and b.id=i.group_id
    where p.owner=${owner} and p.status='completed' and p.skill in ('reading','listening') and sub.result is not null and p.finished>now()-interval '180 days'
    order by p.finished limit 4000`);
  const bySession = new Map<string, ObjectiveRecord>();
  for (const r of objective) {
    const rec = bySession.get(r.session) ?? { session: r.session, skill: r.skill, entity: r.entity, at: r.at, first: r.prior === 0, diagnostic: r.diagnostic, exam: r.exam, items: [] };
    rec.items.push({ type: questionType(r.kind), correct: r.correct });
    bySession.set(r.session, rec);
  }
  const reports = await rows<{ id: string; skill: "writing" | "speaking"; at: string; criteria: { criterion: string; band: number | null }[] | null; pron: string | null; annotations: string[] | null }>(sql`
    select id, skill, coalesce(finished, updated)::text at, result->'criteria' criteria, result->>'pronunciationEvidence' pron,
      (select array_agg(a->>'category') from jsonb_array_elements(case when jsonb_typeof(result->'annotations')='array' then result->'annotations' else '[]' end) a) annotations
    from assessment_jobs where owner=${owner} and status in (${sql.raw(OPEN_ASSESSMENT.map((s) => `'${s}'`).join(","))}) and result is not null
      and created>now()-interval '180 days' order by created limit 100`);
  const reviews = await rows<{ at: string; grade: number }>(sql`select reviewed::text at, grade from reviews where owner=${owner} and reviewed>now()-interval '60 days' order by reviewed limit 2000`);
  const workbook = await rows<{ at: string; activity: string; correct: boolean; first: boolean; session: string; body: Package }>(sql`
    select a.created::text at, a.activity, a.correct, a.session_id session, row_number() over (partition by a.session_id, a.activity order by a.id)=1 first, c.body
    from wb_attempts a join wb_sessions s on s.id=a.session_id join wb_courses c on c.id=s.course and c.version=s.version
    where s.owner=${owner} and a.correct is not null order by a.id desc limit 1000`);
  const kinds = new Map<string, string>();
  for (const w of workbook) for (const a of courseActivities(w.body)) kinds.set(`${w.session}:${a.id}`, a.kind);
  return buildEvidence({
    now: new Date().toISOString(),
    objective: [...bySession.values()],
    reports: reports.map(
      (r): ReportRecord => ({
        id: r.id,
        skill: r.skill,
        at: r.at,
        criteria: (Array.isArray(r.criteria) ? r.criteria : []).map((x) => ({ criterion: String(x.criterion), band: typeof x.band === "number" ? x.band : null })),
        heardAudio: r.pron === "one_audio_reviewer",
        annotations: r.annotations ?? [],
      }),
    ),
    reviews,
    workbook: workbook.map((w) => ({ at: w.at, kind: kinds.get(`${w.session}:${w.activity}`) ?? "other", correct: w.correct, first: w.first, session: w.session })),
    official: profile.official,
    level: profile.level,
    target: profile.target,
  });
}

/* --------------------------------------------------------- planner inputs */

function headline(body: string, cue: string | null, topic: string | null, questions: string[] | null, max = 110) {
  const source = (cue ?? body)
    .replace(/Sample IELTS Academic Writing Task \d/gi, "")
    .replace(/(Academic|General Training) Writing Sample Task\s*[–-]\s*\w+/gi, "")
    .replace(/WRITING TASK \d/g, "")
    .replace(/You should spend about \d+ minutes on this task\.?/gi, "")
    .replace(/^\s*(Task\s*0?\d\s*:?|\*|¢|e Task)\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const text = topic && !cue && questions?.length ? `${topic}: ${questions[0].replace(/^\s*\d+[).:]?\s+/, "")}` : source;
  if (text.length <= max) return text;
  const cut = text.slice(0, max), word = cut.lastIndexOf(" ");
  return `${cut.slice(0, word > max / 2 ? word : max - 1).replace(/[\s,;:.–-]+$/, "")}…`;
}

/**
 * Eligible practice resources in the published catalogue for this learner's module (bounded).
 * Academic is the default module: only a learner who chose General Training is offered its Reading and letters.
 */
export async function loadCandidates(owner: string, v: string, chosen: string | null): Promise<Candidate[]> {
  const module = chosen ?? "Academic";
  const out: Candidate[] = [];
  const sections = await rows<{ id: string; area: string; audio: string | null; first: number; last: number; kinds: string[]; duration: number | null; paper: boolean }>(sql`
    select s.id, s.area, s.audio, min(b.first)::int first, max(b.last)::int last, array_agg(b.kind) kinds, a.duration, false paper
    from sections s join blocks b on b.v=s.v and b.section_id=s.id left join assets a on a.v=s.v and a.id=s.audio
    where s.v=${v} and (s.passage is not null or s.audio is not null) and s.test_id is null
      and (s.audio is not null or s.area=${`${module} Reading`})
    group by s.id, s.area, s.audio, a.duration having bool_and(b.ready)
    union all
    select pa.id, pa.area, null, 1, 40, (select array_agg(b.kind) from sections s2 join blocks b on b.v=s2.v and b.section_id=s2.id where s2.v=pa.v and s2.test_id=pa.id), null, true
    from papers pa where pa.v=${v} and pa.complete and pa.area=${`${module} Reading`}`);
  for (const s of sections) {
    const types = [...new Set(s.kinds.map(questionType))];
    if (s.audio)
      out.push({ id: s.id, skill: "listening", paper: s.first===1 && s.last===40, title: s.first===1 && s.last===40 ? "Listening · full paper" : `Listening · ${String(s.kinds[0] ?? "exercise").replace(/^Listening Sample Task\s*[–-]\s*/, "")}`, detail: `Questions ${s.first}–${s.last}`, minutes: s.duration ? Math.max(6, Math.round((s.duration / 60) * 1.5 + 3)) : DEFAULT_MINUTES.listening, types });
    else
      out.push({
        id: s.id,
        skill: "reading",
        title: s.paper ? `${s.area} practice test` : `${s.area} passage · questions ${s.first}–${s.last}`,
        detail: s.paper ? "Complete paper, three passages" : `${s.last - s.first + 1} questions`,
        minutes: s.paper ? DEFAULT_MINUTES.readingPaper : DEFAULT_MINUTES.readingPassage,
        types,
        paper: s.paper,
      });
  }
  // Prompts: ready ones only, a deterministic per-learner sample so the dashboard never loads the whole bank.
  const prompts = await rows<{ id: string; skill: "writing" | "speaking"; part: number; area: string; body: string; cue: string | null; topic: string | null; questions: string[] | null }>(sql`
    select * from (select p.id, p.skill, p.part, p.area, b.body, p.cue, p.topic, p.questions,
      row_number() over (partition by p.skill, p.part order by
        case when p.module='Academic' and p.part=1 then p.visual_rank else 1 end,
        md5(p.id || ${owner})) n
      from (select q.*,row_number() over (partition by q.module,q.skill,q.part,q.visual order by md5(q.id || ${owner})) visual_rank
        from prompts q where q.v=${v} and q.ready) p join canonical b on b.v=p.v and b.id=p.canonical_id
      where p.v=${v} and p.ready and (p.skill='speaking' or p.module=${module})) t where n<=30`);
  for (const p of prompts)
    out.push({
      id: p.id,
      skill: p.skill,
      title: headline(p.body, p.cue, p.topic, p.questions),
      detail: p.area,
      minutes: p.skill === "writing" ? (p.part === 1 ? DEFAULT_MINUTES.writing1 : DEFAULT_MINUTES.writing2) : [0, DEFAULT_MINUTES.speaking1, DEFAULT_MINUTES.speaking2, DEFAULT_MINUTES.speaking3][p.part] ?? 6,
      types: [],
      task: p.part,
    });
  return out;
}

export async function loadCourses(owner: string): Promise<CourseState[]> {
  const list = await rows<{ body: Package; session: string | null; active: boolean | null }>(sql`
    select c.body, s.id session, s.active from wb_courses c left join wb_sessions s on s.course=c.id and s.version=c.version and s.owner=${owner}
    where c.published and (c.version=(select max(version) from wb_courses where id=c.id and published) or s.id is not null)`);
  const sessions = list.map((x) => x.session).filter(Boolean) as string[];
  const attempts = sessions.length
    ? await rows<{ session_id: string; activity: string; correct: boolean | null }>(
        sql`select distinct on (session_id, activity) session_id, activity, correct from wb_attempts where session_id=any(${`{${sessions.join(",")}}`}::uuid[]) order by session_id, activity, id desc`,
      )
    : [];
  return list.map(({ body, session, active }) => {
    const latest = new Map(attempts.filter((a) => a.session_id === session).map((a) => [a.activity, a.correct]));
    const done = (id: string) => latest.has(id) && latest.get(id) !== false;
    const lessons = body.units.flatMap((u) => u.lessons);
    const required = courseActivities(body).filter((a) => !a.optional);
    const nextLesson = lessons.find((l) => l.activities.some((a) => !a.optional && !done(a.id)));
    const perLesson = Math.max(10, Math.round(body.minutes / Math.max(1, lessons.length)));
    const remaining = required.filter((a) => !done(a.id)).length;
    return {
      id: body.id,
      version: body.version,
      title: body.title,
      band: body.band,
      level: body.level,
      minutes: body.minutes,
      prerequisites: body.prerequisites,
      enrolled: Boolean(session),
      active: Boolean(active),
      finished: Boolean(session) && remaining === 0,
      session,
      next: nextLesson ? { lesson: nextLesson.id, title: nextLesson.title, minutes: perLesson } : null,
      mistakes: [...latest.values()].filter((x) => x === false).length,
      remainingMinutes: Math.round((body.minutes * remaining) / Math.max(1, required.length)),
    };
  });
}

export async function loadBooks(owner: string): Promise<BookInfo[]> {
  const list = await rows<{
    metadata: Record<string, string>;
    available: number;
    started: boolean;
    audio: number;
    main: { id: string; pages: number[]; sections: Record<string, string> | null } | null;
    position: { resource?: string; page?: number; documents?: Record<string, { page: number }> } | null;
  }>(sql`
    select b.metadata, (select count(*)::int from wb_resources r where r.book=b.id and r.published and r.metadata->>'category'<>'audio') available,
      exists(select from wb_positions p where p.book=b.id and p.owner=${owner} and p.position<>'{}') started,
      (select count(*)::int from wb_resources r where r.book=b.id and r.published and r.metadata->>'category'='audio') audio,
      (select jsonb_build_object('id', r.metadata->>'id', 'pages', r.metadata->'pages', 'sections', r.metadata->'sections') from wb_resources r
        where r.book=b.id and r.published and r.metadata->>'category'<>'audio'
        order by (r.metadata->>'category'='student-book') desc, r.metadata->>'title' limit 1) main,
      (select p.position from wb_positions p where p.book=b.id and p.owner=${owner}) position
    from wb_books b order by b.id`);
  return list.map(({ metadata: m, available, started, audio, main, position }) => ({
    resource: main?.id ?? null,
    // Unit starting points come only from the verified sections map, and only pages that exist.
    units: Object.entries(main?.sections ?? {})
      .map(([page, label]) => ({ page: Number(page), label }))
      .filter((u) => Number.isInteger(u.page) && main?.pages.includes(u.page))
      .sort((a, b) => a.page - b.page),
    audio,
    page: main ? (position?.resource === main.id ? position.page : position?.documents?.[main.id]?.page) ?? null : null,
    id: m.id,
    series: m.series,
    title: m.title,
    level: m.level,
    band: m.band ?? null,
    description: m.description,
    edition: m.edition,
    programme: m.programme ?? null,
    available,
    started,
  }));
}

async function plannerInput(owner: string, v: string, profile: L.LearningProfile, evidence: L.Evidence, today: string, locked: Locked[]): Promise<EngineInput> {
  const tz = profile.timezone ?? "UTC";
  const [candidates, courses, books] = await Promise.all([loadCandidates(owner, v, profile.module), loadCourses(owner), loadBooks(owner)]);
  const [exposureRows, last, open, vocab, dueOn, pace, durations, reports, diag, ai, exams, lastMock] = await Promise.all([
    rows<{ entity: string; count: number; last: string }>(sql`select s.entity, count(*)::int count, max(p.started)::text last from practices p join selections s on s.session_id=p.id where p.owner=${owner} and p.status<>'abandoned' group by s.entity`),
    rows<{ skill: L.ExamSkill; last: string }>(sql`select skill, max(started)::text last from practices where owner=${owner} and status='completed' group by skill`),
    rows<{ id: string; skill: L.ExamSkill; started: string; entity: string }>(sql`select p.id, p.skill, p.started::text, (select entity from selections where session_id=p.id order by ordinal limit 1) entity from practices p where p.owner=${owner} and p.status='in_progress' and not exists(select from exam_components x where x.practice_id=p.id) and (p.seconds is null or now()<p.started+p.seconds*interval '1 second') and p.started>now()-interval '30 days' order by p.started desc limit 3`),
    rows<{ due: number; cards: number }>(sql`select count(*) filter(where not suspended and due<=now())::int due, count(*)::int cards from cards where owner=${owner}`),
    rows<{ day: string; n: number }>(sql`select to_char((due at time zone ${tz})::date,'YYYY-MM-DD') as day, count(*)::int n from cards where owner=${owner} and not suspended and due>now() and due<now()+interval '8 days' group by 1`),
    rows<{ seconds: number | null; n: number }>(sql`select percentile_cont(0.5) within group (order by gap) seconds, count(*)::int n from (select extract(epoch from reviewed-lag(reviewed) over (order by reviewed)) gap from reviews where owner=${owner} and reviewed>now()-interval '60 days') g where gap between 2 and 120`),
    rows<{ skill: string; minutes: number; n: number }>(sql`select skill, percentile_cont(0.5) within group (order by extract(epoch from finished-started)/60) minutes, count(*)::int n from (select * from practices r where owner=${owner} and status='completed' and not exists(select from exam_components x where x.practice_id=r.id) and finished-started<interval '3 hours' order by started desc limit 60) p group by skill`),
    rows<{ id: string; skill: "writing" | "speaking"; at: string; reviewed: boolean; priorities: string[] | null }>(sql`select j.id, j.skill, coalesce(j.finished,j.updated)::text at,
      exists(select from learning_activities a where a.owner=${owner} and a.kind='feedback_review' and a.ref->>'id'=j.id::text and a.status in ('completed','skipped')) reviewed,
      (select array_agg(x) from jsonb_array_elements_text(case when jsonb_typeof(j.result->'priorities')='array' then j.result->'priorities' else '[]' end) x) priorities
      from assessment_jobs j where j.owner=${owner} and j.status in (${sql.raw(OPEN_ASSESSMENT.map((s) => `'${s}'`).join(","))}) and coalesce(j.finished,j.updated)>now()-interval '14 days' order by j.created desc limit 3`),
    rows<{ skill: L.ExamSkill }>(sql`select distinct skill from learning_diagnostics where owner=${owner} and status='completed'`),
    aiFlags(owner),
    modes(v),
    rows<{ at: string | null }>(sql`select max(finished)::text at from exams where owner=${owner} and tier='exam' and status='completed'`),
  ]);
  const writingBands = evidence.competencies.filter((x) => x.skill === "writing" && x.measure?.kind === "ai_band").map((x) => (x.measure as { median: number }).median);
  const titled = new Map(candidates.map((x) => [x.id, x.title]));
  return {
    seed: owner,
    today,
    horizon: HORIZON,
    profile: { ...profile, preferred: profile.focus },
    ai,
    evidence,
    candidates,
    exposure: Object.fromEntries(exposureRows.map((r) => [r.entity, { count: r.count, last: r.last }])),
    lastPractised: Object.fromEntries(last.map((r) => [r.skill, r.last])),
    open: open.map((o) => ({ id: o.id, skill: o.skill, started: o.started, title: titled.get(o.entity) ?? `${o.skill[0].toUpperCase()}${o.skill.slice(1)} practice` })),
    courses,
    books,
    vocab: { due: vocab[0]?.due ?? 0, cards: vocab[0]?.cards ?? 0, dueOn: Object.fromEntries(dueOn.map((r) => [r.day, r.n])), secondsPerCard: pace[0]?.n >= 20 && pace[0].seconds ? Math.round(pace[0].seconds) : null },
    durations: Object.fromEntries(durations.filter((d) => d.n >= 3).map((d) => [d.skill, Math.round(d.minutes)])),
    reports: reports.map((r) => ({ ...r, priorities: r.priorities ?? [] })),
    diagnostics: diag.map((d) => d.skill),
    aiMedian: writingBands.length ? writingBands.sort((a, b) => a - b)[writingBands.length >> 1] : null,
    mocks: {
      last: lastMock[0]?.at ?? null,
      minutes: Object.fromEntries(exams.modes.filter((m) => m.tier === "exam" && m.available && m.minutes).map((m) => [m.kind, m.minutes as number])),
    },
    locked,
  };
}

/** Phase 5 AI eligibility, read from the existing assessment module (never re-implemented). */
async function aiFlags(owner: string) {
  const { preferences } = await import("../assessments");
  const p = await preferences(owner);
  return { writing: p.enabled, speakingAudio: p.speakingAudio };
}

/* ---------------------------------------------------------------- plans */

type PlanRow = { id: string; version: number; paused: boolean; signature: string; state: PlanState; created: string };
type PlanState = Pick<EngineOutput, "stage" | "stages" | "priorities" | "programme" | "constraints"> & { competencies: Record<string, string> };
type ActivityRow = {
  id: string;
  day: string;
  position: number;
  key: string;
  kind: L.ActivityKind;
  skill: L.LearningSkill | null;
  ref: L.ActivityRef;
  title: string;
  detail: string | null;
  minutes: number;
  required: boolean;
  mode: L.PlannedActivity["mode"];
  reason: L.Reason;
  evidence: L.EvidenceRef[];
  status: L.PlannedActivity["status"];
  origin: L.PlannedActivity["origin"];
  practice_id: string | null;
  completed: string | null;
};
const activitySelect = sql`select id, to_char(day,'YYYY-MM-DD') as day, position, key, kind, skill, ref, title, detail, minutes, required, mode, reason, evidence, status, origin, practice_id, completed::text from learning_activities`;

export const getPlan = async (owner: string, tx: Connection = db) =>
  (await rows<PlanRow>(sql`select id, version, paused, signature, state, created::text from learning_plans where owner=${owner}`, tx))[0] ?? null;

function signature(profile: L.LearningProfile, out: EngineOutput, evidence: L.Evidence, ai: EngineInput["ai"], courses: CourseState[]) {
  const material = {
    p: [profile.module, profile.target, profile.exam, profile.objective, profile.level, profile.official, profile.days, profile.minutes, profile.unavailable, profile.style, profile.emphasis, profile.focus, profile.series, profile.startingResource, profile.skillTargets],
    c: evidence.competencies.map((x) => `${x.id}:${x.state}:${x.confidence}`),
    pat: evidence.patterns.map((x) => x.id),
    stage: out.stage,
    prog: [out.programme.primary.id, out.programme.primary.available],
    ai,
    courses: courses.filter((c) => c.enrolled).map((c) => `${c.id}:${c.finished}`),
  };
  return createHash("sha256").update(JSON.stringify(material)).digest("hex");
}

const COMPETENCY_NAME = new Map([...OBJECTIVE_COMPETENCIES, ...CRITERIA].map((x) => [x.id, x.name]));
const skillName = (id: string) => id.charAt(0).toUpperCase() + id.slice(1).split(".")[0];
const STATE: Record<string, string> = { needs_work: "now needs work", developing: "is now developing", strength: "is now a strength", insufficient: "now has too little evidence" };
const STATE_BEFORE: Record<string, string> = { needs_work: "it needed work", developing: "it was developing", strength: "it was a strength", insufficient: "there was too little evidence" };

/** Explain a revision in plain language from the old and new plan state. */
function explain(old: PlanState | null, next: PlanState): string[] {
  if (!old) return ["Your first plan, built from your profile and the evidence available today."];
  const out: string[] = [];
  if (old.stage !== next.stage) {
    const s = next.stages.find((x) => x.id === next.stage);
    out.push(`Stage moved to "${s?.title}". ${s?.why ?? ""}`.trim());
  }
  const names = new Map(next.priorities.map((p) => [p.skill, p.skill]));
  for (const [id, state] of Object.entries(next.competencies))
    if (old.competencies?.[id] && old.competencies[id] !== state && (state === "needs_work" || old.competencies[id] === "needs_work" || state === "strength"))
      out.push(`${skillName(id)}: ${COMPETENCY_NAME.get(id) ?? id.split(".")[1]} ${STATE[state] ?? state.replace("_", " ")}. Before, ${STATE_BEFORE[old.competencies[id]] ?? `it was ${old.competencies[id].replace("_", " ")}`}.`);
  if (old.programme.primary.id !== next.programme.primary.id) out.push(`Suggested starting resource is now ${next.programme.primary.title}.`);
  if (old.priorities[0]?.skill !== next.priorities[0]?.skill) out.push(`Top priority is now ${names.get(next.priorities[0].skill)}.`);
  return out.length ? out : ["Upcoming activities were refreshed; nothing material changed."];
}

export async function activitiesFor(owner: string, from: string, to: string, tx: Connection = db) {
  return rows<ActivityRow>(sql`${activitySelect} where owner=${owner} and day between ${from}::date and ${to}::date order by day, position, created`, tx);
}

/** Write a plan for the window. Completed, started, skipped, moved and learner-chosen work is kept. */
export async function materialize(owner: string, v: string, trigger: string, lines: string[], opts: { create?: boolean; onlyMissing?: boolean } = {}) {
  const profile = await loadProfile(owner);
  const today = todayIn(profile.timezone);
  const end = addDays(today, HORIZON - 1);
  const evidence = await loadEvidence(owner, profile);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`learning:${owner}`}))`);
    const existing = await getPlan(owner, tx);
    if (!existing && !opts.create) return null;
    if (existing?.paused && trigger !== "resumed") return existing;
    const current = await activitiesFor(owner, today, end, tx);
    const keep = current.filter((a) => a.status !== "planned" || a.origin !== "engine" || a.practice_id);
    const missingDays = new Set(Array.from({ length: HORIZON }, (_, i) => addDays(today, i)).filter((d) => !current.some((a) => a.day === d && a.origin === "engine")));
    const locked: Locked[] = (opts.onlyMissing ? current : keep).map((a) => ({ day: a.day, key: a.key, minutes: a.minutes, status: a.status, kind: a.kind, ref: a.ref }));
    const input = await plannerInput(owner, v, profile, evidence, today, locked);
    const out = plan(input);
    const state: PlanState = { stage: out.stage, stages: out.stages, priorities: out.priorities, programme: out.programme, constraints: out.constraints, competencies: Object.fromEntries(evidence.competencies.map((x) => [x.id, x.state])) };
    const sig = signature(profile, out, evidence, input.ai, input.courses);
    let row = existing;
    const revise = !opts.onlyMissing;
    if (!row) {
      row = (await rows<PlanRow>(sql`insert into learning_plans(owner, signature, state) values(${owner}, ${sig}, ${JSON.stringify(state)}) returning id, version, paused, signature, state, created::text`, tx))[0];
      await tx.execute(sql`insert into learning_plan_revisions(plan_id, version, trigger, summary) values(${row.id}, 1, 'created', ${JSON.stringify(explain(null, state))})`);
    } else if (revise) {
      const version = row.version + 1;
      await tx.execute(sql`update learning_plans set version=${version}, signature=${sig}, state=${JSON.stringify(state)}, paused=false, updated=now() where id=${row.id}`);
      await tx.execute(sql`insert into learning_plan_revisions(plan_id, version, trigger, summary) values(${row.id}, ${version}, ${trigger}, ${JSON.stringify([...lines, ...explain(row.state, state)])})`);
      row = { ...row, version, signature: sig, state, paused: false };
      await tx.execute(sql`delete from learning_activities where plan_id=${row.id} and day>=${today}::date and status='planned' and origin='engine' and practice_id is null`);
    }
    const days = opts.onlyMissing ? out.days.filter((d) => missingDays.has(d.date)) : out.days;
    for (const d of days) await insertItems(tx, row.id, owner, row.version, d.date, d.items);
    return row;
  });
}

async function insertItems(tx: Connection, plan: string, owner: string, version: number, day: string, items: PlanItem[], origin: "engine" | "learner" | "moved" = "engine") {
  const [{ n }] = await rows<{ n: number }>(sql`select coalesce(max(position),-1)::int n from learning_activities where plan_id=${plan} and day=${day}::date`, tx);
  let position = n + 1;
  for (const it of items)
    await tx.execute(sql`insert into learning_activities(plan_id, owner, day, position, key, kind, skill, ref, title, detail, minutes, required, mode, reason, evidence, origin, version)
      values(${plan}, ${owner}, ${day}::date, ${position++}, ${it.key}, ${it.kind}, ${it.skill}, ${JSON.stringify(it.ref)}, ${it.title}, ${it.detail}, ${Math.max(1, Math.min(240, it.minutes))},
      ${it.required}, ${it.mode}, ${JSON.stringify(it.reason)}, ${JSON.stringify(it.evidence)}, ${origin}, ${version})
      on conflict(plan_id, day, key) do nothing`);
}

/**
 * Keep the plan current without regenerating on every view: extend the window when days are
 * missing, revise only when a material input changed (profile, evidence state, programme).
 */
export async function ensure(owner: string, v: string) {
  const row = await getPlan(owner);
  if (!row || row.paused) return row;
  const profile = await loadProfile(owner);
  const today = todayIn(profile.timezone);
  await reconcile(owner, v, addDays(today, -14), addDays(today, HORIZON - 1));
  const evidence = await loadEvidence(owner, profile);
  const input = await plannerInput(owner, v, profile, evidence, today, []);
  const sig = signature(profile, plan(input), evidence, input.ai, input.courses);
  if (sig !== row.signature) return materialize(owner, v, "evidence", ["Your results or settings changed since the plan was last revised."]);
  const window = await activitiesFor(owner, today, addDays(today, HORIZON - 1));
  const covered = new Set(window.filter((a) => a.origin === "engine").map((a) => a.day));
  if (Array.from({ length: HORIZON }, (_, i) => addDays(today, i)).some((d) => !covered.has(d))) return materialize(owner, v, "extend", [], { onlyMissing: true });
  return row;
}

/* ------------------------------------------------------- reconciliation */

/**
 * Mark activities done from what the learner actually did (practice submitted, lesson finished,
 * words reviewed), including work done outside the plan. Withdraw activities whose resource has
 * left the catalogue; their history stays.
 */
export async function reconcile(owner: string, v: string, from: string, to: string) {
  const list = (await activitiesFor(owner, from, to)).filter((a) => a.status === "planned" || a.status === "in_progress");
  if (!list.length) return;
  const profile = await loadProfile(owner);
  const tz = profile.timezone ?? "UTC";
  const practiceKinds = new Set(["reading_practice", "listening_practice", "writing_practice", "speaking_practice", "resume_practice"]);
  const ids = list.filter((a) => practiceKinds.has(a.kind)).map((a) => (a.kind === "resume_practice" ? a.ref.id : a.ref.id)).filter(Boolean) as string[];
  const practised = ids.length
    ? await rows<{ id: string; entity: string; status: string; day: string; finished: string | null }>(sql`
      select p.id, s.entity, p.status, to_char((p.started at time zone ${tz})::date,'YYYY-MM-DD') as day, p.finished::text from practices p join selections s on s.session_id=p.id and s.ordinal=0
      where p.owner=${owner} and (s.entity=any(${`{${ids.join(",")}}`}::text[]) or p.id::text=any(${`{${ids.join(",")}}`}::text[])) order by p.started`)
    : [];
  const eligible = new Set(
    (await rows<{ id: string }>(sql`select id from sections where v=${v} union all select id from prompts where v=${v} and ready union all select id from papers where v=${v} and complete`)).map((r) => r.id),
  );
  const reviews = await rows<{ day: string; n: number }>(sql`select to_char((reviewed at time zone ${tz})::date,'YYYY-MM-DD') as day, count(*)::int n from reviews where owner=${owner} and reviewed>${from}::date - 1 group by 1`);
  const [{ due }] = await rows<{ due: number }>(sql`select count(*) filter(where not suspended and due<=now())::int due from cards where owner=${owner}`);
  const courses = list.some((a) => a.kind === "course_lesson" || a.kind === "course_start" || a.kind === "workbook_review") ? await loadCourses(owner) : [];
  const lessonDone = async (course: string, lesson: string) => {
    const [r] = await rows<{ body: Package; session: string }>(sql`select c.body, s.id session from wb_sessions s join wb_courses c on c.id=s.course and c.version=s.version where s.owner=${owner} and s.course=${course} order by s.updated desc limit 1`);
    if (!r) return false;
    const l = r.body.units.flatMap((u) => u.lessons).find((x) => x.id === lesson);
    if (!l) return false;
    const latest = await rows<{ activity: string; correct: boolean | null }>(sql`select distinct on (activity) activity, correct from wb_attempts where session_id=${r.session} order by activity, id desc`);
    const ok = new Map(latest.map((x) => [x.activity, x.correct]));
    return l.activities.filter((a) => !a.optional).every((a) => ok.has(a.id) && ok.get(a.id) !== false);
  };
  const today = todayIn(tz);
  for (const a of list) {
    let status: L.PlannedActivity["status"] | null = null;
    let practice: string | null = a.practice_id;
    let at: string | null = null;
    if (practiceKinds.has(a.kind)) {
      const match =
        a.kind === "resume_practice"
          ? practised.find((p) => p.id === a.ref.id)
          : (practised.find((p) => p.id === a.practice_id) ?? practised.filter((p) => p.entity === a.ref.id && p.day >= a.day && p.status !== "abandoned").at(-1));
      if (match?.status === "completed") [status, practice, at] = ["completed", match.id, match.finished];
      else if (match?.status === "in_progress") [status, practice] = ["in_progress", match.id];
      else if (match?.status === "abandoned" && a.kind === "resume_practice") status = "skipped";
      else if (match?.status === "abandoned") [status, practice] = ["planned", null];
      if (a.kind !== "resume_practice" && a.ref.id && !eligible.has(a.ref.id) && status !== "completed") status = "withdrawn";
    } else if (a.kind === "vocabulary_review" && a.day <= today) {
      const n = reviews.find((r) => r.day === a.day)?.n ?? 0;
      if (n >= (a.ref.count ?? 1) || (a.day === today && due === 0 && n > 0)) [status, at] = ["completed", new Date().toISOString()];
    } else if (a.kind === "course_lesson" && a.ref.id && a.ref.lesson) {
      if (!courses.some((c) => c.id === a.ref.id)) status = "withdrawn";
      else if (await lessonDone(a.ref.id, a.ref.lesson)) [status, at] = ["completed", new Date().toISOString()];
    } else if (a.kind === "course_start") {
      const course = courses.find((c) => c.id === a.ref.id);
      if (!course) status = "withdrawn";
      else if (course.enrolled) [status, at] = ["completed", new Date().toISOString()];
    } else if (a.kind === "workbook_review") {
      if (courses.every((c) => c.mistakes === 0)) [status, at] = ["completed", new Date().toISOString()];
    } else if (a.kind === "mock_exam") {
      // Any exam of the planned kind counts, wherever it was started from.
      const [x] = await rows<{ status: string; finished: string | null }>(sql`select status, finished::text from exams where owner=${owner} and tier='exam' and kind=${a.ref.id}
        and status in ('in_progress','completed') and (created at time zone ${tz})::date>=${a.day}::date order by status='completed' desc, created desc limit 1`);
      if (x?.status === "completed") [status, at] = ["completed", x.finished];
      else if (x) status = "in_progress";
    } else if (a.kind === "diagnostic") {
      const [d] = await rows(sql`select 1 from learning_diagnostics where owner=${owner} and started>=${a.day}::date`);
      if (d) [status, at] = ["completed", new Date().toISOString()];
    }
    if (status && (status !== a.status || practice !== a.practice_id))
      await db.execute(sql`update learning_activities set status=${status}, practice_id=${practice}, completed=${status === "completed" ? (at ?? new Date().toISOString()) : null}, updated=now() where id=${a.id} and owner=${owner}`);
  }
}

export function present(a: ActivityRow): L.PlannedActivity {
  const practiceKind = a.kind.endsWith("_practice") && a.kind !== "resume_practice";
  return {
    id: a.id,
    day: a.day,
    position: a.position,
    kind: a.kind,
    skill: a.skill,
    title: a.title,
    detail: a.detail,
    ref: a.ref,
    minutes: a.minutes,
    required: a.required,
    mode: a.mode,
    reason: a.reason,
    evidence: a.evidence,
    status: a.status,
    origin: a.origin,
    practiceId: a.practice_id,
    href: practiceKind ? (a.practice_id ? `/practice/${a.practice_id}` : null) : hrefOf(a),
    completedAt: a.completed,
  };
}
function hrefOf(a: Pick<ActivityRow, "kind" | "ref">): string | null {
  switch (a.kind) {
    case "vocabulary_review":
      return "/vocabulary/review";
    case "resume_practice":
      return `/practice/${a.ref.id}`;
    case "workbook_review":
      return "/workbook/review";
    case "textbook_study":
      return `/textbooks/${a.ref.id}/reader`;
    case "feedback_review":
      return `/assessments/${a.ref.id}`;
    case "diagnostic":
      return "/learning/diagnostic";
    case "mock_exam":
      return `/exams?kind=${a.ref.id}`;
    case "course_start":
      return `/courses/${a.ref.id}`;
    default:
      return null;
  }
}

export { SKILLS, plannerInput };
