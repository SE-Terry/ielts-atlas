import { describe, expect, it } from "vitest";
import { consolidateSpeaking, type SpeakingContext, type SpeakingReview, speakingMessages, validateSpeaking } from "../assessment/speaking";

const ctx: SpeakingContext = {
  rubricVersion: "r",
  rubric: { id: "test-rubric", version: "test", sourceDocument: "d", sourceSha256: "s", task: "t", module: null, text: "Band 9: test descriptor" },
  promptVersion: "p",
  scope: "single_answer",
  part: 1,
  question: "Do you like your hometown?",
  recordingId: "00000000-0000-0000-0000-000000000000",
  durationSeconds: 30,
  transcript: "Yes I like my hometown because it is quiet and green.",
  measurements: { pauses: 3 },
  references: { cloud: [], local: [] },
};
const review = (b: [number | null, number | null, number | null, number | null], evidence: string[] = []): SpeakingReview => ({
  criteria: ["fluency_coherence", "lexical_resource", "grammatical_range_accuracy", "pronunciation"].map((criterion, i) => ({ criterion, band: b[i], rationale: "r", evidence, strengths: [], weaknesses: [] })),
  improvements: [],
  priorities: ["p"],
  summary: "s",
  limitations: [],
});

describe("speaking validation", () => {
  it("never lets a reviewer without audio rate pronunciation", () => {
    const v = validateSpeaking(ctx, review([6, 6, 6, 7]), false);
    expect(v.criteria.find((c) => c.criterion === "pronunciation")?.band).toBeNull();
    expect(v.practiceBand).toBeNull();
  });
  it("gives a practice band only when all four criteria were assessed", () => {
    expect(validateSpeaking(ctx, review([6, 6.5, 6, 6.5]), true).practiceBand).toBe(6.5);
    expect(validateSpeaking(ctx, review([6, 6.5, 6, null]), true).practiceBand).toBeNull();
  });
  it("drops transcript quotes that are not in the transcript", () => {
    const v = validateSpeaking(ctx, review([6, 6, 6, null], ["quiet and green", "invented words"]), false);
    expect(v.criteria[0].evidence).toEqual(["quiet and green"]);
    expect(v.unverifiedQuotes).toBe(4);
  });
  it("tells the local model it cannot hear and must not rate pronunciation", () => {
    const text = JSON.stringify(speakingMessages(ctx, "local").messages);
    expect(text).toContain("You cannot hear the recording");
    expect(text).toContain("Pronunciation MUST be band null");
  });
});

describe("speaking consolidation", () => {
  it("prefers the reviewer who heard the audio for pronunciation and never averages", () => {
    const gemini = validateSpeaking(ctx, review([7, 6, 6, 6.5]), true);
    const local = validateSpeaking(ctx, review([6, 6, 6, null]), false);
    const r = consolidateSpeaking(ctx, { gemini, local }, 1);
    const pron = r.criteria.find((c) => c.criterion === "pronunciation");
    expect(pron).toMatchObject({ band: 6.5, agreement: "single" });
    const fc = r.criteria.find((c) => c.criterion === "fluency_coherence");
    expect(fc?.band).toBe(7); // disagreement of 1.0: the audio reviewer is preferred for fluency
    expect(fc?.agreement).toBe("differs");
    expect(r.practiceBand).not.toBeNull();
    expect(r.limitations.join(" ")).toContain("not your Speaking band");
  });
  it("gives no practice band when a criterion could not be assessed by anyone", () => {
    const local = validateSpeaking(ctx, review([6, 6, 6, null]), false);
    const r = consolidateSpeaking(ctx, { local }, 1);
    expect(r.practiceBand).toBeNull();
    expect(r.criteria.find((c) => c.criterion === "pronunciation")?.agreement).toBe("not_assessed");
    expect(r.dual).toBe(false);
  });
});

describe("audio detection", () => {
  it("identifies audio by its signature, not its claimed type", async () => {
    const { detectAudio } = await import("../speech");
    const pad = (b: number[]) => Buffer.concat([Buffer.from(b), Buffer.alloc(16)]);
    expect(detectAudio(pad([0x1a, 0x45, 0xdf, 0xa3]))?.mime).toBe("audio/webm");
    expect(detectAudio(Buffer.concat([Buffer.from("OggS"), Buffer.alloc(16)]))?.mime).toBe("audio/ogg");
    expect(detectAudio(Buffer.concat([Buffer.alloc(4), Buffer.from("ftypM4A "), Buffer.alloc(8)]))?.mime).toBe("audio/mp4");
    expect(detectAudio(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WAVE"), Buffer.alloc(8)]))?.mime).toBe("audio/wav");
    expect(detectAudio(Buffer.from("<html><script>alert(1)</script></html>"))).toBeNull();
    expect(detectAudio(Buffer.from("%PDF-1.7 something long enough"))).toBeNull();
  });
});
