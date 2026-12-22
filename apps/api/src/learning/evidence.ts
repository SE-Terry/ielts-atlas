/**
 * Learning evidence model (Phase 7). Pure: turns the learner's own authoritative records into a
 * small competency profile. No database, no AI. See docs/phase7-learning-evidence.md.
 *
 * Rules that keep it honest:
 * - Reading/Listening accuracy counts first attempts only; repeats are reported, never pooled.
 * - Raw counts are shown as counts ("11 of 15"), never converted to bands.
 * - AI criteria are medians of AI estimates, labelled as such; Pronunciation counts only when a
 *   reviewer actually heard the recording.
 * - Vocabulary recall is FSRS review recall, not a CEFR level.
 * - Opening a textbook or finishing a lesson is activity, not mastery: not a competency.
 */
import type { Competency, Evidence, EvidenceRef, LearningSkill } from "../../../../packages/contracts/learning";

export const THRESHOLDS = {
  /** Objective (Reading/Listening) question-type competency */
  objectiveMinItems: 8,
  objectiveMinSessions: 2,
  objectiveHighItems: 20,
  objectiveHighSessions: 3,
  strengthAccuracy: 0.8,
  needsWorkAccuracy: 0.6,
  /** AI criteria: a criterion is a relative weakness when it sits this far below the report's other criteria */
  relativeGap: 1,
  /** Vocabulary recall (FSRS grade > 1 = recalled) */
  recallMinReviews: 20,
  recallStrength: 0.85,
  recallNeedsWork: 0.7,
  /** Workbook objective activities by language area */
  workbookMinItems: 5,
  /** Look-back windows in days */
  objectiveWindow: 120,
  reportWindow: 180,
  reviewWindow: 60,
  /** Recurring pattern: seen in at least this many separate sources */
  patternSources: 2,
};

export type QuestionType = "headings" | "verification" | "matching" | "completion" | "short_answer" | "choice" | "labelling" | "other";

/** Block kinds in the catalogue are free text ("TFNG", "…Sample Task – Matching Headings"); map them to stable types. */
export function questionType(kind: string | null | undefined): QuestionType {
  const k = String(kind ?? "").toLowerCase();
  if (/heading/.test(k)) return "headings";
  if (/tfng|ynng|true, false|true\/false|yes\/no|identifying/.test(k)) return "verification";
  if (/label|diagram|plan\/map|map/.test(k)) return "labelling";
  if (/matching/.test(k)) return "matching";
  if (/multiple choice/.test(k)) return "choice";
  if (/short/.test(k)) return "short_answer";
  if (/complet|summary|note|table|flow-chart|form|sentence/.test(k)) return "completion";
  return "other";
}
export const typeName: Record<QuestionType, string> = {
  headings: "Matching headings",
  verification: "True/False/Not Given and Yes/No/Not Given",
  matching: "Matching",
  completion: "Completion",
  short_answer: "Short answers",
  choice: "Multiple choice",
  labelling: "Plan, map and diagram labelling",
  other: "Other question types",
};

type ObjectiveDef = { id: string; skill: "reading" | "listening"; name: string; types: QuestionType[] };
export const OBJECTIVE_COMPETENCIES: ObjectiveDef[] = [
  { id: "reading.main_ideas", skill: "reading", name: "Main ideas (matching headings)", types: ["headings"] },
  { id: "reading.verification", skill: "reading", name: "Information verification (T/F/NG, Y/N/NG)", types: ["verification"] },
  { id: "reading.matching", skill: "reading", name: "Matching information and features", types: ["matching"] },
  { id: "reading.detail", skill: "reading", name: "Locating detail (completion and short answers)", types: ["completion", "short_answer", "labelling"] },
  { id: "reading.choice", skill: "reading", name: "Multiple choice", types: ["choice"] },
  { id: "listening.detail", skill: "listening", name: "Specific details (completion and short answers)", types: ["completion", "short_answer"] },
  { id: "listening.matching", skill: "listening", name: "Matching", types: ["matching"] },
  { id: "listening.choice", skill: "listening", name: "Multiple choice", types: ["choice"] },
  { id: "listening.labelling", skill: "listening", name: "Following directions (plan, map, diagram)", types: ["labelling"] },
];

