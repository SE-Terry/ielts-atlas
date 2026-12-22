/**
 * Deterministic study planner (Phase 7). Pure: the same input always gives the same plan. No
 * database, no AI, no clock (the caller passes `today`). See docs/phase7-recommendation-engine.md.
 *
 * Order of work per study day: resume open work, due vocabulary, Workbook mistakes, the chosen
 * programme's next step, the day's skill practice (weighted rotation), targeted reinforcement,
 * then reading back the newest AI feedback. Items that do not fit the learner's minutes are kept
 * but marked optional. Rest days carry no required work.
 */
import { createHash } from "node:crypto";
import type {
  ActivityKind,
  ActivityRef,
  Competency,
  DayPlan,
  Evidence,
  EvidenceRef,
  ExamSkill,
  LearningFields,
  LearningSkill,
  Priority,
  Programme,
  Reason,
  Stage,
} from "../../../../packages/contracts/learning";
import { type BookInfo, type CourseInfo, recommendProgramme } from "./programmes";
import { type QuestionType, typeName } from "./evidence";

export const SKILLS: ExamSkill[] = ["reading", "listening", "writing", "speaking"];
const NAME: Record<LearningSkill, string> = { reading: "Reading", listening: "Listening", writing: "Writing", speaking: "Speaking", language: "Vocabulary and grammar" };

/** Default minutes when the learner has no history for that kind of task. */
export const DEFAULT_MINUTES = {
  readingPassage: 20,
  readingPaper: 60,
  listening: 12,
  writing1: 20,
  writing2: 40,
  speaking1: 6,
  speaking2: 6,
  speaking3: 8,
  lesson: 20,
  workbookReview: 10,
  textbook: 25,
  feedback: 10,
  diagnostic: 25,
  secondsPerCard: 20,
};

export type Candidate = {
  id: string;
  skill: ExamSkill;
  title: string;
  detail: string;
  minutes: number;
  types: QuestionType[];
  /** Writing task or Speaking part */
  task?: number;
  index?: number | null;
  paper?: boolean;
};
export type CourseState = CourseInfo & {
  version: number;
  session: string | null;
  active: boolean;
  next: { lesson: string; title: string; minutes: number } | null;
  mistakes: number;
  remainingMinutes: number;
};
export type Locked = { day: string; key: string; minutes: number; status: string; kind: ActivityKind; ref: ActivityRef };
export type PlannerProfile = LearningFields & {
  module: "Academic" | "General Training" | null;
  target: number | null;
  exam: string | null;
  preferred: ExamSkill[];
};
export type EngineInput = {
  seed: string;
  today: string;
  horizon: number;
  profile: PlannerProfile;
  ai: { writing: boolean; speakingAudio: boolean };
  evidence: Evidence;
  candidates: Candidate[];
  exposure: Record<string, { count: number; last: string }>;
  lastPractised: Partial<Record<ExamSkill, string>>;
  open: { id: string; skill: ExamSkill; title: string; started: string }[];
  courses: CourseState[];
  books: BookInfo[];
  vocab: { due: number; cards: number; dueOn: Record<string, number>; secondsPerCard: number | null };
  durations: Partial<Record<string, number>>;
  reports: { id: string; skill: "writing" | "speaking"; at: string; reviewed: boolean; priorities: string[] }[];
  diagnostics: ExamSkill[];
  aiMedian: number | null;
  /** Phase 8: exam kinds that can be composed from approved material now, and the last one finished. */
  mocks?: { last: string | null; minutes: Partial<Record<"full" | ExamSkill, number>> };
  locked: Locked[];
};
export type PlanItem = {
  key: string;
  kind: ActivityKind;
  skill: LearningSkill | null;
  ref: ActivityRef;
  title: string;
  detail: string | null;
  minutes: number;
  required: boolean;
  mode: "scored" | "ai_optional" | "guided" | "review" | "reference";
  reason: Reason;
  evidence: EvidenceRef[];
  href: string | null;
};
export type EngineDay = Omit<DayPlan, "activities" | "planned"> & { items: PlanItem[] };
export type EngineOutput = {
  stage: Stage["id"];
  stages: Stage[];
  priorities: Priority[];
  programme: Programme;
  constraints: string[];
  days: EngineDay[];
};

