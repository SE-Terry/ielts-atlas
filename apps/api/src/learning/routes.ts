/**
 * Phase 7 learner API: /api/v1/learning/*. The owner always comes from the server-side session
 * (routes.ts); no route accepts a learner id. No route calls an AI provider.
 */
import { z } from "zod";
import * as c from "../../../../packages/contracts";
import * as L from "../../../../packages/contracts/learning";
import { db, rows, sql } from "../../../../packages/database";
import { activities as courseActivities, type Package } from "../course-package";
import { startPractice } from "../practice";
import { one, Problem, route } from "../routes";
import type { ExamSkill } from "../../../../packages/contracts/learning";
import { addDays, daysBetween, placeTextbooks, single, weekday } from "./engine";
import { diagnosticsFor, startDiagnostic } from "./diagnostics";
import { readinessFor, weeklyReviewFor } from "./review";
import {
  activitiesFor,
  ensure,
  getPlan,
  HORIZON,
  loadBooks,
  loadEvidence,
  loadProfile,
  MATERIAL,
  materialize,
  plannerInput,
  present,
  reconcile,
  saveProfile,
  todayIn,
} from "./store";

const { empty } = c;
const byUuid = z.strictObject({ id: z.uuid() });

route("GET", "learning/profile", empty, empty, L.learningProfile, ({ owner }) => loadProfile(owner));
route("PUT", "learning/profile", empty, L.learningProfileUpdate, L.learningProfile, async ({ owner, v, q }) => {
  if (q.days) q.days = [...new Set(q.days)].sort();
  const { after, changes } = await saveProfile(owner, q);
  const material = MATERIAL.some((k) => k in q) && changes.length;
  if (material && (await getPlan(owner))) await materialize(owner, v, "profile", changes);
  return after;
});

route("GET", "learning/evidence", empty, empty, L.evidence, async ({ owner }) => loadEvidence(owner, await loadProfile(owner)));

export async function planView(owner: string, v: string): Promise<L.LearningPlan> {
  const row = await ensure(owner, v);
  const profile = await loadProfile(owner);
  const today = todayIn(profile.timezone);
  if (!row)
    return { exists: false, paused: false, version: 0, created: null, today, stage: null, stages: [], priorities: [], programme: null, constraints: [], days: [], revisions: [], next: null };
  const list = (await activitiesFor(owner, addDays(today, -7), addDays(today, HORIZON - 1))).map(present);
  // Stored wording can be older than the learner's reading position; describe the book as it is now.
  const reading = list.filter((a) => a.kind === "textbook_study" && ["planned", "in_progress"].includes(a.status));
  if (reading.length) placeTextbooks(await loadBooks(owner), reading);
  const revisions = await rows<{ version: number; created: string; trigger: string; summary: string[] }>(
    sql`select version, created::text, trigger, summary from learning_plan_revisions where plan_id=${row.id} order by version desc limit 20`,
  );
  const studyDay = (d: string) => !profile.unavailable.includes(d) && (!profile.days.length || profile.days.includes(weekday(d)));
  const days = Array.from({ length: HORIZON }, (_, i) => addDays(today, i)).map((date) => {
    const activities = list.filter((a) => a.day === date && !["replaced", "deferred"].includes(a.status));
    return { date, study: studyDay(date), budget: studyDay(date) ? (profile.minutes ?? 30) : 0, planned: activities.filter((a) => a.required).reduce((n, a) => n + a.minutes, 0), activities };
  });
  // Earlier unfinished work is shown so it can be moved; nothing is counted against the learner.
  const earlier = list.filter((a) => a.day < today && a.status === "planned" && a.required);
  if (earlier.length) days.unshift({ date: addDays(today, -1), study: false, budget: 0, planned: 0, activities: earlier });
  const todays = days.find((d) => d.date === today)?.activities ?? [];
  const next = todays.find((a) => a.status === "in_progress") ?? todays.find((a) => a.status === "planned" && a.required) ?? todays.find((a) => a.status === "planned") ?? null;
  return {
    exists: true,
    paused: row.paused,
    version: row.version,
    created: row.created,
    today,
    stage: row.state.stage,
    stages: row.state.stages,
    priorities: row.state.priorities,
    programme: row.state.programme,
    constraints: row.state.constraints,
    days,
    revisions,
    next,
  };
}

