import { describe, expect, it } from "vitest";
import { criterionId } from "../assessment/criterion";
import { CRITERION_NAMES } from "../assessment/rubric";
import { consolidation, crossReview, writingReview } from "../assessment/writing";
import { jsonSchemaOf } from "../structured";
import { consolidateSpeaking, evidenceHolds, SPEAKING_CALIBRATION_NOTICE, type SpeakingContext, type SpeakingReview, speakingMessages, speakingReview, timeOf, validateSpeaking } from "../assessment/speaking";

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

describe("the names a model gives the criteria", () => {
  // Qwen is asked for the ids and in some replies writes the names (2026-12-26). Its whole review was refused.
  const names = ["Fluency and Coherence", "Lexical Resource", "Grammatical Range & Accuracy", "pronunciation"];
  it("takes a review that uses the official names", () => {
    const r = review([6, 6, 5.5, null]);
    const v = validateSpeaking(ctx, speakingReview.parse({ ...r, criteria: r.criteria.map((c, i) => ({ ...c, criterion: names[i] })) }), false);
    expect(v.criteria.map((c) => [c.criterion, c.band])).toEqual([["fluency_coherence", 6], ["lexical_resource", 6], ["grammatical_range_accuracy", 5.5], ["pronunciation", null]]);
  });
  it("still refuses a review without one of the four", () => {
    const r = review([6, 6, 6, null]);
    r.criteria[0].criterion = "Task Response";
    expect(() => validateSpeaking(ctx, speakingReview.parse(r), false)).toThrow(/criteria must be/);
  });
  it("reads every reply that way, and asks the models for the same as before", () => {
    for (const [id, name] of Object.entries(CRITERION_NAMES)) for (const said of [id, name, name.toUpperCase(), name.replace(" and ", " & ")]) expect(criterionId(said)).toBe(id);
    expect(criterionId("Vocabulary")).toBe("Vocabulary");
    for (const schema of [speakingReview, writingReview, crossReview, consolidation]) expect(JSON.stringify(jsonSchemaOf(schema))).toContain('"criterion":{"type":"string"}');
  });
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
    // Three text criteria each lose the invented quote; pronunciation observations are removed outright.
    expect(v.unverifiedQuotes).toBe(3);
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

describe("Phase 5.2 Speaking evidence policy", () => {
  it("rejects every pronunciation claim from a reviewer without audio, not only the band", () => {
    const r = review([6, 6, 6, 7]);
    r.criteria[3].strengths = ["clear vowels"];
    r.criteria[3].evidence = ["quiet and green"];
    const v = validateSpeaking(ctx, r, false);
    const pron = v.criteria.find((c) => c.criterion === "pronunciation");
    expect(pron).toMatchObject({ band: null, strengths: [], evidence: [], weaknesses: [] });
    expect(v.pronunciationClaimRejected).toBe(true);
  });
  it("labels pronunciation from one audio-aware reviewer as unconfirmed", () => {
    const gemini = validateSpeaking(ctx, review([6, 6, 6, 6]), true);
    const local = validateSpeaking(ctx, review([6, 6, 6, null]), false);
    const r = consolidateSpeaking(ctx, { gemini, local }, 1);
    expect(r.pronunciationEvidence).toBe("one_audio_reviewer");
    expect(r.criteria.find((c) => c.criterion === "pronunciation")?.basis).toMatch(/one audio-aware reviewer.*no independent confirmation/);
    expect(r.consensus).toBe("dual");
  });
  it("local-only: no pronunciation, no overall band, not called a consensus", () => {
    const local = validateSpeaking(ctx, review([6, 6, 6, null]), false);
    const r = consolidateSpeaking(ctx, { local }, 1, null, "local");
    expect(r.consensus).toBe("single_by_choice");
    expect(r.pronunciationEvidence).toBe("none");
    expect(r.practiceBand).toBeNull();
    expect(r.limitations.join(" ")).toContain("Local-only feedback");
    expect(r.limitations.join(" ")).toContain("not a two-reviewer consensus");
  });
  it("a dual job with one failed reviewer is a partial result, not a choice", () => {
    const gemini = validateSpeaking(ctx, review([6, 6, 6, 6]), true);
    expect(consolidateSpeaking(ctx, { gemini }, 1, null, "dual").consensus).toBe("single_partial");
  });
  it("always carries the exact calibration disclosure", () => {
    const local = validateSpeaking(ctx, review([6, 6, 6, null]), false);
    const r = consolidateSpeaking(ctx, { local }, 1);
    expect(r.calibrationNotice).toBe(SPEAKING_CALIBRATION_NOTICE);
    expect(r.limitations[0]).toBe(SPEAKING_CALIBRATION_NOTICE);
  });
  it("links suggestions to the time they were said", () => {
    const segments = [
      { start: 0, end: 4.2, text: "Yes, I like my hometown" },
      { start: 4.2, end: 9, text: "because it is quiet and green." },
    ];
    expect(timeOf("it is quiet and green", segments)).toBe(4.2);
    expect(timeOf("my hometown because", segments)).toBe(0);
    expect(timeOf("never said this", segments)).toBeNull();
    const gemini = validateSpeaking(ctx, { ...review([6, 6, 6, 6]), improvements: [{ said: "quiet and green", better: "peaceful and leafy", why: "range" }] }, true);
    const r = consolidateSpeaking(ctx, { gemini }, 1, { segments, engine: "stt:x", engineVersion: null, processingMs: 10 }, "cloud");
    expect(r.improvements[0]).toMatchObject({ source: "gemini", at: 4.2 });
    expect(r.segments).toHaveLength(2);
  });
  it("shows the local model timestamps and forbids claiming to have listened", () => {
    const text = JSON.stringify(speakingMessages({ ...ctx, segments: [{ start: 65, end: 70, text: "Yes I like it" }] }, "local").messages);
    expect(text).toContain("[1:05] Yes I like it");
    expect(text).toContain("Never say or imply that you listened");
  });
  it("tells Gemini only that a recording is attached when it has one", () => {
    const m = speakingMessages(ctx, "gemini", { mime: "audio/webm", data: Buffer.from("x") });
    expect(m.messages[0].parts.some((p) => p.kind === "audio")).toBe(true);
    expect(JSON.stringify(speakingMessages(ctx, "gemini").messages)).toContain("You cannot hear the recording");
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

describe("consolidated Speaking suggestions (Phase 5.2)", () => {
  it("shows an identical suggestion from both reviewers once, credited to both, and repeats no limitation", () => {
    const tip = { said: "it is quiet and green", better: "it's peaceful and leafy", why: "More natural." };
    const g = review([6, 6, 6, 6]);
    const l = review([6, 6, 6, null]);
    g.improvements = [tip];
    l.improvements = [{ ...tip, said: "It is quiet and green" }, { said: "Yes I like", better: "I really like", why: "Fuller." }];
    g.limitations = ["Short sample."];
    l.limitations = ["Short sample."];
    const r = consolidateSpeaking(ctx, { gemini: validateSpeaking(ctx, g, true), local: validateSpeaking(ctx, l, false) }, 1);
    expect(r.improvements.map((i) => i.source)).toEqual(["both", "local"]);
    expect(r.limitations.filter((x) => x === "Short sample.")).toHaveLength(1);
  });
});

describe("transcript evidence (Phase 5.2 real-run finding)", () => {
  const t = "Yes I like my hometown because it is quiet and green.";
  it("accepts quoted transcript words regardless of case, punctuation and shown times", () => {
    expect(evidenceHolds(t, '"Yes, I like my hometown"')).toBe(true);
    expect(evidenceHolds(t, 'Uses simple reasons: "because it is quiet and green."')).toBe(true);
    expect(evidenceHolds(t, '[0:02] "quiet and green"')).toBe(true);
  });
  it("rejects a quote that is not in the transcript", () => {
    expect(evidenceHolds(t, 'Says "my village is very crowded"')).toBe(false);
  });
  it("keeps observations and drops bare invented text", () => {
    expect(evidenceHolds(t, "8 pauses of 0.4 s or more")).toBe(true);
    expect(evidenceHolds(t, "invented words")).toBe(false);
  });
});
