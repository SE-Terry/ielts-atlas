import { disclosureV1, geminiPause } from "./ai";
import { z } from "zod";
import { ownWord } from "./words";
export const id = z.string().regex(/^[\w.-]{1,160}$/),
  text = z.string(),
  integer = z.number().int(),
  nullable = text.nullable(),
  strings = z.array(text);
export const empty = z.strictObject({}),
  byId = z.strictObject({ id }),
  sessionId = z.strictObject({ id: z.uuid() });
export const page = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
});
const filter = text.trim().min(1).max(150).optional(),
  bool = z.enum(["true", "false"]).optional();
export const moduleName = z.enum(["Academic", "General Training"]);
export const skill = z.enum(["writing", "speaking", "reading", "listening"]);
export const search = page.extend({
  q: filter,
  source: id.optional(),
  sort: z.enum(["id", "text"]).default("id"),
});
export const promptQuery = search.extend({
  module: moduleName.optional(),
  task: z.coerce.number().int().min(1).max(2).optional(),
  part: z.coerce.number().int().min(1).max(3).optional(),
  theme: filter,
  topic: filter,
  subtopic: filter,
  type: filter,
  visual: filter,
  reported: filter,
  /** Pages opened before this release still send it. It has no effect: learners only ever get ready questions. */
  ready: bool,
  samples: bool,
  feedback: bool,
});
export const prompt = z.object({
  id,
  canonical_id: id,
  source: id,
  original_id: nullable,
  origin: nullable,
  area: text,
  skill,
  module: moduleName.nullable(),
  part: integer,
  category: text,
  ready: z.boolean(),
  visual: nullable,
  asset: nullable,
  page: integer.nullable(),
  audio: nullable,
  reported: nullable,
  themes: strings,
  subtopics: strings,
  types: strings,
  topic: nullable,
  cue: nullable,
  questions: strings,
  body: text,
  samples: z.boolean(),
  feedback: z.boolean(),
});
export const script = z.object({
  id,
  source: id,
  asset: id,
  page: integer,
  end_page: integer,
  question_id: nullable,
  author_type: text,
  answer: nullable,
  words: integer.nullable(),
  score: z.number().nullable(),
  criteria_scores: z.record(text, z.number()).nullable(),
  comments: nullable,
});
export const resource = z.object({
  id,
  asset: id,
  topic: text,
  version: nullable,
  pdf_created: nullable,
  source: id,
  origin: nullable,
  body: text.optional(),
});
const status = z.enum([
  "exact_match",
  "probable_match",
  "unmatched",
  "multiple_candidates",
  "requires_review",
]);
export const vocabQuery = search.extend({
  prefix: filter,
  level: z.enum(["B1", "B2", "C1", "C2"]).optional(),
  pos: filter,
  topic: filter,
  guideword: filter,
  phrase: bool,
  status: status.optional(),
  definition: bool,
  pronunciation: bool,
  example: bool,
});
export const vocabulary = z.object({
  id,
  word: text,
  base_word: nullable,
  level: text,
  guideword: nullable,
  part_of_speech: nullable,
  topics: strings,
  status,
  sense_id: nullable,
  pronunciation: z.boolean(),
  has_example: z.boolean(),
  original_id: id,
  source: id,
  origin: text,
});
export const sense = z.object({
  id,
  source: id,
  definitions: strings,
  examples: strings,
  members: strings,
  permission: text,
  link: text,
  confirmed: z.boolean().optional(),
});
export const paper = z.object({ id, area: text, source: id, asset: id, name: text, complete: z.boolean() });
export const scenarios = z.array(z.object({ topic:text,ids:z.array(id).length(3) }));
export const section = z.object({
  kinds: strings.optional(),
  positions: integer.optional(),
  allowed_pages: z.array(integer).optional(),
  id,
  source: id,
  asset: id,
  area: text,
  page: integer,
  end_page: integer,
  audio: nullable,
  test_id: nullable,
  has_transcript: z.boolean(),
  ready: z.boolean(),
});
export const sectionDetail = section.extend({
  passage: nullable,
  groups: z.array(
    z.object({
      id,
      kind: text,
      first: integer,
      last: integer,
      instructions_and_items: text,
      items: z.array(z.object({ id, number: integer })),
    }),
  ),
});
export const asset = z.object({
  id,
  mime: text,
  size: integer,
  duration: z.number().nullable(),
  delivery: z.enum(["pages", "file"]),
  pages: z.array(integer),
  source: id,
  filename: nullable,
});
export const preferences = z.strictObject({
  module: moduleName.optional(),
  target: z.number().min(0).max(9).multipleOf(0.5).optional(),
  exam: z.iso.date().optional(),
  timezone: text.max(80).optional(),
  language: text.max(40).optional(),
  skills: z.array(skill).max(4).optional(),
  dailyGoal: integer.min(1).max(500).optional(),
});
export const start = z.strictObject({
  skill,
  selection: z
    .array(z.strictObject({ id, index: integer.nonnegative().optional() }))
    .min(1)
    .max(20),
  seconds: integer.min(10).max(14400).optional(),
});
const scalar = text.trim().min(1).max(256);
export const answer = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.enum(["choice", "matching", "boolean", "text"]), value: scalar }),
  z.strictObject({ kind: z.literal("number"), value: z.number() }),
  z.strictObject({ kind: z.enum(["ordered", "unordered"]), value: z.array(scalar).min(1).max(20) }),
]);
export const submission = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("objective"), answers: z.record(id, answer) }),
  z.strictObject({ kind: z.literal("written"), responses: z.array(text.max(30000)).min(1).max(20) }),
]);
export const practice = z.object({
  id: z.uuid(),
  v: id,
  skill,
  status: z.enum(["in_progress", "completed", "abandoned"]),
  mode: text,
  seconds: integer.nullable(),
  started: text,
  finished: nullable,
  selection: z.array(z.object({ id, index: integer.nullable() })),
  /** Phase 8: the exam this practice is a component of. */
  exam: z.uuid().nullable().optional(),
  /** A diagnostic test: its screen offers no word look-up. */
  diagnostic: z.boolean().optional(),
});
export const card = z.object({
  id,
  notes: nullable,
  sense: nullable,
  due: text,
  suspended: z.boolean(),
  state: z.looseObject({ reps: integer, difficulty: z.number() }),
  /** In the lists of cards: the word, when the learner added it. Otherwise the card is of an entry of the word list. */
  own: ownWord.nullish(),
});
export const learn = z.strictObject({ sense: id.optional(), notes: text.max(5000).optional() });
export const review = z.strictObject({
  grade: integer.min(1).max(4),
  expectedReviews: integer.nonnegative(),
});
export const error = z.object({ error: text, status: integer });
export type VocabularyEntry = z.infer<typeof vocabulary>;
export type DictionarySense = z.infer<typeof sense>;
export type PracticeSection = z.infer<typeof sectionDetail>;
export type Card = z.infer<typeof card>;
export type Answer = z.infer<typeof answer>;
export type Query = z.infer<typeof page>;
export type Prompt = z.infer<typeof prompt>;
export type Practice = z.infer<typeof practice>;
export type Submission = z.infer<typeof submission>;
// Response shapes shared by the API routes and the web client.
const counts = z.record(text, integer);
export const overview = z.object({
  version: id,
  entities: counts,
  ready: integer,
  exact: integer,
  individual_questions: integer,
  complete_reading: integer,
  complete_listening: integer,
});
export const coverage = z.array(z.object({ area: text, unit: text, total: integer, ready: integer }));
export const source = z.object({ id, publisher: text, permission: nullable, link: nullable });
export const speakingTopic = z.object({ id, topic: text, parts: z.array(integer), groups: integer });
export const supplement = z.object({ id, source: id, category: text, asset: id, filename: text, origin: nullable });
export const promptDetail = prompt.extend({
  references: z.array(z.object({ id, source: id, origin: nullable })),
  assessment: strings,
});
export const phrase = z.object({ id, topic: nullable, phrase: text, issue: nullable, meaning: text });
export const vocabularyDetail = vocabulary.extend({
  lexemes: z.array(
    z.object({
      id,
      lemma: text,
      pos: text,
      ipa: z.array(z.object({ text, variety: nullable })),
      forms: strings,
    }),
  ),
});
/** A word in the material itself: its other meanings in the list, and questions whose text uses it. Looked up, never written by AI. */
export const vocabularyUsage = z.object({
  meanings: z.array(z.object({ id, guideword: nullable, level: text, part_of_speech: nullable })),
  questions: z.array(z.object({ id, skill: z.enum(["writing", "speaking"]), part: integer, module: nullable, sentence: text, words: strings })),
});
export const paperDetail = paper.extend({ sections: sectionDetail.array() });
export const receipt = z.object({
  payload: submission,
  words: integer.nullable(),
  evaluation: text,
  result: z
    .object({
      version: integer,
      raw: integer,
      maximum: integer,
      details: z.array(
        z.object({
          id,
          answer: text,
          explanation: nullable,
          normalized: z.union([text, strings]),
          input: answer.nullable(),
          rule: text,
          points: integer,
          correct: z.boolean(),
        }),
      ),
      transcripts: z.array(z.object({ id, transcript: text })),
    })
    .nullable(),
  updated: text,
});
export const productive = z.object({
  id,
  body: text,
  questions: strings,
  cue: nullable,
  area: text,
  asset: nullable,
  page: integer.nullable(),
});
export const practiceDetail = practice.extend({
  content: z.union([productive.array(), sectionDetail.array()]),
  submission: receipt.nullable(),
});
export const profile = z.object({ name: text, email: text, preferences });
export const bookmark = z.object({ id, kind: text, created: text, active: z.boolean() });
export const reviewHistory = z.array(
  z.object({ entry: id, grade: integer, algorithm: text, reviewed: text, next_state: card.shape.state }),
);
export const vocabularyProgress = z.object({ cards: integer, due: integer, reviews: integer, studied: integer });
export const skillProgress = z.array(
  z.object({
    skill,
    started: integer,
    completed: integer,
    seconds: integer,
    answered: integer,
    correct: integer,
    maximum: integer,
    productive_selections: integer,
  }),
);
export type Overview = z.infer<typeof overview>;
export type Coverage = z.infer<typeof coverage>;
export type PromptDetail = z.infer<typeof promptDetail>;
export type VocabularyDetail = z.infer<typeof vocabularyDetail>;
export type PracticeDetail = z.infer<typeof practiceDetail>;
export type Receipt = z.infer<typeof receipt>;
export type Productive = z.infer<typeof productive>;
export type Profile = z.infer<typeof profile>;
export type Preferences = z.infer<typeof preferences>;
export type Bookmark = z.infer<typeof bookmark>;
export type SkillProgress = z.infer<typeof skillProgress>;
export type VocabularyProgress = z.infer<typeof vocabularyProgress>;
export type ReviewHistory = z.infer<typeof reviewHistory>;
export type Paper = z.infer<typeof paper>;
export type PaperDetail = z.infer<typeof paperDetail>;
export type Section = z.infer<typeof section>;
export type Asset = z.infer<typeof asset>;
export type Script = z.infer<typeof script>;
export type Resource = z.infer<typeof resource>;
export type Phrase = z.infer<typeof phrase>;
export type Supplement = z.infer<typeof supplement>;
export type SpeakingTopic = z.infer<typeof speakingTopic>;
export type Source = z.infer<typeof source>;
export type Skill = z.infer<typeof skill>;
export type ModuleName = z.infer<typeof moduleName>;
// Phase 5: AI assessment, notifications and learner AI preferences.
const json = z.any();
export const aiMode = z.enum(["dual", "local", "cloud"]);
export const aiPreferences = z.object({
  mode: aiMode,
  /** Writing answers may go to Google Gemini. */
  cloudConsent: z.boolean(),
  /** Tutor questions too: the learner agreed to the current notice, which names them. */
  tutorConsent: z.boolean(),
  consentVersion: nullable,
  consentAt: nullable,
  currentConsentVersion: text,
  providers: z.object({ gemini: z.boolean(), local: z.boolean() }),
  geminiPause: geminiPause.nullable(),
  /** Writing assessment available to this learner (enforced by the server). */
  enabled: z.boolean(),
  /** Speaking recording and assessment available to this learner. */
  speakingAudio: z.boolean(),
  /**
   * Recording-specific authorization to send voice recordings to Google Gemini. Separate from
   * cloudConsent (Writing answers): agreeing to one never implies the other.
   */
  audioConsent: z.boolean(),
  audioConsentAt: nullable,
  currentAudioConsentVersion: text,
  /** Which Speaking review routes this server offers right now. */
  speaking: z.object({ cloudAudio: z.boolean(), localOnly: z.boolean(), expectedMinutes: z.tuple([integer, integer]) }),
  tutor: z.boolean(),
  vocabularyNotes: z.boolean(),
  dualReview: z.boolean(),
  expectedMinutes: z.tuple([integer, integer]),
  limits: z.object({ dailyAssessments: integer, maxPending: integer, maxWords: integer }),
});
export const aiPreferencesUpdate = z.strictObject({ mode: aiMode, cloudConsent: z.boolean() });
export const aiAudioConsentUpdate = z.strictObject({ audioConsent: z.boolean() });
export const assessmentStart = z.strictObject({
  session: z.uuid(),
  ordinal: integer.min(0).max(19).default(0),
  /** Speaking: keep this recording on this server (local transcript and local model only). */
  localOnly: z.boolean().optional(),
});
export const assessmentStatus = z.enum([
  "queued", "preparing", "evaluating", "reconciling", "finalizing", "completed",
  "completed_with_uncertainty", "partially_completed", "retry_scheduled", "failed", "cancelled",
]);
export const assessmentSummary = z.object({
  id: z.uuid(),
  session: z.uuid(),
  skill,
  mode: aiMode,
  status: assessmentStatus,
  created: text,
  finished: nullable,
  question: text,
  area: text,
  estimatedTaskBand: z.number().nullable(),
});
export const assessmentRun = z.object({
  role: text,
  provider: text,
  status: text,
  attempts: integer,
  model: nullable,
  started: nullable,
  finished: nullable,
});
export const assessmentEvent = z.object({ at: text, stage: text, status: text, detail: nullable });
export const assessmentDetail = assessmentSummary.extend({
  disclosure: disclosureV1.optional(),
  response: text,
  words: integer,
  rubricVersion: text,
  promptVersion: text,
  runs: assessmentRun.array(),
  events: assessmentEvent.array(),
  result: json,
  expectedMinutes: z.tuple([integer, integer]),
  retryable: z.boolean(),
  cancellable: z.boolean(),
  audio: z.uuid().nullable(),
  /** Speaking: the recording's length, measured on the server (the statistic shown instead of a word count). */
  recordingSeconds: z.number().nullable().optional(),
});
export const recording = z.object({ id: z.uuid(), ordinal: integer, mime: text, bytes: integer, duration: z.number(), created: text });
export type Recording = z.infer<typeof recording>;
export const assessmentReviews = z.object({
  reviews: z.record(text, json),
  crossReviews: z.record(text, json),
});
export const notification = z.object({
  id: integer,
  kind: text,
  title: text,
  body: text,
  link: nullable,
  created: text,
  read: nullable,
});
export type AIPreferences = z.infer<typeof aiPreferences>;
export type AssessmentSummary = z.infer<typeof assessmentSummary>;
export type AssessmentDetail = z.infer<typeof assessmentDetail>;
export type AssessmentReviews = z.infer<typeof assessmentReviews>;
export type Notification = z.infer<typeof notification>;

// AI tutor, Speaking examiner and coaching (Phase 10A)
export * from "./companion";

// AI vocabulary enrichment (a separate, unverified layer)
export const vocabularyEnrichment = z.object({
  entry: z.string(),
  version: z.number(),
  status: z.enum(["ai_suggested", "needs_review", "verified", "rejected"]),
  chosenSense: z.string().nullable(),
  confidence: z.number(),
  payload: z.object({
    definition: z.string(),
    explanation: z.string(),
    examples: z.array(z.string()),
    collocations: z.array(z.string()),
    synonyms: z.array(z.string()),
    antonyms: z.array(z.string()),
    commonMistakes: z.array(z.string()),
    vietnamese: z.string(),
    issues: z.array(z.string()).optional(),
  }).passthrough(),
  provider: z.string(),
  model: z.string(),
  created: z.string(),
});
export type VocabularyEnrichment = z.infer<typeof vocabularyEnrichment>;
export * from "./learn";
export * from "./words";
export * as learning from "./learning";
