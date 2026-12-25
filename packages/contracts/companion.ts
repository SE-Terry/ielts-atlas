/**
 * Phase 10A: AI learning companion. Shapes shared by the API (apps/api/src/companion, tutor.ts) and
 * the web client. The learner is always the signed-in account; no shape here carries a learner id.
 * Built on the shared contracts of Phase 10B (./ai) and Phase 10C (./education): their types are used
 * as they are, and nothing here defines them again. See docs/phase10a-interface-contract.md.
 */
import { z } from "zod";
import { geminiPause, type TutorEventV1 } from "./ai";
import { educationalEvidenceV1, passagePosition, transcriptPosition } from "./education";

/** How the place of the evidence is known, in the words of Phase 10C. Nothing finer than this may be claimed. */
export const evidenceMethod = z.union([passagePosition.shape.verificationMethod, transcriptPosition.shape.verificationMethod]);
/** The published note on one question, as the learner may see it after handing the work in. */
export const studyNote = educationalEvidenceV1.pick({ skill: true, questionType: true, explanation: true, strategy: true, commonError: true, whyWrongAlternatives: true, humanVerified: true }).extend({
  method: evidenceMethod,
  /** A sentence that was found, word for word, in the learner's own copy of the text. Otherwise null. */
  excerpt: z.string().nullable(),
  /** The same words inside their whole sentence, for reading on the page only: no model is given this. */
  display: z.string().nullable().optional(),
});

// Context -----------------------------------------------------------------------------------
/** A reference to one of the learner's own records. The server checks ownership on every use. */
export const contextRef = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("assessment"), id: z.uuid() }),
  /** A finished Reading or Listening practice; `item` narrows it to one question. */
  z.strictObject({ type: z.literal("practice"), id: z.uuid(), item: z.string().max(160).optional() }),
  z.strictObject({ type: z.literal("exam"), id: z.uuid() }),
  z.strictObject({ type: z.literal("word"), id: z.string().min(1).max(160) }),
  z.strictObject({ type: z.literal("textbook"), id: z.string().min(1).max(160), page: z.number().int().positive().optional() }),
  z.strictObject({ type: z.literal("workbook"), id: z.uuid(), activity: z.string().max(160).optional() }),
  z.strictObject({ type: z.literal("interview"), id: z.uuid() }),
  z.strictObject({ type: z.literal("plan"), id: z.literal("current") }),
]);
export const contextType = z.enum(["assessment", "practice", "exam", "word", "textbook", "workbook", "interview", "plan"]);
/** What the learner sees about a context. Text sent to a model is never part of this. */
export const contextCard = z.object({
  type: contextType,
  id: z.string(),
  item: z.string().optional(),
  page: z.number().int().optional(),
  activity: z.string().optional(),
  label: z.string(),
  detail: z.string().nullable(),
  href: z.string().nullable(),
  /** The material may only be used by the model on this server. */
  localOnly: z.boolean(),
  /** Questions that make sense for this record. */
  suggestions: z.array(z.string()).max(4),
  /** For one question of a finished practice: readable at once, without asking a model. */
  note: studyNote.nullable().optional(),
});

// Evidence ----------------------------------------------------------------------------------
/**
 * What a reference is worth. `verified_source`: catalogue material with a known source.
 * `learner_record`: the learner's own answer or score. `ai_estimate`: an earlier AI judgement.
 * `teaching_note`: an explanation written for Atlas.
 */
export const standing = z.enum(["verified_source", "learner_record", "ai_estimate", "teaching_note"]);
export const tutorSource = z.object({
  ref: z.string(),
  id: z.string(),
  title: z.string(),
  locator: z.string(),
  kind: z.string(),
  standing: standing.optional(),
  version: z.string().optional(),
  /** Never sent to an external provider. */
  localOnly: z.boolean().optional(),
  href: z.string().nullable().optional(),
  /** Only for study notes on a question: how precisely their evidence is known. */
  method: evidenceMethod.nullable().optional(),
  excerpt: z.string().max(600).nullable().optional(),
});

