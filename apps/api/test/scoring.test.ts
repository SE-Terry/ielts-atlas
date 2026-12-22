import { expect, it } from "vitest";
import { score, compareList } from "../src/scoring";
import type { Answer } from "../../../packages/contracts";
function grade(answer: string, input: Answer) {
  return score([{ id: "x", group_id: "g", answer, explanation: null }], { x: input }).raw;
}
it("matches codes, headings and explicit alternatives only", () => {
  expect(grade("B ■ material", { kind: "choice", value: " b " })).toBe(1);
  expect(grade("iii    Heading", { kind: "matching", value: "III" })).toBe(1);
  expect(grade("TRUE", { kind: "boolean", value: "yes" })).toBe(0);
  expect(grade("10 or Ten", { kind: "number", value: 10 })).toBe(1);
  expect(grade("07/01/2017/ January 7th, 2017/January 7th", { kind: "text", value: "07" })).toBe(0);
  expect(grade("summer school(s)", { kind: "text", value: "Summer Schools" })).toBe(1);
  expect(grade("summer school(s)", { kind: "text", value: "Summer Scools" })).toBe(0);
  expect(grade("NG", { kind: "boolean", value: "Not Given" })).toBe(1);
  expect(grade("T", { kind: "boolean", value: "TRUE" })).toBe(1);
  expect(grade("FALSE", { kind: "boolean", value: "f" })).toBe(1);
  expect(grade("T", { kind: "boolean", value: "FALSE" })).toBe(0);
  expect(grade("A", { kind: "unordered", value: ["A", "B"] })).toBe(0);
});
it("asks for the whole amount in the corrected Cambridge 19 answer", () => {
  const q3 = (value: string) => score([{ id: "x", group_id: "g", answer: "3.30 / three thirty / 1/2 / half 3 / three", explanation: null }], { x: { kind: "text", value } }).raw;
  for (const right of ["3.30", "three thirty", "1/2 3", "½ 3", "half three", "half 3"]) expect(q3(right), right).toBe(1);
  for (const wrong of ["1", "2", "3", "three", "half"]) expect(q3(wrong), wrong).toBe(0);
});
it("distinguishes ordered, unordered and paired positions", () => {
  expect(compareList(["B", "A"], ["A", "B"], true)).toBe(false);
  expect(
    grade("lava, ash, cinders (all required; any order)", {
      kind: "unordered",
      value: ["ash", "cinders", "lava"],
    }),
  ).toBe(1);
  const keys = ["x", "y"].map((id) => ({
    id,
    group_id: "g",
    answer: "in either order\n books\n toys",
    explanation: null,
  }));
  const a = { kind: "text", value: "toys" } as const;
  expect(score(keys, { x: a, y: a }).raw).toBe(1);
  expect(score(keys, { x: a, y: { kind: "text", value: "books" } }).raw).toBe(2);
});
