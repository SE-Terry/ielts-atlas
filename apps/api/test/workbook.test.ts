import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { course } from "../../../packages/contracts";
import { parsePackage, grade } from "../src/course-package";
const fixture = JSON.parse(readFileSync("courses/foundation.json", "utf8"));
it("keeps private keys out of the public projection", () => {
  const pkg = parsePackage(fixture);
  expect(JSON.stringify(course.parse(pkg))).not.toMatch(/"(answers|explanation)":/);
  const bad = structuredClone(fixture);
  bad.units.push(bad.units[0]);
  expect(() => parsePackage(bad)).toThrow();
});
it("scores sets and sequences differently and leaves reflection ungraded", () => {
  const a = parsePackage(fixture).units[0].lessons[0].activities[0];
  expect(grade({ ...a, kind: "multiple", answers: ["b", "a"] }, ["a", "b"])).toBe(true);
  expect(grade({ ...a, kind: "matching", answers: ["b", "a"] }, ["a", "b"])).toBe(false);
  expect(grade({ ...a, kind: "reflection", answers: undefined }, ["some practice"])).toBeNull();
});
