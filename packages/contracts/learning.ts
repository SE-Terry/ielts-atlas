/**
 * Phase 7: personalized learning journey. Shapes shared by the API (apps/api/src/learning) and
 * the web client. Official results, self-reported levels and AI estimates are separate fields
 * everywhere; nothing here converts one into another.
 */
import { z } from "zod";

const iso = z.iso.date();
const band = z.number().min(0).max(9).multipleOf(0.5);
export const learningSkill = z.enum(["reading", "listening", "writing", "speaking", "language"]);
export const examSkill = z.enum(["reading", "listening", "writing", "speaking"]);

export const objective = z.enum(["exam", "proficiency", "general"]);
/** Plain-language self-description. Never shown or used as a score. */
export const selfLevel = z.enum(["starting", "building", "confident", "advanced", "unsure"]);
export const studyStyle = z.enum(["textbook", "practice", "mixed"]);
export const emphasis = z.enum(["balanced", "vocabulary", "focus"]);
export const series = z.enum(["auto", "mindset", "complete", "atlas", "practice"]);
export const examPlan = z.enum(["booked", "flexible", "none"]);
export const onboardingStatus = z.enum(["not_started", "in_progress", "skipped", "completed"]);

export const officialScore = z.strictObject({
  overall: band,
  reading: band.optional(),
  listening: band.optional(),
  writing: band.optional(),
  speaking: band.optional(),
  date: iso.optional(),
  module: z.enum(["Academic", "General Training"]).optional(),
});

/** Fields stored in learning_profiles (Phase 7). */
export const learningFields = z.strictObject({
  objective: objective.nullable(),
  level: selfLevel.nullable(),
  official: officialScore.nullable(),
  skillTargets: z.partialRecord(examSkill, band),
  examPlan: examPlan.nullable(),
  days: z.array(z.number().int().min(1).max(7)).max(7),
  minutes: z.number().int().min(10).max(240).nullable(),
  sessionMinutes: z.number().int().min(10).max(120).nullable(),
  unavailable: z.array(iso).max(60),
  style: studyStyle.nullable(),
  emphasis: emphasis.nullable(),
  focus: z.array(examSkill).max(4),
  series,
  startingResource: z.string().regex(/^[a-z][a-z0-9-]{0,79}$/).nullable(),
  onboarding: z.object({ status: onboardingStatus, step: z.number().int().min(0).max(20) }),
});
export const learningProfile = learningFields.extend({
  /** Shared with Settings (profiles.preferences): kept in one place. */
  module: z.enum(["Academic", "General Training"]).nullable(),
  target: band.nullable(),
  exam: iso.nullable(),
  timezone: z.string().nullable(),
  /** Days until the exam in the learner's timezone, when a date is set and not passed. */
  daysToExam: z.number().int().nullable(),
});
export const learningProfileUpdate = learningFields
  .partial()
  .extend({
    module: z.enum(["Academic", "General Training"]).nullable().optional(),
    target: band.nullable().optional(),
    exam: iso.nullable().optional(),
  })
  .strict();

export const evidenceRef = z.object({
  kind: z.enum(["practice", "assessment", "diagnostic", "workbook", "review", "official", "self", "course", "textbook"]),
  id: z.string().nullable(),
  label: z.string(),
  at: z.string().nullable(),
  href: z.string().nullable(),
});
export const competencyState = z.enum(["insufficient", "developing", "needs_work", "strength"]);
export const competency = z.object({
  id: z.string(),
  skill: learningSkill,
  name: z.string(),
  state: competencyState,
  confidence: z.enum(["none", "low", "moderate", "high"]),
  samples: z.number().int(),
  /** Distinct sessions, reports or review days behind the samples. */
  sources: z.number().int(),
  last: z.string().nullable(),
  trend: z.enum(["improving", "declining", "steady"]).nullable(),
  measure: z
    .discriminatedUnion("kind", [
      z.object({ kind: z.literal("accuracy"), correct: z.number().int(), total: z.number().int(), /** Sessions with at least one wrong first answer. */ missedIn: z.number().int().optional() }),
      z.object({ kind: z.literal("ai_band"), median: z.number(), reports: z.number().int(), latest: z.string() }),
      z.object({ kind: z.literal("recall"), recalled: z.number().int(), reviews: z.number().int() }),
    ])
    .nullable(),
  note: z.string(),
  refs: z.array(evidenceRef).max(8),
});
export const evidence = z.object({
  competencies: z.array(competency),
  official: officialScore.nullable(),
  level: selfLevel.nullable(),
  patterns: z.array(
    z.object({ id: z.string(), skill: learningSkill, label: z.string(), occurrences: z.number().int(), sources: z.number().int(), refs: z.array(evidenceRef).max(6) }),
  ),
  generatedAt: z.string(),
});