const hash = (s: string) => Number.parseInt(createHash("sha256").update(s).digest("hex").slice(0, 8), 16);
export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** ISO weekday 1 (Monday) to 7 (Sunday). */
export const weekday = (iso: string) => ((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

const CONF = { none: 0, low: 0.5, moderate: 1, high: 1.25 } as const;
const isStudyDay = (p: PlannerProfile, day: string) =>
  !p.unavailable.includes(day) && (p.days.length ? p.days.includes(weekday(day)) : true);
const budgetOf = (p: PlannerProfile) => p.minutes ?? 30;

/* --------------------------------------------------------------- priorities */

function weakest(evidence: Evidence, skill: LearningSkill) {
  return evidence.competencies
    .filter((c) => c.skill === skill && c.state === "needs_work")
    .sort((a, b) => CONF[b.confidence] - CONF[a.confidence] || b.samples - a.samples)[0];
}
const ref = (c: Competency): EvidenceRef[] => c.refs.slice(0, 3);

export function priorities(input: EngineInput): Priority[] {
  const { profile: p, evidence } = input;
  const list: Priority[] = [];
  const skills: LearningSkill[] = [...SKILLS, "language"];
  for (const skill of skills) {
    const comps = evidence.competencies.filter((c) => c.skill === skill);
    const known = comps.filter((c) => c.state !== "insufficient");
    const needs = weakest(evidence, skill);
    let weight = 1;
    let reason: Reason;
    if (needs) {
      weight += 1.5 * CONF[needs.confidence];
      reason = { code: "evidence.needs_work", text: `${needs.name}: ${needs.note}`, personalized: true };
    } else if (!known.length) {
      weight += skill === "language" ? 0 : 0.5;
      reason = { code: "evidence.none", text: `No settled evidence for ${NAME[skill].toLowerCase()} yet, so practice here also shows where you stand.`, personalized: false };
    } else if (known.every((c) => c.state === "strength")) {
      weight -= 0.4;
      reason = { code: "evidence.strength", text: `Your ${NAME[skill].toLowerCase()} evidence is strong so far; kept in the mix so it stays that way.`, personalized: true };
    } else reason = { code: "evidence.developing", text: `${NAME[skill]} is developing; steady practice.`, personalized: true };
    if (skill !== "language" && p.focus.includes(skill as ExamSkill)) {
      weight += 1;
      reason = { ...reason, text: `You asked to focus on ${NAME[skill].toLowerCase()}. ${reason.text}` };
    }
    if (skill !== "language" && p.skillTargets[skill as ExamSkill] !== undefined) weight += 0.25;
    if (skill === "language") {
      if (p.emphasis === "vocabulary") weight += 1.25;
      if (p.level === "starting") weight += 0.75;
      weight = Math.max(weight - 0.5, 0.25);
    } else {
      const last = input.lastPractised[skill as ExamSkill];
      if (!last || daysBetween(last.slice(0, 10), input.today) > 7) weight += 0.5;
      if (p.objective === "general" && skill === "writing") weight -= 0.25;
    }
    list.push({ skill, weight: Math.max(0.25, Math.round(weight * 100) / 100), reason });
  }
  return list.sort((a, b) => b.weight - a.weight || a.skill.localeCompare(b.skill));
}

/** Smooth weighted round-robin over the exam skills: deterministic and never starves a skill. */
export function rotation(prios: Priority[], slots: number, coverAll: boolean): ExamSkill[] {
  const ws = prios.filter((x) => x.skill !== "language") as (Priority & { skill: ExamSkill })[];
  const current = new Map(ws.map((w) => [w.skill, 0]));
  const total = ws.reduce((n, w) => n + w.weight, 0);
  const out: ExamSkill[] = [];
  for (let i = 0; i < slots; i++) {
    for (const w of ws) current.set(w.skill, (current.get(w.skill) ?? 0) + w.weight);
    const pick = [...ws].sort((a, b) => (current.get(b.skill) ?? 0) - (current.get(a.skill) ?? 0) || a.skill.localeCompare(b.skill))[0];
    current.set(pick.skill, (current.get(pick.skill) ?? 0) - total);
    out.push(pick.skill);
  }
  // A four-skill exam: with four or more slots, every skill appears at least once.
  if (coverAll && slots >= 4)
    for (const s of SKILLS)
      if (!out.includes(s)) {
        const counts = new Map<ExamSkill, number>();
        for (const x of out) counts.set(x, (counts.get(x) ?? 0) + 1);
        const most = [...counts].sort((a, b) => b[1] - a[1])[0][0];
        out[out.lastIndexOf(most)] = s;
      }
  return out;
}

/* --------------------------------------------------------------------- stages */

function stages(input: EngineInput, prios: Priority[], programme: Programme): { current: Stage["id"]; list: Stage[] } {
  const { profile: p, evidence } = input;
  const days = p.exam ? daysBetween(input.today, p.exam) : null;
  const needs = evidence.competencies.filter((c) => c.state === "needs_work" && CONF[c.confidence] >= 1);
  const known = new Set(evidence.competencies.filter((c) => c.state !== "insufficient").map((c) => c.skill));
  const foundation =
    (p.level === "starting" || (p.official && p.official.overall < 4.5)) ||
    (["unsure", null].includes(p.level) && !p.official && known.size === 0 && input.courses.every((c) => !c.enrolled));
  let current: Stage["id"];
  let why: string;
  if (days !== null && days >= 0 && days <= 10) {
    current = "E";
    why = `Your exam is ${days === 0 ? "today" : `in ${days} ${days === 1 ? "day" : "days"}`}: consolidate rather than start new material.`;
  } else if (days !== null && days >= 0 && days <= 42) {
    current = "D";
    why = `Your exam is in ${days} days: more timed practice and familiar task formats.`;
  } else if (needs.length) {
    current = "C";
    why = `Your evidence points to specific areas to work on: ${needs.slice(0, 2).map((c) => c.name.toLowerCase()).join("; ")}.`;
  } else if (foundation) {
    current = "A";
    why = p.level === "starting" ? "You described your English as still building its foundations." : "There is little evidence yet, so the plan starts with orientation and foundations.";
  } else {
    current = "B";
    why = "No pressing weak area and no near exam date: broad skill development.";
  }
  const diag = input.diagnostics;
  const vocabStarted = input.vocab.cards > 0;
  const courseDone = input.courses.filter((c) => c.finished).length;
  const enrolled = input.courses.filter((c) => c.enrolled);
  const practised = SKILLS.filter((s) => input.lastPractised[s]);
  const reports = input.reports.length;
  const list: Stage[] = [
    {
      id: "A",
      title: "Orientation and foundations",
      summary: "Your profile, optional diagnostics, everyday vocabulary and grammar, and a first book or programme.",
      status: "ahead",
      why: null,
      milestones: [
        { label: "Learning profile set", done: p.onboarding.status === "completed", detail: null },
        { label: "Optional diagnostics", done: diag.length >= 2, detail: diag.length ? `${diag.length} of 4 skills done` : "None yet (optional)" },
        { label: "Vocabulary deck started", done: vocabStarted, detail: vocabStarted ? `${input.vocab.cards} words` : null },
        { label: `Started ${programme.primary.title}`, done: programme.primary.kind === "practice" ? practised.length > 0 : enrolled.length > 0 || input.books.some((b) => b.started && b.id === programme.primary.id), detail: null },
      ],
    },
    {
      id: "B",
      title: "Skill development",
      summary: "Technique for each paper: reading strategies, listening for detail, writing structure, speaking fluency.",
      status: "ahead",
      why: null,
      milestones: [
        ...SKILLS.map((s) => ({ label: `${NAME[s]} practised`, done: practised.includes(s), detail: input.lastPractised[s] ? `Last ${input.lastPractised[s]?.slice(0, 10)}` : null })),
        { label: "A guided course in progress or finished", done: enrolled.length > 0, detail: courseDone ? `${courseDone} finished` : null },
      ],
    },
    {
      id: "C",
      title: "Targeted practice",
      summary: "Work on what your own results show: question types, criteria and recurring mistakes.",
      status: "ahead",
      why: null,
      milestones: [
        { label: "AI feedback on Writing or Speaking (optional)", done: reports > 0, detail: reports ? `${reports} ${reports === 1 ? "report" : "reports"}` : null },
        { label: "Weak areas identified from evidence", done: needs.length > 0, detail: needs.length ? needs.slice(0, 3).map((c) => c.name).join("; ") : "Needs more evidence" },
        { label: "Recurring mistakes reviewed", done: evidence.patterns.length > 0 && input.courses.every((c) => c.mistakes === 0), detail: evidence.patterns.length ? `${evidence.patterns.length} recurring ${evidence.patterns.length === 1 ? "pattern" : "patterns"}` : null },
      ],
    },
    {
      id: "D",
      title: "Exam preparation",
      summary: "Timed practice in the test frame, every question format you can meet, balanced across the four skills.",
      status: "ahead",
      why: null,
      milestones: [
        { label: "Exam date set", done: Boolean(p.exam), detail: p.exam },
        { label: "All four skills practised in the last two weeks", done: SKILLS.every((s) => input.lastPractised[s] && daysBetween(input.lastPractised[s]?.slice(0, 10) as string, input.today) <= 14), detail: null },
      ],
    },
    {
      id: "E",
      title: "Consolidation",
      summary: "Review what you have done, keep vocabulary fresh and check the evidence for each skill.",
      status: "ahead",
      why: null,
      milestones: [
        { label: "Vocabulary reviews up to date", done: vocabStarted && input.vocab.due === 0, detail: input.vocab.due ? `${input.vocab.due} due` : null },
        { label: "Readiness checked", done: false, detail: "See Readiness" },
      ],
    },
  ];
  const order = ["A", "B", "C", "D", "E"];
  for (const s of list) {
    s.status = s.id === current ? "current" : order.indexOf(s.id) < order.indexOf(current) ? "earlier" : "ahead";
    if (s.id === current) s.why = why;
  }
  void prios;
  return { current, list };
}

/* -------------------------------------------------------------------- items */

function practiceItem(c: Candidate, reason: Reason, evidence: EvidenceRef[], input: EngineInput, timed: boolean): PlanItem {
  const observed = input.durations[c.skill];
  const minutes = Math.round(observed && observed > c.minutes * 0.5 && observed < c.minutes * 2 ? observed : c.minutes);
  const assessed = (c.skill === "writing" && input.ai.writing) || (c.skill === "speaking" && input.ai.speakingAudio);
  return {
    key: `practice:${c.id}:${c.index ?? ""}`,
    kind: `${c.skill}_practice` as ActivityKind,
    skill: c.skill,
    ref: { id: c.id, index: c.index ?? null, timed },
    title: c.title,
    detail: `${c.detail}${timed ? " · test timing" : ""}${assessed ? " · AI feedback available on request" : ""}`,
    minutes,
    required: true,
    mode: c.skill === "reading" || c.skill === "listening" ? "scored" : assessed ? "ai_optional" : "review",
    reason,
    evidence,
    href: null,
  };
}

/** Pick a resource: matching question types first, never-seen before seen, then a stable hash. */
function choose(
  input: EngineInput,
  skill: ExamSkill,
  used: Set<string>,
  day: string,
  prefer?: QuestionType[],
  task?: number,
): Candidate | null {
  const pool = input.candidates.filter((c) => c.skill === skill && !used.has(c.id) && (task === undefined || c.task === task));
  if (!pool.length) return null;
  const score = (c: Candidate) => {
    const seen = input.exposure[c.id];
    const match = prefer?.length ? c.types.filter((t) => prefer.includes(t)).length : 0;
    return (match ? 0 : 1) * 1e6 + (seen ? 1e5 + seen.count * 1e3 : 0) + (hash(`${input.seed}:${day}:${c.id}`) % 1000);
  };
  return [...pool].sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id))[0];
}

