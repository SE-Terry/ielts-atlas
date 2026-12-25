import { describe, expect, it } from "vitest";
import { geminiBack } from "@/lib/gemini";

describe("the notice while Gemini rests", () => {
  it("gives the moment in the learner's own time, and the reason", () => {
    const until = "2026-12-26T00:00:00.000Z";
    const day = geminiBack({ until, reason: "day" });
    const own = new Date(until).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    expect(day).toMatch(/^Google Gemini is not available until /);
    expect(day).toContain(own);
    expect(day).toContain("today's limit");
    expect(geminiBack({ until: "2027-01-01T00:00:00.000Z", reason: "month" })).toContain("this month's limit");
  });
});