export const CRITERIA: { id: string; skill: "writing" | "speaking"; name: string; criteria: string[] }[] = [
  { id: "writing.task", skill: "writing", name: "Task coverage (Task Achievement / Task Response)", criteria: ["task_achievement", "task_response"] },
  { id: "writing.coherence", skill: "writing", name: "Coherence and Cohesion", criteria: ["coherence_cohesion"] },
  { id: "writing.lexical", skill: "writing", name: "Lexical Resource", criteria: ["lexical_resource"] },
  { id: "writing.grammar", skill: "writing", name: "Grammatical Range and Accuracy", criteria: ["grammatical_range_accuracy"] },
  { id: "speaking.fluency", skill: "speaking", name: "Fluency and Coherence", criteria: ["fluency_coherence"] },
  { id: "speaking.lexical", skill: "speaking", name: "Lexical Resource", criteria: ["lexical_resource"] },
  { id: "speaking.grammar", skill: "speaking", name: "Grammatical Range and Accuracy", criteria: ["grammatical_range_accuracy"] },
  { id: "speaking.pronunciation", skill: "speaking", name: "Pronunciation", criteria: ["pronunciation"] },
];

export type ObjectiveRecord = {
  session: string;
  skill: "reading" | "listening";
  entity: string;
  at: string;
  first: boolean;
  diagnostic: boolean;
  /** Phase 8: the exam this session was part of. */
  exam?: string | null;
  items: { type: QuestionType; correct: boolean }[];
};
export type ReportRecord = {
  id: string;
  skill: "writing" | "speaking";
  at: string;
  criteria: { criterion: string; band: number | null }[];
  /** Speaking: a reviewer heard the recording. Without it Pronunciation is not evidence. */
  heardAudio: boolean;
  annotations: string[];
};
export type ReviewRecord = { at: string; grade: number };
export type WorkbookRecord = { at: string; kind: string; correct: boolean; first: boolean; session: string };
export type EvidenceInput = {
  now: string;
  objective: ObjectiveRecord[];
  reports: ReportRecord[];
  reviews: ReviewRecord[];
  workbook: WorkbookRecord[];
  official: Evidence["official"];
  level: Evidence["level"];
  target: number | null;
};

const DAY = 86_400_000;
const within = (at: string, now: string, days: number) => Date.parse(now) - Date.parse(at) <= days * DAY;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const half = (n: number) => Math.round(n * 2) / 2;
const latest = (xs: string[]) => xs.reduce<string | null>((a, b) => (!a || b > a ? b : a), null);

function practiceRef(r: ObjectiveRecord): EvidenceRef {
  return {
    kind: r.diagnostic ? "diagnostic" : "practice",
    id: r.session,
    label: `${r.skill === "reading" ? "Reading" : "Listening"} ${r.exam ? "exam" : r.diagnostic ? "diagnostic" : "practice"}`,
    at: r.at,
    href: r.exam ? `/exams/${r.exam}` : `/practice/${r.session}`,
  };
}
const reportRef = (r: ReportRecord): EvidenceRef => ({
  kind: "assessment",
  id: r.id,
  label: `${r.skill === "writing" ? "Writing" : "Speaking"} AI feedback`,
  at: r.at,
  href: `/assessments/${r.id}`,
});

