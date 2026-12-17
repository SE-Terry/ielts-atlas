import { z } from "zod";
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
export const section = z.object({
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
});
export const card = z.object({
  id,
  notes: nullable,
  sense: nullable,
  due: text,
  suspended: z.boolean(),
  state: z.looseObject({ reps: integer, difficulty: z.number() }),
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