// Tutor -------------------------------------------------------------------------------------
export const tutorStage = z.enum(["queued", "preparing", "starting_model", "generating"]);
export const tutorError = z.enum([
  "exam_active", "budget", "cancelled", "unavailable", "timeout", "queue_timeout", "interrupted", "invalid_output", "context_gone",
]);
export const tutorMessage = z.object({
  id: z.uuid(),
  role: z.enum(["user", "assistant"]),
  status: z.enum(["pending", "complete", "failed", "cancelled"]),
  /** Empty until the whole answer has passed its checks. */
  content: z.string(),
  sources: z.array(tutorSource).nullable(),
  citations: z.array(z.string()).nullable(),
  links: z.array(z.object({ id: z.string(), area: z.string(), text: z.string(), href: z.string() })).nullable(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  created: z.string(),
  stage: tutorStage.nullable().optional(),
  error: tutorError.nullable().optional(),
  attempt: z.number().int().optional(),
  localOnly: z.boolean().optional(),
  notes: z.array(z.string()).nullable().optional(),
  followups: z.array(z.string()).nullable().optional(),
});
export const tutorConversation = z.object({ id: z.uuid(), title: z.string(), created: z.string(), updated: z.string(), context: contextCard.nullable().optional() });
export const tutorDetail = tutorConversation.extend({ messages: z.array(tutorMessage), pending: z.boolean() });
export const tutorAsk = z.strictObject({
  conversation: z.uuid().optional(),
  message: z.string().trim().min(2).max(2000),
  /** Same key, same request: a repeated send never asks twice. */
  requestId: z.uuid().optional(),
  /** For a new conversation. */
  context: contextRef.optional(),
});
export const tutorEdit = z.strictObject({ title: z.string().trim().min(1).max(80).optional(), context: contextRef.nullable().optional() });
export const tutorStatus = z.object({
  available: z.boolean(),
  /** The companion's own switch: contexts, examiner and coaching. */
  companion: z.boolean(),
  /** Closed while a section of an examination under test conditions is running. */
  exam: z.boolean(),
  route: z.enum(["cloud", "local"]).nullable(),
  /** Set while Gemini would answer this learner but rests; `route` is then local. */
  geminiPause: geminiPause.nullable(),
  /** Assessments ahead of a local answer. */
  waiting: z.number().int(),
  remaining: z.number().int(),
});
/**
 * TutorEventV1 of Phase 10B, checked at the browser. GET tutor/messages/:id/events sends these over
 * server-sent events; `after` names the last `seq` received, so a new connection continues there.
 * `delta` carries text that has passed every check: an answer arrives in one go, not word by word.
 */
const event = { v: z.literal(1), id: z.string(), seq: z.number().int().min(0) };
export const tutorEvent = z.discriminatedUnion("type", [
  z.object({ ...event, type: z.enum(["queued", "generating", "cancelled", "complete"]) }),
  z.object({ ...event, type: z.literal("delta"), text: z.string() }),
  z.object({ ...event, type: z.literal("failed"), reason: z.enum(["restricted", "quota", "unavailable", "invalid_output"]) }),
]) satisfies z.ZodType<TutorEventV1>;

// Virtual Speaking examiner -----------------------------------------------------------------
export const interviewMode = z.enum(["guided", "interview"]);
export const interviewPhase = z.enum(["intro", "ask", "prepare", "speak", "done"]);
export const interviewPart = z.object({
  part: z.number().int(),
  ordinal: z.number().int(),
  cue: z.string().nullable(),
  questions: z.array(z.string()),
  /** Longest recording of this part and its preparation time, in seconds. */
  seconds: z.number().int(),
  prepare: z.number().int(),
  recording: z.object({ id: z.uuid(), seconds: z.number() }).nullable(),
  assessment: z.object({ id: z.uuid(), status: z.string() }).nullable(),
  /** Guided practice only. */
  coaching: z.object({ aim: z.string(), tips: z.array(z.string()), phrases: z.array(z.string()), followups: z.array(z.string()),
    /** Guided-coaching modules of Phase 10C for this part. Those of the other modes are never sent. */
    modules: z.array(z.object({ id: z.string(), title: z.string(), guidance: z.string(), practise: z.array(z.string()), caution: z.string() })), limit: z.string().nullable() }).nullable(),
});
export const interview = z.object({
  id: z.uuid(),
  mode: interviewMode,
  topic: z.string(),
  practice: z.uuid(),
  part: z.number().int(),
  question: z.number().int(),
  phase: interviewPhase,
  revision: z.number().int(),
  /** Preparation time left on the server's clock; null outside preparation. */
  prepareLeft: z.number().nullable(),
  created: z.string(),
  finished: z.string().nullable(),
  parts: z.array(interviewPart),
});
export const interviewSummary = interview.pick({ id: true, mode: true, topic: true, part: true, phase: true, created: true, finished: true }).extend({ recorded: z.number().int() });
export const interviewStart = z.strictObject({ mode: interviewMode, topic: z.string().max(120).optional() });
export const interviewMove = z.strictObject({ revision: z.number().int().min(0), action: z.enum(["begin", "next", "ready", "finish_part", "skip_part", "restart_part"]) });
export const interviewLobby = z.object({
  topics: z.array(z.string()),
  recording: z.boolean(),
  /** Examinations under test conditions live in the exam engine; this only says whether one can start. */
  strict: z.object({ available: z.boolean(), reason: z.string().nullable() }),
  recent: z.array(interviewSummary),
});

// Coaching ----------------------------------------------------------------------------------
export const coachingKind = z.enum(["lesson", "practice", "vocabulary", "grammar", "writing", "speaking"]);
export const coachingEvidence = z.object({ label: z.string(), detail: z.string(), href: z.string().nullable(), standing });
export const coachingStep = z.object({
  key: z.string(),
  kind: coachingKind,
  skill: z.enum(["reading", "listening", "writing", "speaking", "language"]),
  title: z.string(),
  why: z.string(),
  minutes: z.number().int(),
  evidence: z.array(coachingEvidence).max(4),
  /** How much the evidence supports: `limited` is said to the learner in words. */
  confidence: z.enum(["limited", "moderate", "good"]),
  /**
   * From the remediation catalogue of Phase 10C, whose thresholds decide `standing`: `observation` is an
   * early sign, `pattern` has been seen often enough in separate sessions. Null: too little for either.
   */
  remediation: z.object({ pattern: z.string(), version: z.string(), standing: z.enum(["observation", "pattern"]).nullable(), basis: z.string(), explanation: z.string(), activities: z.array(z.string()), followUp: z.string() }).nullable().optional(),
  href: z.string(),
  /** Planner activity this can become, when the learner has a plan. */
  plan: z.enum(["vocabulary_review", "reading_practice", "listening_practice", "writing_practice", "speaking_practice", "course_lesson", "textbook_study"]).nullable(),
  resource: z.object({ title: z.string(), href: z.string(), source: z.string(), version: z.string() }).nullable(),
});
export const coaching = z.object({
  step: coachingStep.nullable(),
  /** The next candidates, shown only on request. */
  others: z.array(coachingStep).max(3),
  hasPlan: z.boolean(),
  note: z.string().nullable(),
});
export const coachingDecision = z.strictObject({ key: z.string().min(1).max(120), decision: z.enum(["accepted", "dismissed"]), schedule: z.boolean().optional(), /** The finished mock the step was shown on. */ exam: z.uuid().optional() });
export const coachingOutcome = z.object({ href: z.string().nullable(), scheduled: z.boolean(), message: z.string(), coaching });
export const examReview = z.object({
  exam: z.uuid(),
  /** False while AI estimates are still coming; everything already known is shown. */
  complete: z.boolean(),
  pending: z.string().nullable(),
  objective: z.array(z.object({ skill: z.enum(["reading", "listening"]), raw: z.number().int(), maximum: z.number().int(), weakest: z.string().nullable() })),
  criteria: z.array(z.object({ skill: z.enum(["writing", "speaking"]), name: z.string(), band: z.number() })),
  disagreements: z.array(z.object({ label: z.string(), detail: z.string(), href: z.string() })),
  steps: z.array(coachingStep).max(3),
});

export type ContextRef = z.infer<typeof contextRef>;
export type ContextCard = z.infer<typeof contextCard>;
export type TutorSource = z.infer<typeof tutorSource>;
export type TutorMessage = z.infer<typeof tutorMessage>;
export type TutorConversation = z.infer<typeof tutorConversation>;
export type TutorDetail = z.infer<typeof tutorDetail>;
export type TutorStatus = z.infer<typeof tutorStatus>;
export type TutorStage = z.infer<typeof tutorStage>;
export type TutorError = z.infer<typeof tutorError>;
export type TutorEvent = TutorEventV1;
export type EvidenceMethod = z.infer<typeof evidenceMethod>;
export type StudyNote = z.infer<typeof studyNote>;
export type Interview = z.infer<typeof interview>;
export type InterviewPart = z.infer<typeof interviewPart>;
export type InterviewMove = z.infer<typeof interviewMove>;
export type InterviewLobby = z.infer<typeof interviewLobby>;
export type InterviewSummary = z.infer<typeof interviewSummary>;
export type Coaching = z.infer<typeof coaching>;
export type CoachingStep = z.infer<typeof coachingStep>;
export type CoachingEvidence = z.infer<typeof coachingEvidence>;
export type ExamReview = z.infer<typeof examReview>;
