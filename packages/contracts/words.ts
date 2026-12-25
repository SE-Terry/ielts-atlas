import { z } from "zod";

// Word look-up: a selected word, or an entry of the word list, in simple English and in Vietnamese.
export const wordQuery = z
  .strictObject({ text: z.string().max(200).optional(), entry: z.string().min(1).max(200).optional() })
  .refine((q) => (q.text === undefined) !== (q.entry === undefined), "Either a text or an entry");
export const wordMeaning = z.object({ headword: z.string(), pos: z.string(), text: z.string(), example: z.string().nullable(), source: z.enum(["simple", "wordnet"]) });
/** Atlas corrected this one: it is not Google's text, so it must not carry Google's mark. */
const corrected = z.literal(true).optional();
export const wordLookUp = z.object({
  /** unknown: no dictionary has it, so nothing opens. paused: a full mock exam is open. */
  state: z.enum(["found", "unknown", "paused"]),
  /** As the dictionary writes it: the base word of a form, the phrase in a pattern. Also what Cambridge is asked for. */
  word: z.string().nullable(),
  meanings: z.array(wordMeaning),
  /** The entry of the word list, if there is one. */
  entry: z.string().nullable(),
  /** ask: not translated yet, `words/translate` does it. hidden: the learner switched it off. */
  vietnamese: z.object({ state: z.enum(["ready", "ask", "unavailable", "hidden"]), text: z.string().nullable(), corrected }),
});
export const wordTranslation = z.object({ state: z.enum(["ready", "unavailable", "unknown", "hidden"]), text: z.string().nullable(), corrected });
export const wordSettings = z.strictObject({ vietnamese: z.boolean() });
export type WordMeaning = z.infer<typeof wordMeaning>;
export type WordLookUp = z.infer<typeof wordLookUp>;
export type WordTranslation = z.infer<typeof wordTranslation>;
export type WordSettings = z.infer<typeof wordSettings>;
