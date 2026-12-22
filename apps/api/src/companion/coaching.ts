import { createHash } from "node:crypto";
import * as c from "../../../../packages/contracts";
import type { Competency, EvidenceRef } from "../../../../packages/contracts/learning";
import { db, rows, sql } from "../../../../packages/database";
import { preferences } from "../assessments";
import { detail } from "../exams/service";
import { OBJECTIVE_COMPETENCIES, CRITERIA } from "../learning/evidence";
import { addActivity } from "../learning/routes";
import { getPlan, loadEvidence, loadProfile, todayIn } from "../learning/store";
import { Problem, route } from "../routes";
import { requireCompanion } from "./config";
import type { ReportResult } from "./contexts";
import { refuseDuringExam } from "./guard";
import { adviceFor, remediation, type Seen } from "./remediation";

/**
 * One next step, worked out from the learner's own records with the planner's thresholds. No model
 * is asked. Accepting opens the activity, and adds it to the plan only when the learner says so;
 * dismissing hides it until there is new evidence.
 */
type Step = c.CoachingStep & { /** Changes when the evidence does. */ fingerprint: string };
const DISMISSED_DAYS = 14;
const ACCEPTED_DAYS = 3;
const MIN_DUE = 5;

const fingerprint = (...parts: (string | number | null)[]) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32);
const CONFIDENCE = { none: "limited", low: "limited", moderate: "moderate", high: "good" } as const;
const SKILL = { reading: "Reading", listening: "Listening", writing: "Writing", speaking: "Speaking", language: "Language" } as const;
/** "Matching headings" inside a sentence; names such as True/False/Not Given keep their capitals. */
const lower = (s: string) => (/^[A-Z][a-z]+\/[A-Z]/.test(s) ? s : s.replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase()));

const evidenceOf = (list: EvidenceRef[], standing: c.CoachingEvidence["standing"]): c.CoachingEvidence[] =>
  list.slice(0, 3).map((e) => ({ label: e.label, detail: e.at ? e.at.slice(0, 10) : "", href: e.href ?? null, standing }));

/** The sentence under the title: what was seen, and how much it proves. */
function why(x: Competency) {
  const m = x.measure;
  if (m?.kind === "accuracy") return `${m.correct} of ${m.total} correct over ${x.sources} ${x.sources === 1 ? "session" : "sessions"}.`;
  if (m?.kind === "ai_band") return `${m.reports === 1 ? "One AI estimate puts" : `${m.reports} AI estimates put`} this below your other criteria (middle estimate ${m.median.toFixed(1)}).${m.reports < 3 ? " That is too little to call it a settled weakness." : ""}`;
  if (m?.kind === "recall") return `You recalled ${m.recalled} of ${m.reviews} reviewed words.`;
  return x.note;
}

async function practiceHref(owner: string, skill: "writing" | "speaking") {
  if (skill === "writing") return "/writing";
  return (await preferences(owner)).speakingAudio ? "/speaking/examiner" : "/speaking";
}

/** What the evidence for a competency amounts to, in the terms of the remediation catalogue. */
async function seenIn(owner: string, x: Competency): Promise<Seen> {
  if (x.measure?.kind === "accuracy") return { times: x.measure.total - x.measure.correct, sessions: x.measure.missedIn ?? 0, corroborated: true };
  const names = CRITERIA.find((k) => k.id === x.id)?.criteria ?? [];
  // Reports where this criterion was the lowest; only those of two reviewers corroborate it.
  const reports = await rows<{ session: string; answer: string; result: ReportResult & { dual?: boolean } }>(sql`
    select r.session_id session, r.id answer, j.result from assessment_jobs j join submission_revisions r on r.id = j.revision_id
    where j.owner = ${owner} and j.skill = ${x.skill} and j.result is not null and j.finished > now() - interval '90 days' order by j.finished desc limit 12`);
  const low = reports.filter(({ result }) => {
    const all = (result.criteria ?? []).filter((c) => c.band !== null);
    const mine = all.find((c) => names.includes(c.criterion));
    return mine && all.every((c) => (c.band as number) >= (mine.band as number)) && all.some((c) => (c.band as number) > (mine.band as number));
  });
  const dual = low.filter((r) => r.result.dual);
  const count = (list: typeof low) => ({ times: new Set(list.map((r) => r.answer)).size, /* the same answer marked twice is one */ sessions: new Set(list.map((r) => r.session)).size });
  return count(dual).times >= 2 ? { ...count(dual), corroborated: true } : { ...count(low), corroborated: false };
}