const TYPE_OF: Record<string, QuestionType[]> = {
  "reading.main_ideas": ["headings"],
  "reading.verification": ["verification"],
  "reading.matching": ["matching"],
  "reading.detail": ["completion", "short_answer", "labelling"],
  "reading.choice": ["choice"],
  "listening.detail": ["completion", "short_answer"],
  "listening.matching": ["matching"],
  "listening.choice": ["choice"],
  "listening.labelling": ["labelling"],
};

/** Task 2 takes about 40 minutes: on shorter study days Task 1 fits the learner's time. */
function writingTask(input: EngineInput, weak: Competency | undefined): number {
  if (budgetOf(input.profile) < DEFAULT_MINUTES.writing2 + 5) return 1;
  if (weak?.id === "writing.task") return 2;
  return input.profile.objective === "general" ? 1 : 2;
}

/**
 * `short`: prefer the shortest task of the skill (Writing Task 1, Speaking Part 1), used for
 * foundation learners and when only a little time is left in the week.
 */
function skillPractice(input: EngineInput, skill: ExamSkill, day: string, used: Set<string>, prios: Priority[], timed: boolean, short = false): PlanItem | null {
  const weak = weakest(input.evidence, skill);
  const prio = prios.find((x) => x.skill === skill) as Priority;
  let prefer: QuestionType[] | undefined;
  let task: number | undefined;
  if (weak && TYPE_OF[weak.id]) prefer = TYPE_OF[weak.id];
  if (skill === "writing") task = short ? 1 : writingTask(input, weak);
  if (skill === "speaking") task = short ? 1 : weak?.id === "speaking.fluency" ? 2 : [1, 2, 3][hash(`${input.seed}:${day}:part`) % 3];
  const c = choose(input, skill, used, day, prefer, task) ?? choose(input, skill, used, day);
  if (!c) return null;
  used.add(c.id);
  let reason: Reason = prio.reason;
  let evidence: EvidenceRef[] = [];
  if (weak) {
    const matched = prefer && c.types.some((t) => prefer?.includes(t));
    reason = {
      code: matched ? "remediate.question_type" : `remediate.${weak.id}`,
      text: matched
        ? `Includes ${prefer?.map((t) => typeName[t].toLowerCase()).join(" and ")} questions: ${weak.note}`
        : skill === "writing" || skill === "speaking"
          ? `${weak.name} came out lowest in your AI feedback. ${weak.note}`
          : `${weak.name}: ${weak.note}`,
      personalized: true,
    };
    evidence = ref(weak);
  } else if (input.exposure[c.id]) {
    reason = { ...reason, text: `${reason.text} Every ${NAME[skill].toLowerCase()} task in the bank has been practised once, so this one is a repeat.` };
  }
  return practiceItem(c, reason, evidence, input, timed);
}