route("GET", "learning/plan", empty, empty, L.learningPlan, ({ owner, v }) => planView(owner, v));
route("POST", "learning/plan", empty, L.planRequest, L.learningPlan, async ({ owner, v, q }) => {
  const row = await getPlan(owner);
  if (q.paused === true) {
    if (!row) throw new Problem(409, "There is no plan to pause");
    await db.execute(sql`update learning_plans set paused=true, updated=now() where id=${row.id}`);
    await db.execute(sql`insert into learning_plan_revisions(plan_id, version, trigger, summary) values(${row.id}, ${row.version + 1}, 'paused', ${JSON.stringify(["You paused the plan. Nothing new is scheduled; your history is kept."])})`);
    await db.execute(sql`update learning_plans set version=version+1 where id=${row.id}`);
  } else if (q.paused === false && row?.paused) {
    await materialize(owner, v, "resumed", ["You resumed the plan; upcoming days were rebuilt from today."]);
  } else await materialize(owner, v, row ? "learner" : "created", row ? [q.reason ? `You asked for a new plan: ${q.reason}` : "You asked to rebuild upcoming activities."] : [], { create: true });
  return planView(owner, v);
});

const practiceSeconds = (a: { kind: string; ref: L.ActivityRef; minutes: number }) =>
  a.ref.timed && (a.kind === "reading_practice" || a.kind === "writing_practice") ? Math.max(60, a.minutes * 60) : undefined;

