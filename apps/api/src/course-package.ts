import { z } from "zod";
import { activity, course, lesson, unit } from "../../../packages/contracts/learn";
import { compareList } from "./scoring";
const item = activity
  .extend({
    answers: z.array(z.string().trim().min(1).max(4000)).min(1).optional(),
    explanation: z.string().trim().min(1).max(12000),
    audio: z
      .string()
      .regex(/^(?:[a-z0-9-]+\.mp3|[a-f0-9]{64})$/)
      .optional(),
  })
  .strict();
const pkg = course
  .extend({
    units: z
      .array(
        unit
          .extend({ lessons: z.array(lesson.extend({ activities: z.array(item).min(1) }).strict()).min(1) })
          .strict(),
      )
      .min(1),
  })
  .strict();
export type Package = z.infer<typeof pkg>;
export type Item = z.infer<typeof item>;
export function activities(p: Package) {
  return p.units.flatMap((u) => u.lessons.flatMap((l) => l.activities));
}
const self = new Set(["writing", "speaking", "reflection"]);
export function parsePackage(input: unknown) {
  const p = pkg.parse(input);
  const ids = new Set<string>();
  function unique(id: string) {
    if (ids.has(id)) throw Error(`Duplicate course identifier ${id}`);
    ids.add(id);
  }
  for (const u of p.units) {
    unique(u.id);
    for (const l of u.lessons) {
      unique(l.id);
      if (l.activities.every((a) => a.optional)) throw Error("A lesson needs a required activity");
      for (const a of l.activities) {
        unique(a.id);
        if (self.has(a.kind) === !!a.answers) throw Error(`Invalid key policy ${a.id}`);
        if (a.kind === "listening" && !a.audio) throw Error(`Missing track ${a.id}`);
        if (["single", "tfng", "ynng", "multiple", "ordering", "matching"].includes(a.kind) && !a.options)
          throw Error(`Missing options ${a.id}`);
        if (a.options) {
          const choices = new Set(a.options);
          if (
            choices.size > 50 ||
            a.options.some((x) => x.length > 4000) ||
            new Set(a.answers).size !== a.answers?.length ||
            choices.size !== a.options.length ||
            choices.size < 2 ||
            !a.answers?.every((s) => choices.has(s))
          )
            throw Error(`Invalid choice ${a.id}`);
          if (["matching", "ordering"].includes(a.kind) && new Set(a.answers).size !== choices.size)
            throw Error(`Incomplete sequence ${a.id}`);
        }
      }
    }
  }
  return p;
}
export function grade(a: Item, response: string[]) {
  if (self.has(a.kind)) return null;
  if (!a.answers) throw Error("Missing key");
  if (["multiple", "ordering", "matching"].includes(a.kind))
    return compareList(response, a.answers, a.kind !== "multiple");
  return a.answers.some((key) => compareList(response, [key], true));
}