function objectiveCompetency(def: ObjectiveDef, input: EvidenceInput): Competency {
  const t = THRESHOLDS;
  const records = input.objective
    .filter((r) => r.skill === def.skill && r.first && within(r.at, input.now, t.objectiveWindow))
    .map((r) => ({ r, items: r.items.filter((i) => def.types.includes(i.type)) }))
    .filter((x) => x.items.length)
    .sort((a, b) => a.r.at.localeCompare(b.r.at));
  const items = records.flatMap((x) => x.items);
  const correct = items.filter((i) => i.correct).length;
  const sessions = records.length;
  const missedIn = records.filter((x) => x.items.some((i) => !i.correct)).length;
  const repeats = input.objective.filter((r) => r.skill === def.skill && !r.first && r.items.some((i) => def.types.includes(i.type))).length;
  const base = {
    id: def.id,
    skill: def.skill,
    name: def.name,
    samples: items.length,
    sources: sessions,
    last: latest(records.map((x) => x.r.at)),
    refs: records.slice(-6).reverse().map((x) => practiceRef(x.r)),
  };
  const repeatNote = repeats ? ` ${repeats} repeat ${repeats === 1 ? "attempt is" : "attempts are"} not counted here.` : "";
  if (items.length < t.objectiveMinItems || sessions < t.objectiveMinSessions)
    return {
      ...base,
      state: "insufficient",
      confidence: items.length ? "low" : "none",
      trend: null,
      measure: items.length ? { kind: "accuracy", correct, total: items.length, missedIn } : null,
      note: items.length
        ? `${correct} of ${items.length} first-attempt answers correct across ${sessions} ${sessions === 1 ? "session" : "sessions"}: too few to judge yet.${repeatNote}`
        : `No first-attempt answers of this type yet.${repeatNote}`,
    };
  const accuracy = correct / items.length;
  const state = accuracy >= t.strengthAccuracy ? "strength" : accuracy < t.needsWorkAccuracy ? "needs_work" : "developing";
  let trend: Competency["trend"] = null;
  if (sessions >= 4) {
    const mid = Math.floor(records.length / 2);
    const rate = (xs: typeof records) => {
      const it = xs.flatMap((x) => x.items);
      return it.length >= 5 ? it.filter((i) => i.correct).length / it.length : null;
    };
    const a = rate(records.slice(0, mid));
    const b = rate(records.slice(mid));
    if (a !== null && b !== null) trend = b - a >= 0.15 ? "improving" : a - b >= 0.15 ? "declining" : "steady";
  }
  return {
    ...base,
    state,
    confidence: items.length >= t.objectiveHighItems && sessions >= t.objectiveHighSessions ? "high" : "moderate",
    trend,
    measure: { kind: "accuracy", correct, total: items.length, missedIn },
    note: `${correct} of ${items.length} first-attempt answers correct across ${sessions} sessions. Exercises differ in difficulty, so this is a study signal, not a test score.${repeatNote}`,
  };
}

function criterionCompetency(def: (typeof CRITERIA)[number], input: EvidenceInput): Competency {
  const reports = input.reports
    .filter((r) => r.skill === def.skill && within(r.at, input.now, THRESHOLDS.reportWindow))
    .sort((a, b) => a.at.localeCompare(b.at));
  const usable = reports
    .map((r) => {
      const c = r.criteria.find((x) => def.criteria.includes(x.criterion));
      if (!c || c.band === null) return null;
      if (def.id === "speaking.pronunciation" && !r.heardAudio) return null;
      const others = r.criteria.filter((x) => x !== c && x.band !== null && x.criterion !== "pronunciation").map((x) => x.band as number);
      return { r, band: c.band, others };
    })
    .filter((x) => x !== null);
  const base = {
    id: def.id,
    skill: def.skill,
    name: def.name,
    sources: usable.length,
    samples: usable.length,
    last: latest(usable.map((x) => x.r.at)),
    refs: usable.slice(-6).reverse().map((x) => reportRef(x.r)),
  };
  if (!usable.length) {
    const transcriptOnly = def.id === "speaking.pronunciation" && reports.length > 0;
    return {
      ...base,
      state: "insufficient",
      confidence: "none",
      trend: null,
      measure: null,
      note: transcriptOnly
        ? "Your Speaking reports were reviewed from the transcript only, so they say nothing about pronunciation."
        : `No AI feedback on ${def.skill} yet. Feedback is optional and only requested by you.`,
    };
  }
  const bands = usable.map((x) => x.band);
  const m = half(median(bands));
  // Weak relative to the learner's own other criteria, or clearly below their target.
  const flagged = usable.filter(
    (x) =>
      (x.others.length && x.band <= median(x.others) - THRESHOLDS.relativeGap) ||
      (input.target !== null && x.band <= input.target - 1),
  ).length;
  const strong = usable.filter((x) => (x.others.length ? x.band >= median(x.others) + 0.5 : false) || (input.target !== null && x.band >= input.target)).length;
  const n = usable.length;
  const state = flagged * 2 > n || (n >= 2 && flagged >= 2) ? "needs_work" : strong * 2 > n && n >= 2 ? "strength" : "developing";
  let trend: Competency["trend"] = null;
  if (n >= 3) {
    const diff = bands[n - 1] - bands[0];
    trend = diff >= 1 ? "improving" : diff <= -1 ? "declining" : "steady";
  }
  const single = n === 1;
  return {
    ...base,
    state,
    confidence: single ? "low" : n >= 4 ? "high" : "moderate",
    trend,
    measure: { kind: "ai_band", median: m, reports: n, latest: base.last as string },
    note: single
      ? "Based on one AI estimate. One report is a starting point, not a settled judgement; it is not an official band."
      : `Median of ${n} AI estimates (not official bands).${def.id === "speaking.pronunciation" ? " Only reports where a reviewer heard your recording count here." : ""}`,
  };
}