export const activityKind = z.enum([
  "vocabulary_review",
  "resume_practice",
  "course_lesson",
  "course_start",
  "workbook_review",
  "textbook_study",
  "reading_practice",
  "listening_practice",
  "writing_practice",
  "speaking_practice",
  "feedback_review",
  "diagnostic",
  "mock_exam",
]);
export const activityStatus = z.enum(["planned", "in_progress", "completed", "skipped", "deferred", "replaced", "withdrawn"]);
export const activityRef = z.object({
  /** catalogue entity, course id, book id, practice session or assessment id */
  id: z.string().nullable(),
  index: z.number().int().nullable().optional(),
  lesson: z.string().optional(),
  count: z.number().int().optional(),
  timed: z.boolean().optional(),
  /** textbook study: the published document and page the reader opens at */
  resource: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  page: z.number().int().positive().optional(),
});
export const reason = z.object({ code: z.string(), text: z.string(), personalized: z.boolean() });
export const plannedActivity = z.object({
  id: z.uuid(),
  day: iso,
  position: z.number().int(),
  kind: activityKind,
  skill: learningSkill.nullable(),
  title: z.string(),
  detail: z.string().nullable(),
  ref: activityRef,
  minutes: z.number().int(),
  required: z.boolean(),
  /** How the activity is learned from: scored, AI-assessed (on request), guided reading, reference. */
  mode: z.enum(["scored", "ai_optional", "guided", "review", "reference"]),
  reason,
  evidence: z.array(evidenceRef),
  status: activityStatus,
  origin: z.enum(["engine", "learner", "moved"]),
  practiceId: z.uuid().nullable(),
  href: z.string().nullable(),
  completedAt: z.string().nullable(),
});
export const stage = z.object({
  id: z.enum(["A", "B", "C", "D", "E"]),
  title: z.string(),
  summary: z.string(),
  status: z.enum(["current", "earlier", "ahead"]),
  why: z.string().nullable(),
  milestones: z.array(z.object({ label: z.string(), done: z.boolean(), detail: z.string().nullable() })),
});
export const priority = z.object({
  skill: learningSkill,
  weight: z.number(),
  reason: reason,
});
export const programmeOption = z.object({
  kind: z.enum(["book", "course", "practice"]),
  id: z.string().nullable(),
  title: z.string(),
  series: z.string(),
  level: z.string().nullable(),
  /** Range as the publisher or programme states it, never a guarantee. */
  statedRange: z.string().nullable(),
  available: z.boolean(),
  availability: z.string(),
  reasons: z.array(z.string()),
  caveats: z.array(z.string()),
  companion: z.string().nullable(),
});
export const programme = z.object({
  primary: programmeOption,
  alternatives: z.array(programmeOption),
  basis: z.enum(["official", "ai_estimate", "self_reported", "evidence", "unknown", "learner_choice"]),
  basisText: z.string(),
});
export const revision = z.object({
  version: z.number().int(),
  created: z.string(),
  trigger: z.string(),
  summary: z.array(z.string()),
});
export const dayPlan = z.object({
  date: iso,
  study: z.boolean(),
  budget: z.number().int(),
  planned: z.number().int(),
  activities: z.array(plannedActivity),
});
export const learningPlan = z.object({
  exists: z.boolean(),
  paused: z.boolean(),
  version: z.number().int(),
  created: z.string().nullable(),
  today: iso,
  stage: z.enum(["A", "B", "C", "D", "E"]).nullable(),
  stages: z.array(stage),
  priorities: z.array(priority),
  programme: programme.nullable(),
  constraints: z.array(z.string()),
  days: z.array(dayPlan),
  revisions: z.array(revision),
  /** The single next thing to do, when there is a plan. */
  next: plannedActivity.nullable(),
});
export const activityAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.enum(["start", "complete", "skip", "defer", "replace", "restore"]) }),
  z.strictObject({ action: z.literal("reschedule"), day: iso }),
]);
export const activityAdd = z.strictObject({
  day: iso,
  kind: z.enum(["vocabulary_review", "reading_practice", "listening_practice", "writing_practice", "speaking_practice", "course_lesson", "textbook_study"]),
});
export const planRequest = z.strictObject({ reason: z.string().trim().max(200).optional(), paused: z.boolean().optional() });
export const activityResult = z.object({ activity: plannedActivity, href: z.string().nullable(), plan: learningPlan });

