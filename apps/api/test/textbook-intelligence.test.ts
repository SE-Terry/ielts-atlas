import { describe, expect, it } from "vitest";
import { scoreExerciseResponse } from "../src/textbook-intelligence";

describe("scoreExerciseResponse", () => {
  it("scores objective items on the server and preserves accepted alternatives", () => {
    const res = scoreExerciseResponse(
      "objective",
      {
        source: "invented key",
        items: {
          "1": { accepted: ["harbour pilot", "pilot"], explanation: "Para A" },
          "2": { accepted: ["4", "four"], explanation: "Para C" },
          "3": { accepted: ["$1.2 million", "1.2 million dollars"], explanation: "Para B" },
        },
      },
      {
        "1": "  Pilot. ",
        "2": "FOUR",
        "3": "wrong guess",
      },
    );

    expect(res.scoreRaw).toBe(2);
    expect(res.scoreMax).toBe(3);
    expect(res.correct).toBe(false);
    const items = (res.feedback as { items: Record<string, { correct: boolean; accepted: string[] }> }).items;
    expect(items["1"].correct).toBe(true);
    expect(items["2"].correct).toBe(true);
    expect(items["3"].correct).toBe(false);
    expect(items["3"].accepted).toContain("$1.2 million");
  });

  it("accepts the quotation marks and apostrophes that phones type", () => {
    const spec = { items: { "1": { accepted: ["didn't alter"], explanation: "" }, "2": { accepted: ["'treasure'"], explanation: "" } } };
    expect(scoreExerciseResponse("objective", spec, { "1": "didn\u2019t alter", "2": "\u201ctreasure\u201d" }).scoreRaw).toBe(2);
  });

  it("marks guided subjective and pronunciation self-review as unscored", () => {
    const res = scoreExerciseResponse(
      "pronunciation_self_review",
      {
        source: "invented key",
        guidance: "Compare syllable stress on playback. STT is never an official score.",
      },
      { response: "Stressed ac-com-mo-DA-tion clearly on second take." },
    );

    expect(res.scoreRaw).toBeNull();
    expect(res.scoreMax).toBeNull();
    expect(res.correct).toBeNull();
    expect((res.feedback as { mode: string }).mode).toBe("pronunciation_self_review");
  });
});