function recallCompetency(input: EvidenceInput): Competency {
  const recent = input.reviews.filter((r) => within(r.at, input.now, THRESHOLDS.reviewWindow));
  const recalled = recent.filter((r) => r.grade > 1).length;
  const days = new Set(recent.map((r) => r.at.slice(0, 10))).size;
  const base = {
    id: "language.retention",
    skill: "language" as LearningSkill,
    name: "Vocabulary retention (spaced review recall)",
    samples: recent.length,
    sources: days,
    last: latest(recent.map((r) => r.at)),
    trend: null,
    refs: recent.length ? [{ kind: "review" as const, id: null, label: `${recent.length} reviews in the last ${THRESHOLDS.reviewWindow} days`, at: latest(recent.map((r) => r.at)), href: "/vocabulary/review" }] : [],
  };
  if (recent.length < THRESHOLDS.recallMinReviews)
    return {
      ...base,
      state: "insufficient",
      confidence: recent.length ? "low" : "none",
      measure: recent.length ? { kind: "recall", recalled, reviews: recent.length } : null,
      note: recent.length ? `${recalled} of ${recent.length} reviews recalled: too few to judge retention.` : "No vocabulary reviews yet.",
    };
  const rate = recalled / recent.length;
  return {
    ...base,
    state: rate >= THRESHOLDS.recallStrength ? "strength" : rate < THRESHOLDS.recallNeedsWork ? "needs_work" : "developing",
    confidence: recent.length >= 60 ? "high" : "moderate",
    measure: { kind: "recall", recalled, reviews: recent.length },
    note: `${recalled} of ${recent.length} reviews recalled. This measures how well your own deck sticks, not a CEFR level.`,
  };
}