/**
 * Where textbook sessions open, from verified data only. Applied after a week is fully arranged,
 * and again whenever a stored plan is shown, so the wording always matches the reader:
 *   - a saved page: "Continue at page N". Only real reading progress ever says "continue";
 *   - an unopened book: sessions up to and including the first required one open at the first
 *     verified unit start; later ones say they follow it. Each carries the unit start, so any of
 *     them opens correctly if the learner begins there.
 * `sessions` must be in day order. Audio is mentioned only as available or not; nothing is claimed
 * about exercises inside the pages.
 */
export function placeTextbooks<T extends Pick<PlanItem, "kind" | "ref" | "detail" | "required">>(books: BookInfo[], sessions: T[]) {
  for (const book of books) {
    const own = sessions.filter((x) => x.kind === "textbook_study" && x.ref.id === book.id);
    if (!own.length) continue;
    const units = book.units ?? [];
    const audio = book.audio === undefined ? "" : book.audio > 0 ? " · audio in the reader" : " · no audio available for this book here";
    const page = book.page;
    if ((page && book.resource) || book.started) {
      const unit = page ? units.filter((u) => u.page <= page).at(-1) : undefined;
      const text = page && book.resource ? `Continue at page ${page}${unit ? ` (${unit.label})` : ""}` : "Continue where you left off";
      for (const x of own) {
        x.ref = { id: book.id };
        x.detail = text + audio;
      }
      continue;
    }
    const start = book.resource ? units[0] : undefined;
    const starter = Math.max(0, own.findIndex((x) => x.required));
    for (const [i, x] of own.entries()) {
      x.ref = start && book.resource ? { id: book.id, resource: book.resource, page: start.page } : { id: book.id };
      x.detail = (i > starter ? "Follows your first session in this book" : start ? `Opens at ${start.label}, page ${start.page}` : "Opens in the textbook reader") + audio;
    }
  }
}

/* ---------------------------------------------------------------------- plan */

