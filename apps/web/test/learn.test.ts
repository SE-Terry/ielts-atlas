import { course, type LearnAttempt, learnState, workbook } from "@atlas/contracts";
import { describe, expect, it } from "vitest";
import { scopes } from "@/components/learn/notes";
import { attemptStats, courseFor, coursePath, draftKey, outline } from "@/lib/learn";
import foundation from "../../../courses/foundation.json";

const first = course.parse(foundation);
const current = outline(first)[0].activity.id;
const session = workbook.parse({
  id: "f1557e12-05ec-4fab-ad42-6ca92170efa8",
  course: first.id,
  version: first.version,
  current,
  active: true,
  drafts: {},
  completed: [],
  due: [],
  updated: "2026-12-19",
  started: "2026-12-19",
  attempts: [],
  finished: false,
  links: [],
});
function attempt(correct: boolean | null): LearnAttempt {
  return {
    activity: current,
    response: ["sample"],
    answers: [],
    correct,
    explanation: "Feedback",
    created: "2026-12-19",
  };
}

describe("course navigation", () => {
  it("keeps an enrollment pinned to its version", () => {
    const replacement = { ...first, version: first.version + 1 };
    const state = learnState.parse({ courses: [replacement, first], sessions: [session], notes: [] });
    expect(courseFor(state, session)).toEqual(first);
    expect(coursePath(first)).toBe(`/courses/${first.id}?version=${first.version}`);
  });
  it("preserves lesson order without including grading keys in activities", () => {
    const steps = outline(first);
    expect(steps.map((s) => s.activity.id)).toEqual(
      foundation.units.flatMap((u) => u.lessons.flatMap((l) => l.activities.map((a) => a.id))),
    );
    for (const { activity } of steps) {
      expect(activity).not.toHaveProperty("answers");
      expect(activity).not.toHaveProperty("explanation");
    }
  });
  it("offers a vocabulary note only for a word with distinct versioned scopes", () => {
    const steps = outline(first);
    const withWord = steps.find((s) => s.activity.word);
    if (!withWord) throw new Error("Missing vocabulary example");
    const choices = scopes(first, withWord);
    expect(new Set(choices.map((c) => c.scope)).size).toBe(4);
    expect(choices.every((c) => c.scope.startsWith(`${first.id}:${first.version}:`))).toBe(true);
    expect(scopes(first, steps[0])).toHaveLength(3);
  });
  it("leaves submitted drafts behind on retry", () => {
    expect(draftKey(session, current)).not.toBe(
      draftKey({ ...session, attempts: [attempt(false)] }, current),
    );
  });
  it("counts all graded attempts separately from self-review", () => {
    expect(attemptStats([attempt(null), attempt(false), attempt(true)])).toEqual({
      graded: 2,
      correct: 1,
      self: 1,
    });
  });
});