const LANGUAGE_KINDS: Record<string, { id: string; name: string; kinds: string[] }> = {
  vocabulary: { id: "language.vocabulary", name: "Word choice and word forms (Workbook)", kinds: ["vocabulary", "formation"] },
  grammar: { id: "language.grammar", name: "Grammar and sentence accuracy (Workbook)", kinds: ["grammar", "error", "correction"] },
};
function workbookCompetency(def: (typeof LANGUAGE_KINDS)[string], input: EvidenceInput): Competency {
  const items = input.workbook.filter((w) => w.first && def.kinds.includes(w.kind));
  const correct = items.filter((w) => w.correct).length;
  const sessions = new Set(items.map((w) => w.session)).size;
  const missedIn = new Set(items.filter((w) => !w.correct).map((w) => w.session)).size;
  const base = {
    id: def.id,
    skill: "language" as LearningSkill,
    name: def.name,
    samples: items.length,
    sources: sessions,
    last: latest(items.map((w) => w.at)),
    trend: null,
    refs: items.length ? [{ kind: "workbook" as const, id: null, label: `${items.length} Workbook answers`, at: latest(items.map((w) => w.at)), href: "/workbook/history" }] : [],
  };
  if (items.length < THRESHOLDS.workbookMinItems)
    return {
      ...base,
      state: "insufficient",
      confidence: items.length ? "low" : "none",
      measure: items.length ? { kind: "accuracy", correct, total: items.length, missedIn } : null,
      note: items.length ? `${correct} of ${items.length} first answers correct: too few to judge.` : "No scored Workbook language exercises yet.",
    };
  const rate = correct / items.length;
  return {
    ...base,
    state: rate >= THRESHOLDS.strengthAccuracy ? "strength" : rate < THRESHOLDS.needsWorkAccuracy ? "needs_work" : "developing",
    confidence: items.length >= 15 ? "moderate" : "low",
    measure: { kind: "accuracy", correct, total: items.length, missedIn },
    note: `${correct} of ${items.length} first answers correct in Workbook exercises. A small set of course exercises, not a level test.`,
  };
}

const ANNOTATION_LABEL: Record<string, string> = {
  grammar: "Grammar errors",
  vocabulary: "Word choice",
  collocation: "Collocations",
  spelling: "Spelling",
  punctuation: "Punctuation",
  cohesion: "Linking and cohesion",
  task: "Task coverage",
};

/** Recurring mistakes: the same problem in separate sessions or reports. One slip is never a pattern. */
function patterns(input: EvidenceInput): Evidence["patterns"] {
  const out: Evidence["patterns"] = [];
  for (const skill of ["reading", "listening"] as const) {
    const byType = new Map<QuestionType, { wrong: number; sessions: Set<string>; refs: EvidenceRef[] }>();
    for (const r of input.objective.filter((x) => x.skill === skill && within(x.at, input.now, THRESHOLDS.objectiveWindow)))
      for (const i of r.items)
        if (!i.correct) {
          const e = byType.get(i.type) ?? { wrong: 0, sessions: new Set(), refs: [] };
          e.wrong++;
          if (!e.sessions.has(r.session)) e.refs.push(practiceRef(r));
          e.sessions.add(r.session);
          byType.set(i.type, e);
        }
    for (const [type, e] of byType)
      if (e.sessions.size >= THRESHOLDS.patternSources && e.wrong >= 3 && type !== "other")
        out.push({ id: `${skill}.${type}`, skill, label: `${typeName[type]} in ${skill}`, occurrences: e.wrong, sources: e.sessions.size, refs: e.refs.slice(0, 6) });
  }
  const cats = new Map<string, { n: number; reports: ReportRecord[] }>();
  for (const r of input.reports.filter((x) => x.skill === "writing" && within(x.at, input.now, THRESHOLDS.reportWindow)))
    for (const cat of new Set(r.annotations)) {
      const e = cats.get(cat) ?? { n: 0, reports: [] };
      e.n += r.annotations.filter((a) => a === cat).length;
      e.reports.push(r);
      cats.set(cat, e);
    }
  for (const [cat, e] of cats)
    if (e.reports.length >= THRESHOLDS.patternSources)
      out.push({ id: `writing.${cat}`, skill: "writing", label: `${ANNOTATION_LABEL[cat] ?? cat} noted in Writing feedback`, occurrences: e.n, sources: e.reports.length, refs: e.reports.slice(-6).map(reportRef) });
  return out.sort((a, b) => b.sources - a.sources || b.occurrences - a.occurrences);
}

export function buildEvidence(input: EvidenceInput): Evidence {
  return {
    competencies: [
      ...OBJECTIVE_COMPETENCIES.map((d) => objectiveCompetency(d, input)),
      ...CRITERIA.map((d) => criterionCompetency(d, input)),
      recallCompetency(input),
      ...Object.values(LANGUAGE_KINDS).map((d) => workbookCompetency(d, input)),
    ],
    official: input.official,
    level: input.level,
    patterns: patterns(input),
    generatedAt: input.now,
  };
}
