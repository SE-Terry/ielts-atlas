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