/** A step for one of the planner's competencies; null when there is nothing to practise for it. */
export async function stepFor(owner: string, x: Competency): Promise<Step | null> {
  const base = { key: x.id, skill: x.skill, remediation: await adviceFor(x.id, await seenIn(owner, x)), why: why(x), confidence: CONFIDENCE[x.confidence], fingerprint: fingerprint(x.id, x.state, x.samples) };
  const objective = OBJECTIVE_COMPETENCIES.find((o) => o.id === x.id);
  const resource = await remediation.source.find({ competency: x.id, skill: x.skill, topic: x.name });
  if (objective)
    return { ...base, kind: "practice", title: `Practise ${lower(objective.name)} in ${SKILL[x.skill]}`, minutes: 20, evidence: evidenceOf(x.refs, "learner_record"), href: `/exams?skill=${objective.skill}&type=${objective.types[0]}#question-types`, plan: `${objective.skill}_practice`, resource };
  const criterion = CRITERIA.find((k) => k.id === x.id);
  if (criterion) {
    // A grammar or vocabulary weakness starts with the lesson when there is one; the others start with a new answer.
    const lesson = resource && (x.id.endsWith(".grammar") || x.id.endsWith(".lexical"));
    return {
      ...base, kind: lesson ? (x.id.endsWith(".grammar") ? "grammar" : "lesson") : criterion.skill, title: lesson ? `Study: ${resource.title}` : `Work on ${criterion.name} in a new ${criterion.skill === "writing" ? "essay" : "answer"}`,
      minutes: lesson ? 15 : criterion.skill === "writing" ? 40 : 15, evidence: evidenceOf(x.refs, "ai_estimate"), href: lesson ? resource.href : await practiceHref(owner, criterion.skill), plan: lesson ? null : `${criterion.skill}_practice`, resource: lesson ? null : resource,
    };
  }
  if (x.id === "language.retention") return { ...base, kind: "vocabulary", title: "Review your vocabulary deck", minutes: 10, evidence: [], href: "/vocabulary/review", plan: "vocabulary_review", resource: null };
  return resource ? { ...base, kind: x.id === "language.grammar" ? "grammar" : "lesson", title: `Study: ${resource.title}`, minutes: 15, evidence: evidenceOf(x.refs, "learner_record"), href: resource.href, plan: null, resource: null } : null;
}

