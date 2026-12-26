/**
 * Phase 8: Academic examinations. Shapes shared by the API (apps/api/src/exams) and the web client.
 * General Training is not an examination module here; `module` stays a field so another module can
 * be added later without changing stored exams.
 */
import { z } from "zod";
import { geminiPause } from "./ai";
import { sectionDetail, submission, productive } from "./index";

export const examModule = z.enum(["Academic"]);
export const examSkill = z.enum(["listening", "reading", "writing", "speaking"]);
export const examKind = z.enum(["full", "reading", "listening", "writing", "speaking", "combination", "question_type", "adaptive"]);
/** `exam`: approved components, test rules, band estimates. `practice`: published material, no bands. */
export const examTier = z.enum(["exam", "practice"]);
export const examTiming = z.enum(["strict", "timed", "untimed"]);
export const examStatus = z.enum(["ready", "in_progress", "completed", "cancelled"]);
export const componentStatus = z.enum(["waiting", "in_progress", "submitted", "expired", "skipped", "withdrawn"]);
/** Where a component comes from. Never collapsed into one "official" label. */
export const provenance = z.enum(["certified_paper", "assembled", "curated_scenario", "awaiting_review", "practice_set", "synthetic"]);
export const questionTypeId = z.enum(["headings", "verification", "matching", "completion", "short_answer", "choice", "labelling"]);

export const examCreate = z.strictObject({
  request: z.uuid(),
  kind: examKind,
  tier: examTier,
  timing: examTiming.optional(),
  /** combination: two to four different skills */
  skills: z.array(examSkill).min(2).max(4).optional(),
  /** question_type */
  skill: z.enum(["reading", "listening"]).optional(),
  type: questionTypeId.optional(),
  /** Reproduce an earlier selection: same seed, catalogue and history give the same exam. */
  seed: z.string().regex(/^[\w-]{1,64}$/).optional(),
});

export const examMode = z.object({
  kind: examKind,
  tier: examTier,
  available: z.boolean(),
  /** Learner-facing reason when not available. */
  reason: z.string().nullable(),
  minutes: z.number().int().nullable(),
  skills: z.array(examSkill),
});
export const examModes = z.object({
  module: examModule,
  modes: z.array(examMode),
  /** Which skills can be combined, per tier. */
  combine: z.object({ exam: z.array(examSkill), practice: z.array(examSkill) }),
  types: z.array(z.object({ skill: z.enum(["reading", "listening"]), type: questionTypeId, name: z.string(), questions: z.number().int(), groups: z.number().int() })),
});

/** What is left of the learner's AI assessment allowance, shown before work is queued. Never an amount of money. */
export const examCapacity = z.object({
  writing: z.boolean(),
  speaking: z.boolean(),
  /** Assessments allowed in any 24 hours, used so far, and promised to exams already handed in. */
  limit: z.number().int(),
  used: z.number().int(),
  reserved: z.number().int(),
  remaining: z.number().int(),
  maxPending: z.number().int(),
  /** When the oldest used assessment stops counting. Null when none was used. */
  nextFree: z.string().nullable(),
  /** Assessments of any learner already queued or running on this server. They go first. */
  ahead: z.number().int(),
  /** Minutes for one assessment. The server works through them one after another. */
  minutes: z.object({ writing: z.tuple([z.number(), z.number()]), speaking: z.tuple([z.number(), z.number()]) }),
  /** `limited`: the shared cloud budget is used up, so the local reviewer works alone for now. */
  cloud: z.enum(["ready", "limited", "not_used"]),
  geminiPause: geminiPause.nullable(),
});
export type ExamCapacity = z.infer<typeof examCapacity>;
export const examCatalogue = examModes.extend({ capacity: examCapacity });
export type ExamCatalogue = z.infer<typeof examCatalogue>;
/** Ask for AI estimates. `partly` confirms that only some answers fit today's allowance. */
export const examAssess = z.strictObject({ partly: z.boolean().optional() });

const bandRange = z.object({ low: z.number(), high: z.number() });
export const componentSummary = z.object({
  position: z.number().int(),
  skill: examSkill,
  status: componentStatus,
  provenance,
  title: z.string(),
  detail: z.string(),
  seconds: z.number().int().nullable(),
  /** Seconds left on the server's clock when this response was made. */
  remaining: z.number().nullable(),
  repeat: z.boolean(),
});
export const examSummary = z.object({
  id: z.uuid(),
  module: examModule,
  kind: examKind,
  tier: examTier,
  timing: examTiming,
  status: examStatus,
  title: z.string(),
  seed: z.string(),
  created: z.string(),
  started: z.string().nullable(),
  finished: z.string().nullable(),
  components: z.array(componentSummary),
});