export function plan(input: EngineInput): EngineOutput {
  const p = input.profile;
  const prios = priorities(input);
  const programme = recommendProgramme(p, p.target, input.books, input.courses, input.aiMedian);
  const { current, list } = stages(input, prios, programme);
  const constraints: string[] = [];
  const studyDays = Array.from({ length: input.horizon }, (_, i) => addDays(input.today, i)).filter((d) => isStudyDay(p, d));
  // "Only my focus skills": practice in other skills is never required (it may appear as optional).
  const exclusive = p.emphasis === "focus" && p.focus.length > 0;
  const inScope = (s: LearningSkill | null) => !exclusive || s === null || s === "language" || p.focus.includes(s as ExamSkill);
  const rot = rotation(exclusive ? prios.filter((x) => inScope(x.skill)) : prios, studyDays.length, p.objective !== "general" && !exclusive);
  const timed = current === "D" || current === "E";
  const used = new Set(input.locked.map((l) => l.ref.id).filter((x): x is string => Boolean(x)));
  const lockedKeys = new Set(input.locked.map((l) => `${l.day}|${l.key}`));
  const days: EngineDay[] = [];
  const minutes = budgetOf(p);
  if (!p.minutes) constraints.push("No daily study time set, so the plan assumes 30 minutes on study days. Set your own in Learning settings.");

  // Programme: which course or book carries the guided strand.
  const prim = programme.primary;
  const guided = p.style !== "practice" || input.courses.some((c) => c.enrolled && !c.finished);
  const book = prim.kind === "book" ? input.books.find((b) => b.id === prim.id) : undefined;
  const companion = book && !prim.available ? input.courses.find((c) => c.id === book.programme) : undefined;
  const course =
    input.courses.find((c) => c.enrolled && c.active && !c.finished) ??
    (prim.kind === "course" ? input.courses.find((c) => c.id === prim.id) : companion);

  if (p.exam) {
    const left = daysBetween(input.today, p.exam);
    if (left >= 0) {
      const available = Math.round((studyDays.length / input.horizon) * left * minutes);
      if (course && course.remainingMinutes > available * 0.6)
        constraints.push(
          `${course.title} has about ${Math.round(course.remainingMinutes / 60)} hours of lessons left and you have about ${Math.round(available / 60)} hours of study time before your exam. The plan keeps the course going but gives exam practice first. You can change your study time or date in Learning settings.`,
        );
      const gap = p.target !== null && input.aiMedian !== null ? p.target - input.aiMedian : 0;
      if (gap >= 1.5 && left < 60)
        constraints.push(`Your recent AI estimates sit about ${gap.toFixed(1)} bands below your target with ${left} days left. No plan can promise that gap closes; the plan concentrates on the criteria your feedback flags.`);
    }
  }

  let firstStudy = true;
  let rotIndex = 0;
  for (let i = 0; i < input.horizon; i++) {
    const day = addDays(input.today, i);
    const study = isStudyDay(p, day);
    const isToday = i === 0;
    const items: PlanItem[] = [];
    const push = (item: PlanItem | null) => {
      if (item && !lockedKeys.has(`${day}|${item.key}`) && !items.some((x) => x.key === item.key)) items.push(item);
    };
    // 1. Open practice (today only): finishing started work comes first.
    if (isToday)
      for (const o of input.open.slice(0, 2))
        push({
          key: `resume:${o.id}`,
          kind: "resume_practice",
          skill: o.skill,
          ref: { id: o.id },
          title: `Finish: ${o.title}`,
          detail: `Started ${o.started.slice(0, 10)}`,
          minutes: Math.round((input.durations[o.skill] ?? 15) / 2) || 10,
          required: true,
          mode: o.skill === "reading" || o.skill === "listening" ? "scored" : "review",
          reason: { code: "continue.open_practice", text: "You started this and have not submitted it yet.", personalized: true },
          evidence: [{ kind: "practice", id: o.id, label: "Open practice session", at: o.started, href: `/practice/${o.id}` }],
          href: `/practice/${o.id}`,
        });
    // 2. Vocabulary: the FSRS schedule decides what is due; the plan never moves a due date.
    const due = isToday ? input.vocab.due : (input.vocab.dueOn[day] ?? 0);
    if (due > 0) {
      const per = input.vocab.secondsPerCard ?? DEFAULT_MINUTES.secondsPerCard;
      const fit = Math.max(3, Math.min(15, Math.ceil((due * per) / 60)));
      const count = Math.min(due, Math.floor((fit * 60) / per));
      push({
        key: "vocabulary",
        kind: "vocabulary_review",
        skill: "language",
        ref: { id: null, count },
        title: count < due ? `Review ${count} of ${due} due words` : `Review ${due} due ${due === 1 ? "word" : "words"}`,
        detail: isToday ? "From your own deck, on its spaced-review schedule" : "Expected from your deck's schedule",
        minutes: fit,
        required: true,
        mode: "review",
        reason: { code: "vocabulary.due", text: `${due} ${due === 1 ? "card is" : "cards are"} due${isToday ? " today" : " on this day"} in your review schedule.`, personalized: true },
        evidence: [{ kind: "review", id: null, label: "Vocabulary schedule", at: null, href: "/vocabulary/review" }],
        href: "/vocabulary/review",
      });
    }
    if (study) {
      // 3. Workbook mistakes (today): revisit answers you got wrong.
      const mistakes = input.courses.filter((c) => c.mistakes > 0);
      if (isToday && mistakes.length)
        push({
          key: "workbook-review",
          kind: "workbook_review",
          skill: "language",
          ref: { id: mistakes[0].session, count: mistakes.reduce((n, c) => n + c.mistakes, 0) },
          title: `Revisit ${mistakes.reduce((n, c) => n + c.mistakes, 0)} Workbook ${mistakes.reduce((n, c) => n + c.mistakes, 0) === 1 ? "answer" : "answers"} to correct`,
          detail: mistakes.map((c) => c.title).join(", "),
          minutes: DEFAULT_MINUTES.workbookReview,
          required: true,
          mode: "scored",
          reason: { code: "mistakes.workbook", text: "Your latest attempt at these exercises was not correct; trying again while the lesson is fresh helps.", personalized: true },
          evidence: [{ kind: "workbook", id: mistakes[0].session, label: "Workbook answers to correct", at: null, href: "/workbook/review" }],
          href: "/workbook/review",
        });
      // 4. Guided strand: next lesson, starting a course, or a book.
      if (guided) {
        if (course?.enrolled && course.next)
          push({
            key: `lesson:${course.id}:${course.next.lesson}`,
            kind: "course_lesson",
            skill: "language",
            ref: { id: course.id, lesson: course.next.lesson },
            title: course.next.title,
            detail: `${course.title} · next lesson`,
            minutes: course.next.minutes,
            required: true,
            mode: "scored",
            reason: { code: "continue.course", text: `This is the next unfinished lesson in ${course.title}, which you are following.`, personalized: true },
            evidence: [{ kind: "course", id: course.id, label: course.title, at: null, href: course.session ? `/workbook/${course.session}` : null }],
            href: course.session ? `/workbook/${course.session}` : `/courses/${course.id}?version=${course.version}`,
          });
        else if (course && !course.enrolled && firstStudy)
          push({
            key: `course:${course.id}`,
            kind: "course_start",
            skill: "language",
            ref: { id: course.id },
            title: `Start ${course.title}`,
            detail: `Guided lessons · written for bands ${course.band}`,
            minutes: DEFAULT_MINUTES.lesson,
            required: true,
            mode: "scored",
            reason: {
              code: companion ? "programme.companion" : "programme.start",
              text: companion
                ? `${book?.title} is not available to read here yet; its companion programme covers similar ground.`
                : programme.primary.reasons[0] ?? "Suggested starting programme.",
              personalized: programme.basis !== "unknown",
            },
            evidence: [],
            href: `/courses/${course.id}?version=${course.version}`,
          });
        if (book && prim.available && (i % 2 === 0 || p.style === "textbook"))
          push({
            key: `book:${book.id}`,
            kind: "textbook_study",
            skill: null,
            ref: { id: book.id },
            title: `Study ${book.title}`,
            detail: null,
            minutes: Math.min(DEFAULT_MINUTES.textbook, p.sessionMinutes ?? DEFAULT_MINUTES.textbook),
            required: p.style === "textbook",
            mode: "guided",
            reason: { code: book.started ? "continue.textbook" : "programme.book", text: book.started ? `You have a reading position in ${book.title}.` : programme.primary.reasons[0] ?? "Suggested book.", personalized: book.started || programme.basis !== "unknown" },
            evidence: [],
            href: `/textbooks/${book.id}/reader`,
          });
      }
      // 5. The day's skill practice (weighted rotation).
      // When the rotation's activity does not fit what is left of a short day, the next skill in
      // rotation order whose activity fits is used instead, so short days still get real practice.
      const skill = rot[rotIndex++ % Math.max(1, rot.length)];
      if (skill) {
        const left = minutes - input.locked.filter((l) => l.day === day && ["planned", "in_progress", "completed"].includes(l.status)).reduce((n, l) => n + l.minutes, 0) - items.filter((x) => x.required).reduce((n, x) => n + x.minutes, 0);
        let chosen = skillPractice(input, skill, day, new Set(used), prios, timed);
        if (chosen && chosen.minutes > left)
          for (const other of [...new Set([...rot.slice(rotIndex % rot.length), ...rot])]) {
            const alt = other === skill ? null : skillPractice(input, other, day, new Set(used), prios, timed);
            if (alt && alt.minutes <= left) {
              chosen = alt;
              break;
            }
          }
        if (chosen?.ref.id) used.add(chosen.ref.id);
        push(chosen);
      }
      // 6. Targeted reinforcement in a second skill when there is clear evidence and time.
      const weakSkill = prios.find((x) => x.reason.code === "evidence.needs_work" && x.skill !== skill && x.skill !== "language" && inScope(x.skill));
      if (weakSkill && i % 2 === 1) push(skillPractice(input, weakSkill.skill as ExamSkill, day, used, prios, timed));
      // 7. Read back AI feedback not yet reviewed (no new AI call; the report already exists).
      const unread = isToday ? input.reports.find((r) => !r.reviewed) : undefined;
      if (unread)
        push({
          key: `feedback:${unread.id}`,
          kind: "feedback_review",
          skill: unread.skill,
          ref: { id: unread.id },
          title: `Read your ${unread.skill} feedback and note one change to try`,
          detail: unread.priorities[0] ?? null,
          minutes: DEFAULT_MINUTES.feedback,
          required: true,
          mode: "reference",
          reason: { code: "feedback.unreviewed", text: "A new AI report is ready. Its priorities feed into your next practice.", personalized: true },
          evidence: [{ kind: "assessment", id: unread.id, label: `${NAME[unread.skill]} AI feedback`, at: unread.at, href: `/assessments/${unread.id}` }],
          href: `/assessments/${unread.id}`,
        });
      // 7b. Use the rest of the learner's time: further skills in rotation order, each at most once a
      // day, only when the activity fits what is left. Nothing is added beyond the stated minutes.
      const lockedToday = input.locked.filter((l) => l.day === day && ["planned", "in_progress", "completed"].includes(l.status)).reduce((n, l) => n + l.minutes, 0);
      const fillOrder = [...new Set([...rot.slice(rotIndex % Math.max(1, rot.length)), ...rot])].filter((x) => inScope(x));
      for (const extra of fillOrder) {
        const left = minutes - lockedToday - items.filter((x) => x.required).reduce((n, x) => n + x.minutes, 0);
        if (left < 10) break;
        if (items.some((x) => x.skill === extra && x.kind.endsWith("_practice"))) continue;
        const item = skillPractice(input, extra, day, new Set(used), prios, timed);
        if (item && item.minutes <= left && item.ref.id) {
          used.add(item.ref.id);
          push(item);
        }
      }
      // 8. Optional diagnostic once, when the evidence is thin.
      const missing = SKILLS.filter((s) => !input.diagnostics.includes(s) && !input.lastPractised[s]);
      if (firstStudy && missing.length >= 2)
        push({
          key: "diagnostic",
          kind: "diagnostic",
          skill: missing[0],
          ref: { id: missing[0] },
          title: "Optional: a short diagnostic",
          detail: `${missing.map((s) => NAME[s]).join(", ")} have no results yet`,
          minutes: DEFAULT_MINUTES.diagnostic,
          required: false,
          mode: "scored",
          reason: { code: "evidence.diagnostic", text: "A diagnostic is optional. It gives the plan real results to work from instead of general starting points.", personalized: false },
          evidence: [],
          href: "/learning/diagnostic",
        });
      firstStudy = false;
    }
    // Fit the day's required work into the learner's minutes; the rest stays, marked optional.
    const lockedMinutes = input.locked.filter((l) => l.day === day && ["planned", "in_progress", "completed"].includes(l.status)).reduce((n, l) => n + l.minutes, 0);
    let room = (study ? minutes : 0) - lockedMinutes;
    for (const it of items) {
      if (it.required && it.minutes <= room) room -= it.minutes;
      else it.required = false;
    }
    days.push({ date: day, study, budget: study ? minutes : 0, items });
  }
  weeklyCoverage(input, days, prios, timed, current === "A" || p.level === "starting", exclusive, used, constraints);
  placeMock(input, days, prios, current);
  // Last, because fitting and coverage decide which sessions are required.
  placeTextbooks(input.books, days.flatMap((d) => d.items));
  return { stage: current, stages: list, priorities: prios, programme, constraints, days };
}

