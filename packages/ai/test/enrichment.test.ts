import { describe, expect, it } from "vitest";
import { type Candidate, type Enrichment, type Entry, enrichmentMessages, validateEnrichment } from "../enrichment";

const entry: Entry = { id: "e1", word: "pipe", base_word: "pipe", level: "B1", guideword: null, part_of_speech: "noun", topics: [], status: "multiple_candidates" };
const candidates: Candidate[] = [
  { sense: "pipe-n-1", definitions: ["a long tube for carrying water or gas"], examples: [], members: ["pipe", "pipage"] },
  { sense: "pipe-n-2", definitions: ["a tube with a bowl for smoking tobacco"], examples: [], members: ["pipe", "tobacco pipe"] },
];
const base: Enrichment = {
  chosenSense: "pipe-n-1",
  confidence: 0.9,
  partOfSpeech: "noun",
  definition: "a tube that carries water or gas",
  explanation: "Common in housing and infrastructure topics.",
  examples: ["A water pipe burst in the kitchen.", "The house was flooded."],
  collocations: ["water pipe"],
  synonyms: ["tube"],
  antonyms: [],
  commonMistakes: [],
  vietnamese: "ống",
  topics: ["housing"],
};

describe("vocabulary enrichment validation", () => {
  it("keeps a confident choice among the candidates and drops examples that do not use the word", () => {
    const v = validateEnrichment(entry, candidates, base);
    expect(v.chosenSense).toBe("pipe-n-1");
    expect(v.payload.examples).toEqual(["A water pipe burst in the kitchen."]);
    // Dropping an example is an issue, so a person should look at it.
    expect(v.status).toBe("needs_review");
  });
  it("rejects a sense the model was not shown", () => {
    const v = validateEnrichment(entry, candidates, { ...base, chosenSense: "invented-sense", examples: ["The pipe leaked."] });
    expect(v.chosenSense).toBeNull();
    expect(v.status).toBe("needs_review");
  });
  it("sends low confidence to review and accepts a clean, confident result as AI-suggested", () => {
    expect(validateEnrichment(entry, candidates, { ...base, confidence: 0.5, examples: ["The pipe leaked."] }).status).toBe("needs_review");
    expect(validateEnrichment(entry, candidates, { ...base, examples: ["The pipe leaked."] }).status).toBe("ai_suggested");
  });
  it("shows the model only the candidate senses, as data", () => {
    const text = (enrichmentMessages(entry, candidates).messages[0].parts[0] as { text: string }).text;
    expect(text).toContain("pipe-n-1");
    expect(text).toContain("pipe-n-2");
  });
});