export const speakingPart = z.object({
  part: z.number().int(),
  id: z.string(),
  /** Longest recording for this part. */
  seconds: z.number().int(),
  prepare: z.number().int(),
  cue: z.string().nullable(),
  questions: z.array(z.string()),
  topic: z.string().nullable(),
});
export const recordingClip = z.object({ asset: z.string(), label: z.string(), startMs: z.number().int().nullable(), endMs: z.number().int().nullable(), seconds: z.number().nullable() });
export const componentContent = z.object({
  sections: sectionDetail.array(),
  recordings: recordingClip.array(),
  tasks: productive.extend({ part: z.number().int(), minWords: z.number().int(), minutes: z.number().int(), images: z.array(z.object({ asset: z.string(), page: z.number().int().nullable() })) }).array(),
  speaking: z.object({ topic: z.string().nullable(), origin: z.enum(["source", "editorial", "practice"]), parts: speakingPart.array() }).nullable(),
});
export const componentProgress = z.object({
  current: z.string().max(200).nullable().optional(),
  flags: z.array(z.string().max(160)).max(60).optional(),
  /** Listening: recording index and the furthest second heard. The server only lets it grow. */
  heard: z.object({ clip: z.number().int().min(0).max(9), at: z.number().min(0).max(7200), ended: z.boolean() }).optional(),
});
export const examActive = z.object({
  position: z.number().int(),
  skill: examSkill,
  practice: z.uuid(),
  revision: z.number().int(),
  started: z.string(),
  seconds: z.number().int().nullable(),
  remaining: z.number().nullable(),
  progress: componentProgress,
  payload: submission.nullable(),
  content: componentContent,
});

export const assessmentLink = z.object({
  ordinal: z.number().int(),
  label: z.string(),
  /** none: not requested; nothing: no answer to assess; short: too short to assess; waiting: requested, not sent yet */
  state: z.enum(["none", "nothing", "short", "waiting", "running", "done", "partial", "failed"]),
  assessment: z.uuid().nullable(),
  band: z.number().nullable(),
  words: z.number().int().nullable(),
  recording: z.uuid().nullable(),
  seconds: z.number().nullable(),
});
/** An answer whose estimate was asked for and that the server has still to send: there is no assessment of it yet. */
export const waitingAnswer = z.object({
  exam: z.uuid(),
  title: z.string(),
  session: z.uuid(),
  skill: z.enum(["writing", "speaking"]),
  /** Named as its assessment will be, "Speaking Part 2". */
  area: z.string(),
  question: z.string().nullable(),
});
export const criterionEstimate = z.object({ criterion: z.string(), name: z.string(), band: z.number().nullable() });
export const typeResult = z.object({ type: z.string(), name: z.string(), correct: z.number().int(), total: z.number().int() });
export const componentResult = z.object({
  position: z.number().int(),
  skill: examSkill,
  status: componentStatus,
  provenance,
  practice: z.uuid().nullable(),
  seconds: z.number().int().nullable(),
  allowed: z.number().int().nullable(),
  /** True when the material was withdrawn after the attempt: the score stays, the text is withheld. */
  withheld: z.boolean(),
  objective: z
    .object({
      raw: z.number().int(),
      maximum: z.number().int(),
      unanswered: z.number().int(),
      types: typeResult.array(),
      details: z.array(z.object({ id: z.string(), number: z.number().int(), input: z.string().nullable(), correct: z.boolean(), answer: z.string(), explanation: z.string().nullable(), type: z.string() })),
      transcripts: z.array(z.object({ id: z.string(), transcript: z.string() })),
    })
    .nullable(),
  productive: z.object({ responses: z.array(z.string()), items: assessmentLink.array(), criteria: criterionEstimate.array() }).nullable(),
  content: componentContent.nullable(),
  /** Estimated band range. Null with a reason when the evidence does not support one. */
  band: bandRange.nullable(),
  bandNote: z.string(),
});
export const examResults = z.object({
  components: componentResult.array(),
  overall: bandRange.nullable(),
  overallState: z.enum(["estimated", "pending", "not_requested", "incomplete", "insufficient", "not_applicable"]),
  overallNote: z.string(),
  assess: z.object({
    available: z.boolean(),
    requested: z.boolean(),
    total: z.number().int(),
    done: z.number().int(),
    running: z.number().int(),
    waiting: z.number().int(),
    /** Minutes for the work still open, from the server's configured per-assessment estimate. */
    minutes: z.tuple([z.number().int(), z.number().int()]).nullable(),
    note: z.string().nullable(),
    capacity: examCapacity,
  }),
  recommendations: z.array(z.object({ text: z.string(), href: z.string(), skill: examSkill })),
});
export const examDetail = examSummary.extend({
  notes: z.array(z.string()),
  active: examActive.nullable(),
  results: examResults.nullable(),
});
export const examDraft = z.strictObject({ revision: z.number().int().min(0), payload: submission.nullable(), progress: componentProgress });
export const examSaved = z.object({ revision: z.number().int(), remaining: z.number().nullable() });

export type ExamKind = z.infer<typeof examKind>;
export type ExamTier = z.infer<typeof examTier>;
export type ExamTiming = z.infer<typeof examTiming>;
export type ExamSkill = z.infer<typeof examSkill>;
export type ExamCreate = z.infer<typeof examCreate>;
export type ExamMode = z.infer<typeof examMode>;
export type ExamModes = z.infer<typeof examModes>;
export type ExamSummary = z.infer<typeof examSummary>;
export type ExamDetail = z.infer<typeof examDetail>;
export type ExamActive = z.infer<typeof examActive>;
export type ExamResults = z.infer<typeof examResults>;
export type ComponentSummary = z.infer<typeof componentSummary>;
export type ComponentResult = z.infer<typeof componentResult>;
export type ComponentContent = z.infer<typeof componentContent>;
export type ComponentProgress = z.infer<typeof componentProgress>;
export type SpeakingPart = z.infer<typeof speakingPart>;
export type RecordingClip = z.infer<typeof recordingClip>;
export type AssessmentLink = z.infer<typeof assessmentLink>;
export type WaitingAnswer = z.infer<typeof waitingAnswer>;
export type Provenance = z.infer<typeof provenance>;
export type QuestionTypeId = z.infer<typeof questionTypeId>;