/**
 * One Academic mock in the exam-preparation stages, never more often than every two weeks (every
 * week in the last month). Always optional: a mock is hours long and the learner picks the day.
 * A full mock when one can be composed, otherwise the highest-priority single skill.
 */
function placeMock(input: EngineInput, days: EngineDay[], prios: Priority[], current: Stage["id"]) {
  const { profile: p, mocks } = input;
  if (!mocks || p.module === "General Training" || (current !== "D" && current !== "E")) return;
  if (input.locked.some((l) => l.kind === "mock_exam")) return;
  const left = p.exam ? daysBetween(input.today, p.exam) : null;
  const gap = left !== null && left <= 30 ? 7 : 14;
  const due = mocks.last ? addDays(mocks.last.slice(0, 10), gap) : input.today;
  // Not on the day before the exam or later.
  const open = days.filter((d) => d.study && d.date >= due && (!p.exam || daysBetween(d.date, p.exam) > 1));
  if (!open.length) return;
  const kind = mocks.minutes.full ? "full" : prios.map((x) => x.skill).find((s): s is ExamSkill => s !== "language" && Boolean(mocks.minutes[s]));
  if (!kind) return;
  // The lightest day that is left, the earliest when several are equal.
  const load = (d: EngineDay) => d.items.filter((x) => x.required).reduce((n, x) => n + x.minutes, 0);
  const day = [...open].sort((a, b) => load(a) - load(b) || a.date.localeCompare(b.date))[0];
  day.items.push({
    key: `mock:${kind}`,
    kind: "mock_exam",
    skill: kind === "full" ? null : kind,
    ref: { id: kind },
    title: kind === "full" ? "Full Academic mock exam" : `Academic ${NAME[kind]} exam`,
    detail: kind === "full" ? "Listening, Reading, Writing and Speaking, one section at a time" : "Test timing and layout",
    minutes: mocks.minutes[kind] as number,
    required: false,
    mode: "scored",
    reason: {
      code: mocks.last ? "mock.again" : "mock.first",
      text: mocks.last ? `Your last exam was on ${mocks.last.slice(0, 10)}. Another one shows what has changed since.` : "You are in the exam stage and have not taken a mock here yet. It shows how your skills hold up under test timing.",
      personalized: Boolean(mocks.last),
    },
    evidence: [],
    href: `/exams?kind=${kind}`,
  });
}