export const diagnosticSkill = examSkill;
export const diagnosticOption = z.object({
  skill: diagnosticSkill,
  available: z.boolean(),
  why: z.string(),
  minutes: z.number().int(),
  item: z.object({ id: z.string(), title: z.string(), detail: z.string() }).nullable(),
  /** Earlier work the learner may choose to count instead of starting new work. */
  reusable: z.array(z.object({ practiceId: z.uuid(), title: z.string(), at: z.string(), assessment: z.string().nullable() })),
});
export const diagnosticResult = z.object({
  id: z.uuid(),
  skill: diagnosticSkill,
  status: z.enum(["in_progress", "completed", "abandoned"]),
  reused: z.boolean(),
  practiceId: z.uuid(),
  started: z.string(),
  finished: z.string().nullable(),
  title: z.string(),
  /** Reading and Listening: raw counts by question type, never converted to a band. */
  scored: z
    .object({ correct: z.number().int(), total: z.number().int(), byType: z.array(z.object({ type: z.string(), correct: z.number().int(), total: z.number().int() })) })
    .nullable(),
  /** Writing and Speaking: the learner chooses whether to request AI feedback. */
  assessment: z
    .object({ id: z.uuid(), status: z.string(), criteria: z.array(z.object({ name: z.string(), band: z.number().nullable() })), notice: z.string() })
    .nullable(),
  findings: z.array(z.string()),
  limitations: z.array(z.string()),
});
export const diagnostics = z.object({ options: z.array(diagnosticOption), results: z.array(diagnosticResult) });
export const diagnosticStart = z.strictObject({ skill: diagnosticSkill, reuse: z.uuid().optional() });

export const weeklyReview = z.object({
  start: iso,
  end: iso,
  minutes: z.number().int(),
  days: z.number().int(),
  planned: z.object({ total: z.number().int(), completed: z.number().int(), skipped: z.number().int(), open: z.number().int() }),
  sessions: z.array(z.object({ skill: examSkill, completed: z.number().int(), correct: z.number().int(), total: z.number().int() })),
  vocabulary: z.object({ reviews: z.number().int(), recalled: z.number().int(), added: z.number().int() }),
  workbook: z.object({ attempts: z.number().int(), correct: z.number().int(), lessons: z.number().int() }),
  assessments: z.array(z.object({ id: z.uuid(), skill: z.string(), at: z.string(), estimate: z.number().nullable(), status: z.string() })),
  mistakes: z.array(z.object({ label: z.string(), detail: z.string() })),
  strengths: z.array(z.object({ label: z.string(), detail: z.string() })),
  focus: z.array(z.object({ skill: learningSkill, text: z.string() })),
  summary: z.array(z.string()),
});
export const readiness = z.object({
  daysToExam: z.number().int().nullable(),
  studyMinutesAhead: z.number().int().nullable(),
  official: officialScore.nullable(),
  level: selfLevel.nullable(),
  skills: z.array(
    z.object({
      skill: examSkill,
      sessions: z.number().int(),
      recent: z.string().nullable(),
      evidence: z.enum(["none", "limited", "some", "substantial"]),
      typesSeen: z.array(z.string()),
      typesUnseen: z.array(z.string()),
      estimate: z.object({ band: z.number(), at: z.string(), source: z.string(), notice: z.string() }).nullable(),
      gaps: z.array(z.string()),
    }),
  ),
  consistency: z.object({ studyDays28: z.number().int(), plannedDays28: z.number().int() }),
  vocabulary: z.object({ cards: z.number().int(), reviews28: z.number().int(), due: z.number().int() }),
  gaps: z.array(z.string()),
  notes: z.array(z.string()),
});

export type LearningProfile = z.infer<typeof learningProfile>;
export type LearningProfileUpdate = z.infer<typeof learningProfileUpdate>;
export type LearningFields = z.infer<typeof learningFields>;
export type EvidenceRef = z.infer<typeof evidenceRef>;
export type Competency = z.infer<typeof competency>;
export type Evidence = z.infer<typeof evidence>;
export type PlannedActivity = z.infer<typeof plannedActivity>;
export type ActivityKind = z.infer<typeof activityKind>;
export type ActivityRef = z.infer<typeof activityRef>;
export type LearningPlan = z.infer<typeof learningPlan>;
export type Stage = z.infer<typeof stage>;
export type Priority = z.infer<typeof priority>;
export type Programme = z.infer<typeof programme>;
export type ProgrammeOption = z.infer<typeof programmeOption>;
export type DayPlan = z.infer<typeof dayPlan>;
export type Diagnostics = z.infer<typeof diagnostics>;
export type DiagnosticResult = z.infer<typeof diagnosticResult>;
export type DiagnosticOption = z.infer<typeof diagnosticOption>;
export type WeeklyReview = z.infer<typeof weeklyReview>;
export type Readiness = z.infer<typeof readiness>;
export type LearningSkill = z.infer<typeof learningSkill>;
export type ExamSkill = z.infer<typeof examSkill>;
export type Reason = z.infer<typeof reason>;