route("POST", "learning/activities/:id", byUuid, L.activityAction, L.activityResult, async ({ owner, v, p, q }) => {
  const [a] = await activitiesFor(owner, "2000-01-01", "2999-12-31").then((list) => list.filter((x) => x.id === p.id));
  if (!a) throw new Problem(404, "Not found");
  const profile = await loadProfile(owner);
  const today = todayIn(profile.timezone);
  const row = await getPlan(owner);
  if (!row) throw new Problem(409, "There is no plan");
  let href: string | null = present(a).href;
  const set = (status: string) => db.execute(sql`update learning_activities set status=${status}, completed=${status === "completed" ? new Date().toISOString() : null}, updated=now() where id=${a.id} and owner=${owner}`);
  switch (q.action) {
    case "start": {
      if (a.kind.endsWith("_practice") && a.kind !== "resume_practice") {
        if (!a.practice_id) {
          const skill = a.kind.replace("_practice", "") as ExamSkill;
          const session = await startPractice(owner, v, {
            skill,
            selection: [{ id: String(a.ref.id), ...(typeof a.ref.index === "number" ? { index: a.ref.index } : {}) }],
            seconds: practiceSeconds(a),
          }).catch(() => {
            throw new Problem(409, "This activity is no longer available. Replace it with another.");
          });
          await db.execute(sql`update learning_activities set practice_id=${session.id}, status='in_progress', updated=now() where id=${a.id} and owner=${owner}`);
          href = `/practice/${session.id}`;
        } else href = `/practice/${a.practice_id}`;
      } else if (a.kind === "course_lesson" && a.ref.id && a.ref.lesson) {
        // Open the Workbook at the lesson: the same "current" position the Workbook itself sets.
        const [s] = await rows<{ id: string; body: Package; active: boolean }>(sql`select s.id, c.body, s.active from wb_sessions s join wb_courses c on c.id=s.course and c.version=s.version where s.owner=${owner} and s.course=${a.ref.id} order by s.updated desc limit 1`);
        if (!s) throw new Problem(409, "Start the course first");
        const lesson = s.body.units.flatMap((u) => u.lessons).find((l) => l.id === a.ref.lesson);
        const latest = await rows<{ activity: string; correct: boolean | null }>(sql`select distinct on (activity) activity, correct from wb_attempts where session_id=${s.id} order by activity, id desc`);
        const done = new Map(latest.map((x) => [x.activity, x.correct]));
        const first = lesson?.activities.find((x) => !(done.has(x.id) && done.get(x.id) !== false)) ?? lesson?.activities[0];
        if (first && s.active && courseActivities(s.body).some((x) => x.id === first.id))
          await db.execute(sql`update wb_sessions set current=${first.id}, updated=now() where id=${s.id} and owner=${owner}`);
        href = `/workbook/${s.id}`;
        if (a.status === "planned") await set("in_progress");
      } else if (a.kind === "textbook_study" && a.ref.id) {
        // First visit only: open the reader at the verified unit start (the planned one, else the
        // book's first). An existing reading position is never replaced. The document must still
        // be published in this book.
        const book = a.ref.page ? undefined : (await loadBooks(owner)).find((b) => b.id === a.ref.id);
        const resource = a.ref.resource ?? book?.resource;
        const page = a.ref.page ?? book?.units?.[0]?.page;
        const [doc] = resource && page ? await rows(sql`select 1 from wb_resources r where r.book=${a.ref.id} and r.published and r.metadata->>'id'=${resource}
          and r.metadata->'pages' @> ${JSON.stringify([page])}::jsonb`) : [];
        if (doc)
          await db.execute(sql`insert into wb_positions(owner,book,position) values(${owner},${a.ref.id},${JSON.stringify({ resource, page })})
            on conflict (owner,book) do update set position=excluded.position where wb_positions.position='{}'::jsonb`);
        if (a.status === "planned") await set("in_progress");
      } else if (a.kind !== "mock_exam" && a.status === "planned") await set("in_progress"); // a mock starts when its first section does
      break;
    }
    case "complete":
      if (!["textbook_study", "feedback_review", "diagnostic", "vocabulary_review"].includes(a.kind))
        throw new Problem(409, "This activity is marked done when you finish it");
      await set("completed");
      break;
    case "skip":
      if (!["planned", "in_progress"].includes(a.status)) throw new Problem(409, "Only open activities can be skipped");
      await set("skipped");
      break;
    case "restore":
      if (a.status !== "skipped") throw new Problem(409, "Only skipped activities can be restored");
      await set("planned");
      break;
    case "defer":
    case "reschedule": {
      if (!["planned", "in_progress"].includes(a.status)) throw new Problem(409, "Only open activities can be moved");
      let day = q.action === "reschedule" ? q.day : addDays([a.day, today].sort()[1], 1);
      if (day < today || daysBetween(today, day) > 60) throw new Problem(400, "Choose a day from today within the next 60 days");
      if (q.action === "defer")
        for (let i = 0; i < 7 && (profile.unavailable.includes(day) || (profile.days.length && !profile.days.includes(weekday(day)))); i++) day = addDays(day, 1);
      await db.transaction(async (tx) => {
        await tx.execute(sql`update learning_activities set status='deferred', updated=now() where id=${a.id} and owner=${owner}`);
        const [{ n }] = await rows<{ n: number }>(sql`select coalesce(max(position),-1)::int + 1 n from learning_activities where plan_id=${row.id} and day=${day}::date`, tx);
        await tx.execute(sql`insert into learning_activities(plan_id, owner, day, position, key, kind, skill, ref, title, detail, minutes, required, mode, reason, evidence, origin, version, practice_id, status)
          select plan_id, owner, ${day}::date, ${n}, key, kind, skill, ref, title, detail, minutes, true, mode,
            jsonb_set(reason, '{text}', to_jsonb('Moved by you. ' || (reason->>'text'))), evidence, 'moved', version, practice_id, case when practice_id is null then 'planned' else status end
          from learning_activities where id=${a.id}
          on conflict(plan_id, day, key) do update set status=case when learning_activities.status in ('skipped','deferred','replaced') then 'planned' else learning_activities.status end, updated=now()`);
      });
      break;
    }
    case "replace": {
      if (a.status !== "planned") throw new Problem(409, "Only activities you have not started can be replaced");
      const evidence = await loadEvidence(owner, profile);
      const locked = (await activitiesFor(owner, today, addDays(today, HORIZON - 1))).map((x) => ({ day: x.day, key: x.key, minutes: x.minutes, status: x.status, kind: x.kind, ref: x.ref }));
      const input = await plannerInput(owner, v, profile, evidence, today, locked);
      const item = single(input, a.kind, a.day, new Set([a.ref.id ?? ""]));
      if (!item || item.key === a.key) throw new Problem(409, "There is no other activity of this kind available right now");
      await db.transaction(async (tx) => {
        await tx.execute(sql`update learning_activities set status='replaced', updated=now() where id=${a.id} and owner=${owner}`);
        await tx.execute(sql`insert into learning_activities(plan_id, owner, day, position, key, kind, skill, ref, title, detail, minutes, required, mode, reason, evidence, origin, version)
          values(${row.id}, ${owner}, ${a.day}::date, ${a.position}, ${item.key}, ${item.kind}, ${item.skill}, ${JSON.stringify(item.ref)}, ${item.title}, ${item.detail}, ${item.minutes}, ${a.required},
          ${item.mode}, ${JSON.stringify({ ...item.reason, text: `Replacement you asked for. ${item.reason.text}` })}, ${JSON.stringify(item.evidence)}, 'learner', ${row.version})
          on conflict(plan_id, day, key) do nothing`);
      });
      break;
    }
  }
  const [updated] = (await activitiesFor(owner, "2000-01-01", "2999-12-31")).filter((x) => x.id === a.id);
  return { activity: present(updated), href, plan: await planView(owner, v) };
});