/**
 * Product decision A (Phase 7.1): a general IELTS plan includes at least one Writing and one
 * Speaking activity a week when the learner's time allows. In order of preference:
 *   1. an existing optional activity of that skill becomes required, if it fits its day;
 *   2. a new activity (the shortest task for foundation learners) is added where it fits;
 *   3. an activity of a skill already required twice or more that week is made optional to
 *      make room (it stays visible, nothing is deleted);
 *   4. otherwise the activity is listed as optional and the plan says why. Skills not practised
 *      for over a week gain priority, so coverage carries into the next week instead of
 *      overloading this one.
 * Skipped when the learner chose "Only my focus skills" without that skill.
 */
function weeklyCoverage(
  input: EngineInput,
  days: EngineDay[],
  prios: Priority[],
  timed: boolean,
  foundation: boolean,
  exclusive: boolean,
  used: Set<string>,
  constraints: string[],
) {
  const p = input.profile;
  const lockedOn = (day: string) => input.locked.filter((l) => l.day === day && ["planned", "in_progress", "completed"].includes(l.status));
  const room = (d: EngineDay) => d.budget - lockedOn(d.date).reduce((n, l) => n + l.minutes, 0) - d.items.filter((x) => x.required).reduce((n, x) => n + x.minutes, 0);
  const study = days.filter((d) => d.study);
  if (!study.length) return;
  for (const skill of ["writing", "speaking"] as const) {
    if (exclusive && !p.focus.includes(skill)) continue;
    const kind = `${skill}_practice`;
    const covered =
      days.some((d) => d.items.some((x) => x.required && x.skill === skill && (x.kind === kind || x.kind === "resume_practice"))) ||
      input.locked.some((l) => l.kind === kind && ["planned", "in_progress", "completed"].includes(l.status));
    if (covered) continue;
    const note = (item: PlanItem) => {
      item.reason = {
        ...item.reason,
        code: item.reason.code.startsWith("remediate") ? item.reason.code : "coverage.weekly",
        text: `${item.reason.text} A balanced IELTS week includes some ${NAME[skill].toLowerCase()}.`,
      };
      item.required = true;
    };
    // 1. Promote an optional activity that fits its day.
    const optional = study.flatMap((d) => d.items.filter((x) => !x.required && x.kind === kind).map((x) => ({ d, x })));
    const fit = optional.find(({ d, x }) => x.minutes <= room(d));
    if (fit) {
      note(fit.x);
      continue;
    }
    // 2. Add a new activity where it fits, shortest task first for foundation learners.
    let placed = false;
    for (const short of foundation ? [true] : [false, true]) {
      for (const d of study) {
        const item = skillPractice(input, skill, d.date, new Set(used), prios, timed, short);
        if (item && item.minutes <= room(d) && !d.items.some((x) => x.key === item.key)) {
          if (item.ref.id) used.add(item.ref.id);
          note(item);
          d.items.push(item);
          placed = true;
          break;
        }
      }
      if (placed) break;
    }
    if (placed) continue;
    // 3. Make room by making a repeated activity optional (never the only one of its skill or kind).
    const requiredCount = (k: string) => days.reduce((n, d) => n + d.items.filter((x) => x.required && `${x.kind}|${x.skill}` === k).length, 0);
    for (const d of study) {
      const item = skillPractice(input, skill, d.date, new Set(used), prios, timed, true);
      if (!item || item.minutes > d.budget) continue;
      const victim = [...d.items]
        .reverse()
        .find((x) => x.required && ["reading_practice", "listening_practice", "textbook_study", "course_lesson"].includes(x.kind) && requiredCount(`${x.kind}|${x.skill}`) >= 2 && room(d) + x.minutes >= item.minutes);
      if (!victim) continue;
      victim.required = false;
      victim.reason = { ...victim.reason, text: `${victim.reason.text} Optional this time to leave room for ${NAME[skill].toLowerCase()}.` };
      if (item.ref.id) used.add(item.ref.id);
      note(item);
      d.items.push(item);
      placed = true;
      break;
    }
    if (placed) continue;
    // 4. Not enough time this week: list it as optional and say so.
    const d = study[0];
    const item = skillPractice(input, skill, d.date, new Set(used), prios, timed, true);
    if (item && !d.items.some((x) => x.key === item.key)) {
      if (item.ref.id) used.add(item.ref.id);
      item.required = false;
      d.items.push(item);
    }
    constraints.push(
      item
        ? `${NAME[skill]} did not fit into this week's study time, so it is listed as an optional extra. It gets priority next week; more time per day in Learning settings would let it in sooner.`
        : `There is no ${NAME[skill].toLowerCase()} practice available to plan at the moment.`,
    );
  }
}

/** One activity of a kind for a day: used when the learner adds or replaces an activity. */
export function single(input: EngineInput, kind: ActivityKind, day: string, exclude: Set<string>): PlanItem | null {
  const skill = kind.endsWith("_practice") ? (kind.replace("_practice", "") as ExamSkill) : null;
  if (skill) {
    const used = new Set([...exclude, ...input.locked.map((l) => l.ref.id).filter((x): x is string => Boolean(x))]);
    const item = skillPractice(input, skill, day, used, priorities(input), false);
    if (item) item.reason = { ...item.reason, text: `Added by you. ${item.reason.text}` };
    return item;
  }
  const out = plan({ ...input, today: day, horizon: 1, locked: [], profile: { ...input.profile, unavailable: [], days: [], style: "mixed", minutes: 240 } });
  const found = out.days[0]?.items.find((x) => x.kind === kind || (kind === "course_lesson" && x.kind === "course_start"));
  return found ? { ...found, required: true } : null;
}