async function candidates(owner: string): Promise<Step[]> {
  const profile = await loadProfile(owner);
  const evidence = await loadEvidence(owner, profile);
  const CONF = { none: 0, low: 1, moderate: 2, high: 3 };
  const focus = (s: string) => (profile.focus.includes(s as "reading") ? 1 : 0);
  const weak = evidence.competencies
    .filter((x) => x.state === "needs_work")
    .sort((a, b) => focus(b.skill) - focus(a.skill) || CONF[b.confidence] - CONF[a.confidence] || (b.trend === "declining" ? 1 : 0) - (a.trend === "declining" ? 1 : 0) || String(b.last).localeCompare(String(a.last)) || a.id.localeCompare(b.id));
  const steps: Step[] = [];
  for (const x of weak) {
    const s = await stepFor(owner, x);
    if (s) steps.push(s);
  }
  const [{ due }] = await rows<{ due: number }>(sql`select count(*)::int due from cards where owner = ${owner} and not suspended and due <= now()`);
  if (due >= MIN_DUE && !steps.some((s) => s.kind === "vocabulary"))
    steps.push({ key: "language.due", kind: "vocabulary", skill: "language", title: `Review ${due} due words`, why: "They are due today. A short review now keeps them in memory.", minutes: Math.min(15, Math.max(3, Math.ceil(due / 6))), evidence: [{ label: "Your vocabulary deck", detail: `${due} due`, href: "/vocabulary/review", standing: "learner_record" }], confidence: "good", href: "/vocabulary/review", plan: "vocabulary_review", resource: null, fingerprint: fingerprint("due", todayIn(profile.timezone)) });
  const [mistakes] = await rows<{ session: string; n: number }>(sql`
    select session_id session, count(*) filter (where correct = false)::int n from (
      select distinct on (a.session_id, a.activity) a.session_id, a.correct from wb_attempts a join wb_sessions s on s.id = a.session_id where s.owner = ${owner} order by a.session_id, a.activity, a.id desc) t
    group by session_id having count(*) filter (where correct = false) > 0 order by n desc limit 1`);
  if (mistakes)
    steps.push({ key: "workbook.mistakes", kind: "lesson", skill: "language", title: `Correct ${mistakes.n} Workbook ${mistakes.n === 1 ? "mistake" : "mistakes"}`, why: "Your latest answer to these was wrong. Trying again is the quickest way to fix them.", minutes: Math.min(20, 3 * mistakes.n), evidence: [{ label: "Your Workbook", detail: `${mistakes.n} open`, href: "/workbook/review", standing: "learner_record" }], confidence: "good", href: "/workbook/review", plan: null, resource: null, fingerprint: fingerprint("mistakes", mistakes.session, mistakes.n) });
  // Without evidence there is no weakness to name: say so, and suggest the practice that would tell most.
  for (const skill of ["reading", "writing", "listening", "speaking"] as const) {
    const own = evidence.competencies.filter((x) => x.skill === skill);
    if (own.length && own.every((x) => x.state === "insufficient"))
      steps.push({ key: `start.${skill}`, kind: skill === "writing" || skill === "speaking" ? skill : "practice", skill, title: `Do one ${SKILL[skill]} practice`, why: `There is not enough ${SKILL[skill]} work yet to say what you need. One practice starts to show it.`, minutes: skill === "writing" ? 40 : skill === "speaking" ? 15 : 20, evidence: [], confidence: "limited", href: skill === "writing" || skill === "speaking" ? await practiceHref(owner, skill) : `/${skill}`, plan: `${skill}_practice`, resource: null, fingerprint: fingerprint("start", skill, own.reduce((n, x) => n + x.samples, 0)) });
  }
  return steps;
}

/** Leave out what the learner answered already, unless the evidence has changed since. */
async function undecided(owner: string, steps: Step[]) {
  const decided = await rows<{ key: string; evidence: string }>(sql`
    select distinct on (key, evidence) key, evidence, decision from coaching_decisions where owner = ${owner}
      and created > now() - make_interval(days => case decision when 'dismissed' then ${DISMISSED_DAYS}::int else ${ACCEPTED_DAYS}::int end) order by key, evidence, created desc`);
  return steps.filter((s) => !decided.some((d) => d.key === s.key && d.evidence === s.fingerprint));
}
const shown = ({ fingerprint: _f, ...s }: Step): c.CoachingStep => s;

export async function coachingFor(owner: string): Promise<c.Coaching> {
  const [all, plan] = await Promise.all([candidates(owner), getPlan(owner)]);
  const open = await undecided(owner, all);
  return { step: open[0] ? shown(open[0]) : null, others: open.slice(1, 4).map(shown), hasPlan: Boolean(plan && !plan.paused), note: open.length ? null : all.length ? "You have answered every suggestion. New results bring new ones." : "Nothing stands out in your results right now. Carry on with your plan." };
}