/** Add one activity to an existing plan. The rest of the plan is never changed. Shared with coaching (Phase 10A). */
export async function addActivity(owner: string, v: string, q: z.infer<typeof L.activityAdd>) {
  const row = await getPlan(owner);
  if (!row) throw new Problem(409, "Create a plan first");
  const profile = await loadProfile(owner);
  const today = todayIn(profile.timezone);
  if (q.day < today || daysBetween(today, q.day) >= HORIZON) throw new Problem(400, "Choose a day in the coming week");
  const locked = (await activitiesFor(owner, today, addDays(today, HORIZON - 1))).map((x) => ({ day: x.day, key: x.key, minutes: x.minutes, status: x.status, kind: x.kind, ref: x.ref }));
  const input = await plannerInput(owner, v, profile, await loadEvidence(owner, profile), today, locked);
  const item = single(input, q.kind, q.day, new Set());
  if (!item) throw new Problem(409, "Nothing of that kind is available right now");
  const [{ n }] = await rows<{ n: number }>(sql`select coalesce(max(position),-1)::int + 1 n from learning_activities where plan_id=${row.id} and day=${q.day}::date`);
  const inserted = await rows<{ id: string; title: string }>(sql`insert into learning_activities(plan_id, owner, day, position, key, kind, skill, ref, title, detail, minutes, required, mode, reason, evidence, origin, version)
    values(${row.id}, ${owner}, ${q.day}::date, ${n}, ${item.key}, ${item.kind}, ${item.skill}, ${JSON.stringify(item.ref)}, ${item.title}, ${item.detail}, ${item.minutes}, true, ${item.mode},
    ${JSON.stringify(item.reason)}, ${JSON.stringify(item.evidence)}, 'learner', ${row.version}) on conflict(plan_id, day, key) do nothing returning id, title`);
  if (!inserted.length) throw new Problem(409, "That activity is already in your plan for this day");
  return inserted[0];
}
route("POST", "learning/activities", empty, L.activityAdd, L.learningPlan, async ({ owner, v, q }) => {
  await addActivity(owner, v, q);
  return planView(owner, v);
});

route("GET", "learning/diagnostics", empty, empty, L.diagnostics, ({ owner, v }) => diagnosticsFor(owner, v));
route("POST", "learning/diagnostics", empty, L.diagnosticStart, L.diagnosticResult, ({ owner, v, q }) => startDiagnostic(owner, v, q));

route("GET", "learning/review", empty, z.strictObject({ start: z.iso.date().optional() }), L.weeklyReview, async ({ owner, v, q }) => {
  const profile = await loadProfile(owner);
  const today = todayIn(profile.timezone);
  const start = q.start ?? addDays(today, 1 - weekday(today));
  if (weekday(start) !== 1) throw new Problem(400, "A week starts on Monday");
  await reconcile(owner, v, start, addDays(start, 6));
  return weeklyReviewFor(owner, v, profile, start);
});
route("GET", "learning/readiness", empty, empty, L.readiness, async ({ owner, v }) => readinessFor(owner, v, await loadProfile(owner)));

export { one };
