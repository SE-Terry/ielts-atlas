import { z } from "zod";
export const learnId = z.string().regex(/^[a-z][a-z0-9-]{0,79}$/);
const str = z.string().trim().min(1).max(12000);
const strings = z.array(str);
export const activity = z.object({
  id: learnId,
  title: str,
  skill: str,
  kind: z.enum([
    "single",
    "multiple",
    "tfng",
    "ynng",
    "blank",
    "completion",
    "matching",
    "ordering",
    "short",
    "formation",
    "error",
    "correction",
    "vocabulary",
    "grammar",
    "writing",
    "speaking",
    "reflection",
    "listening",
    "reading",
  ]),
  prompt: str,
  learn: str,
  example: str,
  hint: str,
  options: strings.optional(),
  audio: str.optional(),
  word: str.optional(),
  optional: z.boolean().optional(),
  practice: z.enum(["writing", "speaking", "reading", "listening"]).optional(),
});
export const lesson = z.object({ id: learnId, title: str, activities: z.array(activity).min(1) });
export const unit = z.object({ id: learnId, title: str, lessons: z.array(lesson).min(1) });
export const course = z.object({
  id: learnId,
  title: str,
  series: str,
  description: str,
  version: z.number().int().positive(),
  level: str,
  band: str,
  skills: strings.min(1),
  objectives: strings.min(1),
  minutes: z.number().int().positive(),
  prerequisites: strings,
  source: str,
  units: z.array(unit).min(1),
});
export const learnAttempt = z.object({
  activity: learnId,
  response: strings,
  correct: z.boolean().nullable(),
  answers: strings,
  explanation: str,
  created: str,
});
export const practiceReference = z.object({
  practiceId: z.uuid(),
  skill: str,
  assessmentId: z.uuid().nullable(),
  status: str,
});
export type PracticeReference = z.infer<typeof practiceReference>;
export const workbook = z.object({
  id: z.uuid(),
  course: learnId,
  version: z.number().int(),
  active: z.boolean(),
  current: learnId,
  drafts: z.record(learnId, z.array(z.string())),
  attempts: z.array(learnAttempt),
  completed: strings,
  due: strings,
  updated: str,
  started: str,
  finished: z.boolean(),
  links: z.array(practiceReference.extend({ activity: learnId })),
});
export const learnNote = z.object({
  scope: z.string().regex(/^[a-z0-9][-a-z0-9:.]{0,319}$/),
  body: z.string().max(12000),
});
export const learnState = z.object({
  courses: z.array(course),
  sessions: z.array(workbook),
  notes: z.array(learnNote),
});
export type Activity = z.infer<typeof activity>;
export type Lesson = z.infer<typeof lesson>;
export type Unit = z.infer<typeof unit>;
export type Course = z.infer<typeof course>;
export type LearnAttempt = z.infer<typeof learnAttempt>;
export type Workbook = z.infer<typeof workbook>;
export type LearnNote = z.infer<typeof learnNote>;
export type LearnState = z.infer<typeof learnState>;

export const book = z.object({
  id: learnId,
  series: str,
  title: str,
  level: str,
  publisher: str,
  edition: str,
  description: str,
  url: z.url({ protocol: /^https$/ }).optional(),
  isbn: str.optional(),
  band: str.optional(),
  authors: strings.optional(),
  authorScope: str.optional(),
  preview: z
    .string()
    .regex(/^https:\/\/assets\.cambridge\.org\/[0-9]+\/[0-9]+\/excerpt\/[0-9]+_excerpt\.pdf$/)
    .optional(),
  previewIsbn: z
    .string()
    .regex(/^\d{13}$/)
    .optional(),
  programme: learnId.optional(),
});
export const bookResource = z.object({
  id: z.string().regex(/^[a-f0-9]{64}$/),
  title: str,
  category: str,
  mime: str,
  pages: z.array(z.number().int().positive()),
  editionIsbn: z
    .string()
    .regex(/^\d{13}$/)
    .optional(),
  sections: z.record(z.string(), str).optional(),
  linkedAudio: z.record(z.string(), z.array(z.string().regex(/^[a-f0-9]{64}$/))).optional(),
  duration: z.number().nullable(),
  track: str.optional(),
  unit: str.optional(),
  transcript: str.optional(),
});
const pageNo = z.number().int().min(1).max(10000);
export const positionChange = z.strictObject({
  resource: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  page: pageNo.optional(),
  ownPage: pageNo.nullable().optional(),
  unit: z.string().max(120).optional(),
  chapters: z.string().max(2000).optional(),
  results: z.string().max(4000).optional(),
  review: z.union([z.iso.date(), z.literal("")]).optional(),
  marks: z.array(pageNo).max(1000).optional(),
  words: z.string().max(2000).optional(),
  edition: z.string().max(160).optional(),
});
export const readingPosition = positionChange.extend({
  documents: z
    .record(z.string().regex(/^[a-f0-9]{64}$/), z.object({ page: pageNo, marks: z.array(pageNo) }))
    .optional(),
});
export const bookshelf = z.array(
  book.extend({ resources: z.array(bookResource), position: readingPosition }),
);
export type Book = z.infer<typeof bookshelf>[number];
export type ReadingPosition = z.infer<typeof readingPosition>;

// Phase 9.5-9.6: Academic Textbook Intelligence contracts (strictly additive)
export const academicClassification = z.enum([
  "academic_specific",
  "shared_ielts",
  "general_foundation",
  "general_training_specific",
]);