/** What a finished mock says: everything already known, with AI estimates added as they arrive. */
async function reviewOf(owner: string, id: string): Promise<{ review: c.ExamReview; steps: Step[] }> {
  const e = await detail(owner, id);
  if (!e.results) throw new Problem(409, "The review opens when the exam is finished");
  const parts = e.results.components;
  const steps: Step[] = [];
  const objective: c.ExamReview["objective"] = [];
  const criteria: c.ExamReview["criteria"] = [];
  for (const p of parts) {
    if (p.objective && (p.skill === "reading" || p.skill === "listening")) {
      const skill = p.skill;
      // A paper left mostly blank says something about time, not about one question type.
      const { unanswered, maximum } = p.objective;
      const blank = unanswered > maximum / 2;
      const weak = blank ? undefined : p.objective.types.filter((t) => t.total >= 3 && t.correct / t.total < 0.6).sort((a, b) => a.correct / a.total - b.correct / b.total)[0];
      objective.push({ skill, raw: p.objective.raw, maximum: p.objective.maximum, weakest: weak ? `${weak.name}: ${weak.correct} of ${weak.total}` : null });
      const known = weak && OBJECTIVE_COMPETENCIES.find((o) => o.skill === skill && o.types.includes(weak.type as "headings"));
      const evidence = [{ label: e.title, detail: `${SKILL[skill]} ${p.objective.raw} of ${maximum}, ${unanswered} left blank`, href: `/exams/${id}#section-${p.position}`, standing: "learner_record" as const }];
      if (blank)
        steps.push({ key: `${skill}.finishing`, kind: "practice", skill, title: `Practise answering every ${SKILL[skill]} question`, why: `${unanswered} of ${maximum} questions were left blank, so this mock cannot show which types are difficult. A wrong answer costs nothing: always write something.`, minutes: 20, evidence, confidence: "limited", href: `/${skill}`, plan: `${skill}_practice`, resource: null, fingerprint: fingerprint(`${skill}.finishing`, id) });
      if (weak && known)
        steps.push({ key: known.id, kind: "practice", skill, title: `Practise ${lower(weak.name)} in ${SKILL[skill]}`, why: `${weak.correct} of ${weak.total} correct in this mock.${unanswered >= 4 ? ` ${unanswered} questions were left blank; there is no penalty for a wrong answer.` : ""}`, minutes: 20, evidence, confidence: weak.total >= 8 ? "moderate" : "limited", href: `/exams?skill=${skill}&type=${weak.type}#question-types`, plan: `${skill}_practice`, resource: await remediation.source.find({ competency: known.id, skill, topic: weak.name }), remediation: await adviceFor(known.id, { times: weak.total - weak.correct, sessions: 1, corroborated: true }), fingerprint: fingerprint(known.id, id) });
    }
    if (p.productive && (p.skill === "writing" || p.skill === "speaking")) {
      const skill = p.skill;
      const known = p.productive.criteria.filter((x) => x.band !== null).sort((a, b) => (a.band as number) - (b.band as number));
      criteria.push(...known.map((x) => ({ skill, name: x.name, band: x.band as number })));
      const low = known[0];
      const competency = low && (known.at(-1)?.band as number) - (low.band as number) >= 0.5 ? CRITERIA.find((k) => k.skill === skill && k.criteria.includes(low.criterion)) : undefined;
      if (low && competency) {
        const resource = await remediation.source.find({ competency: competency.id, skill, topic: low.name });
        const report = p.productive.items.find((i) => i.assessment)?.assessment;
        steps.push({ key: competency.id, kind: skill, skill, title: `Work on ${low.name} in ${SKILL[skill]}`, why: `The lowest ${SKILL[skill]} criterion in this mock's AI estimates (${low.band?.toFixed(1)}). One mock does not settle it.`, minutes: skill === "writing" ? 40 : 15, evidence: [{ label: "AI estimate", detail: `${low.name} ${low.band?.toFixed(1)}`, href: report ? `/assessments/${report}` : null, standing: "ai_estimate" }], confidence: "limited", href: await practiceHref(owner, skill), plan: `${skill}_practice`, resource, remediation: await adviceFor(competency.id, { times: 1, sessions: 1, corroborated: false }), fingerprint: fingerprint(competency.id, id) });
      }
    }
  }
  const linked = parts.flatMap((p) => (p.productive?.items ?? []).filter((i) => i.assessment).map((i) => ({ id: i.assessment as string, label: `${SKILL[p.skill]} ${i.label}` })));
  const reports = linked.length ? await rows<{ id: string; result: ReportResult }>(sql`select id, result from assessment_jobs where owner = ${owner} and id = any(${`{${linked.map((l) => l.id).join(",")}}`}::uuid[]) and result is not null`) : [];
  const disagreements = linked.flatMap((l) => (reports.find((r) => r.id === l.id)?.result.disagreements ?? []).slice(0, 2).map((detail) => ({ label: l.label, detail, href: `/assessments/${l.id}` })));
  const waiting = e.results.assess.running + (e.results.assess.requested ? e.results.assess.waiting : 0);
  const m = e.results.assess.minutes;
  return {
    steps,
    review: {
      exam: id, complete: waiting === 0, objective, criteria, disagreements: disagreements.slice(0, 4), steps: (await undecided(owner, steps)).slice(0, 3).map(shown),
      pending: waiting ? `${waiting} AI ${waiting === 1 ? "estimate is" : "estimates are"} still being prepared${m ? `, about ${m[0]}–${m[1]} minutes. It can take longer when the queue is busy` : ""}. What you see here is already final.` : null,
    },
  };
}