export const textbookUnit = z.object({
  unitKey: z.string(),
  bookId: learnId,
  asset: z.string().regex(/^[a-f0-9]{64}$/),
  unitNumber: z.number().int().nullable(),
  title: str,
  printedStartPage: z.number().int().nullable(),
  printedEndPage: z.number().int().nullable(),
  pdfStartPage: z.number().int().positive(),
  pdfEndPage: z.number().int().positive(),
  academicClassification,
  skills: strings,
  learningObjectives: z.array(z.string()),
  validationState: z.string(),
  exerciseCount: z.number().int().nonnegative(),
  completedExerciseCount: z.number().int().nonnegative(),
  verifiedAudioCount: z.number().int().nonnegative(),
});

export const verifiedAudioLink = z.object({
  id: z.string(),
  audioAsset: z.string().regex(/^[a-f0-9]{64}$/),
  pdfAsset: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
  unitKey: z.string().nullable(),
  pageNumbers: z.array(z.number().int().positive()),
  discNumber: z.number().int().nullable(),
  trackNumber: z.string().nullable(),
  title: z.string(),
  classification: z.string(),
  durationSeconds: z.number().nullable(),
  transcriptProvenance: z.enum(["publisher_verified", "machine_generated", "none"]),
  transcriptText: z.string().nullable(),
  transcriptHiddenUntilSubmit: z.boolean(),
  confidence: z.number(),
});

export const textbookExerciseSummary = z.object({
  id: z.string(),
  bookId: learnId,
  asset: z.string().regex(/^[a-f0-9]{64}$/),
  unitKey: z.string(),
  section: z.string(),
  exerciseNumber: z.string(),
  title: str,
  pageStart: z.number().int().positive(),
  pageEnd: z.number().int().positive(),
  printedPages: z.array(z.number().int().positive()),
  skill: z.string(),
  academicRelevance: academicClassification,
  questionType: z.string(),
  learningObjective: z.string(),
  topic: z.string().nullable(),
  cefrLevel: z.string().nullable(),
  estimatedMinutes: z.number().int().positive(),
  interactiveMode: z.enum(["objective", "guided_subjective", "pronunciation_self_review", "reference_only"]),
  validationState: z.string(),
  audioCount: z.number().int().nonnegative(),
  hasDraft: z.boolean(),
  attemptCount: z.number().int().nonnegative(),
  lastCorrect: z.boolean().nullable(),
  lastScoreRaw: z.number().int().nullable(),
  lastScoreMax: z.number().int().nullable(),
});

export const textbookExerciseAttempt = z.object({
  id: z.number().int(),
  response: z.record(z.string(), z.string()),
  scoreRaw: z.number().int().nullable(),
  scoreMax: z.number().int().nullable(),
  correct: z.boolean().nullable(),
  feedback: z.record(z.string(), z.unknown()),
  practiceId: z.uuid().nullable(),
  created: z.string(),
});

export const textbookExerciseDetail = textbookExerciseSummary.extend({
  edition: z.string(),
  instructions: z.string(),
  content: z.record(z.string(), z.unknown()),
  audioRefs: z.array(z.record(z.string(), z.unknown())),
  transcriptRefs: z.array(z.record(z.string(), z.unknown())),
  prerequisites: z.array(z.string()),
  draft: z.record(z.string(), z.string()).nullable(),
  attempts: z.array(textbookExerciseAttempt),
});

export const textbookIntelligence = z.object({
  bookId: learnId,
  units: z.array(textbookUnit),
  exercises: z.array(textbookExerciseSummary),
  verifiedAudio: z.array(verifiedAudioLink),
  summary: z.object({
    totalUnits: z.number().int().nonnegative(),
    verifiedExercises: z.number().int().nonnegative(),
    completedExercises: z.number().int().nonnegative(),
    verifiedAudioTracks: z.number().int().nonnegative(),
    verifiedPageAudioLinks: z.number().int().nonnegative(),
    objectiveExercises: z.number().int().nonnegative(),
    guidedSelfReviewExercises: z.number().int().nonnegative(),
  }),
});

export const phase7TextbookCatalogItem = z.object({
  id: z.string(),
  kind: z.enum(["textbook_exercise", "grammar_lesson", "vocabulary_lesson", "pronunciation_activity", "course_lesson"]),
  title: z.string(),
  skill: z.string(),
  academicRelevance: academicClassification,
  learningObjective: z.string(),
  topic: z.string().nullable(),
  estimatedMinutes: z.number().int().positive(),
  cefrLevel: z.string().nullable(),
  prerequisites: z.array(z.string()),
  bookId: z.string().nullable(),
  unitKey: z.string().nullable(),
  exerciseId: z.string().nullable(),
  courseId: z.string().nullable(),
  pageStart: z.number().int().nullable(),
  available: z.boolean(),
  practiceReady: z.boolean(),
  interactiveMode: z.string(),
  href: z.string(),
});

export const phase7TextbookCatalog = z.object({
  version: z.string(),
  academicDirection: z.literal("academic_focused"),
  counts: z.object({
    textbookExercises: z.number().int().nonnegative(),
    grammarLessons: z.number().int().nonnegative(),
    vocabularyLessons: z.number().int().nonnegative(),
    pronunciationActivities: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
  }),
  items: z.array(phase7TextbookCatalogItem),
});

export type TextbookIntelligence = z.infer<typeof textbookIntelligence>;
export type TextbookExerciseDetail = z.infer<typeof textbookExerciseDetail>;
export type TextbookExerciseSummary = z.infer<typeof textbookExerciseSummary>;
export type Phase7TextbookCatalog = z.infer<typeof phase7TextbookCatalog>;