route("GET", "coaching", c.empty, c.empty, c.coaching, async ({ owner }) => {
  requireCompanion(owner);
  await refuseDuringExam(owner, "Coaching");
  return coachingFor(owner);
});
route("GET", "coaching/exams/:id", c.sessionId, c.empty, c.examReview, async ({ owner, p }) => {
  requireCompanion(owner);
  await refuseDuringExam(owner, "Coaching");
  return (await reviewOf(owner, p.id)).review;
});
route("POST", "coaching/decisions", c.empty, c.coachingDecision, c.coachingOutcome, async ({ owner, v, q }) => {
  requireCompanion(owner);
  await refuseDuringExam(owner, "Coaching");
  // The step comes from the server's own list: the request only names it.
  const step = (q.exam ? (await reviewOf(owner, q.exam)).steps : await candidates(owner)).find((s) => s.key === q.key);
  if (!step) throw new Problem(404, "This suggestion is no longer current");
  let activity: { id: string; title: string } | null = null;
  const shownStep = JSON.stringify(shown(step));
  let message = q.decision === "dismissed" ? "Put aside. It can come back in two weeks, or when your results change." : "";
  if (q.decision === "accepted" && q.schedule) {
    const kind = step.plan;
    if (!kind) throw new Problem(400, "This step cannot be added to the plan");
    const day = todayIn((await loadProfile(owner)).timezone);
    // A second click, or a second tab, gets the activity the first one added.
    activity = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`atlas-coaching-${owner}`}))`);
      const [before] = await rows<{ id: string; title: string }>(sql`select a.id, a.title from coaching_decisions d join learning_activities a on a.id = d.activity_id
        where d.owner = ${owner} and d.key = ${step.key} and d.evidence = ${step.fingerprint} and d.decision = 'accepted' and a.day = ${day}::date order by d.created desc limit 1`, tx);
      if (before) return before;
      const added = await addActivity(owner, v, { day, kind } as Parameters<typeof addActivity>[2]);
      await tx.execute(sql`insert into coaching_decisions(owner, key, decision, evidence, recommendation, activity_id) values(${owner}, ${step.key}, 'accepted', ${step.fingerprint}, ${shownStep}, ${added.id})`);
      return added;
    });
    message = `Added to today: ${activity.title}. Nothing else in your plan changed.`;
  } else await db.execute(sql`insert into coaching_decisions(owner, key, decision, evidence, recommendation) values(${owner}, ${step.key}, ${q.decision}, ${step.fingerprint}, ${shownStep})`);
  return { href: q.decision === "accepted" && !q.schedule ? step.href : null, scheduled: Boolean(activity), message, coaching: await coachingFor(owner) };
});
