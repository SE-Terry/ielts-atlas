import { z } from "zod";
import type { Candidate, Entry } from "./enrichment";
import type { Message } from "./types";

/**
 * Phase 11C Academic Vocabulary Enrichment layer.
 *
 * Strictly additive and non-destructive:
 * - Original BlackTim vocabulary records, Open English WordNet senses, and FSRS `cards`
 *   are NEVER mutated.
 * - Verified lexical facts (BlackTim + WordNet), unresolved sense candidates,
 *   AI-authored examples, educational usage suggestions, and pronunciation evidence
 *   are kept in explicitly separate fields.
 * - Pronunciations are NEVER invented: IPA fields stay null unless backed by a verified
 *   dictionary evidence source.
 * - Incremental, idempotent, resumable, and deduplicated by `(entryId, promptVersion)`.
 */
export const ACADEMIC_ENRICHMENT_PROMPT_VERSION = "academic-enrich-11c-v1";

export const academicAiDraftSchema = z.strictObject({
  chosenSense: z.string().max(200).nullable(),
  confidence: z.number().min(0).max(1),
  partOfSpeech: z.string().min(1).max(40),
  academicMeaning: z.string().min(1).max(320),
  contextDefinition: z.string().min(1).max(320),
  academicRegister: z.enum([
    "formal_academic",
    "neutral_academic",
    "cautious_hedging",
    "spoken_idiomatic_caution",
  ]),
  collocations: z.array(z.string().min(1).max(80)).min(1).max(8),
  wordFamily: z.array(z.string().min(1).max(60)).max(8),
  grammaticalPatterns: z.array(z.string().min(1).max(120)).min(1).max(6),
  naturalExamples: z.array(z.string().min(1).max(240)).min(1).max(4),
  frequentlyConfusedWords: z
    .array(
      z.strictObject({
        word: z.string().min(1).max(60),
        distinction: z.string().min(1).max(200),
      }),
    )
    .max(4),
  typicalLearnerErrors: z.array(z.string().min(1).max(220)).max(4),
  skillUsefulness: z.strictObject({
    writing: z.string().min(1).max(200),
    speaking: z.string().min(1).max(200),
    reading: z.string().min(1).max(200),
    listening: z.string().min(1).max(200),
  }),
});
export type AcademicAiDraft = z.infer<typeof academicAiDraftSchema>;

export type PronunciationEvidence =
  | { status: "verified_dictionary_ipa"; ipaUk: string; ipaUs: string | null; evidenceSource: string }
  | { status: "unavailable_not_invented"; ipaUk: null; ipaUs: null; evidenceSource: null };

export type AcademicEnrichmentValidated = {
  status: "ai_suggested" | "needs_review";
  chosenSense: string | null;
  issues: string[];
  verifiedLexicalFacts: {
    source: "blacktim_and_open_english_wordnet";
    entryId: string;
    word: string;
    baseWord: string | null;
    cefrLevel: string | null;
    partOfSpeech: string | null;
    guideword: string | null;
    topics: string[];
    blacktimStatus: string;
    chosenWordnetSense: Candidate | null;
  };
  unresolvedSenseCandidates: Candidate[];
  pronunciationEvidence: PronunciationEvidence;
  aiAuthoredExamples: string[];
  educationalUsageSuggestions: {
    academicMeaning: string;
    contextDefinition: string;
    academicRegister: AcademicAiDraft["academicRegister"];
    collocations: string[];
    wordFamily: string[];
    grammaticalPatterns: string[];
    frequentlyConfusedWords: AcademicAiDraft["frequentlyConfusedWords"];
    typicalLearnerErrors: string[];
    skillUsefulness: AcademicAiDraft["skillUsefulness"];
  };
  provenanceNotice: string;
};

const SYSTEM = `You are writing structured Academic IELTS study notes for a single English vocabulary entry.
Rules:
- Select chosenSense ONLY from the provided CANDIDATE SENSES ids, or null if none clearly fits.
- Never fabricate IPA pronunciations or claim publisher authorship.
- Every example in naturalExamples MUST naturally use the target word (or a valid inflected form).
- Focus on Academic IELTS usefulness across Writing, Speaking, Reading, and Listening, including collocations, grammatical patterns, register, frequently confused words, and typical learner errors.
- If multiple candidate senses could plausibly fit, use confidence < 0.7 so human review is triggered.
Reply with JSON only.`;

export function academicEnrichmentMessages(
  entry: Entry,
  candidates: Candidate[],
  academicContexts: string[] = [],
): { system: string; messages: Message[] } {
  const ctxBlock = academicContexts.length
    ? `\nACADEMIC CORPUS SIGNALS (sanitized domain labels only): ${academicContexts.join(", ")}`
    : "";
  const text = `ENTRY (BlackTim baseline, immutable data):
- word: "${entry.word}"${entry.base_word && entry.base_word !== entry.word ? ` (base: "${entry.base_word}")` : ""}
- cefr: ${entry.level ?? "unspecified"}
- partOfSpeech: ${entry.part_of_speech ?? "unspecified"}
- guideword: ${entry.guideword ?? "none"}
- topics: ${entry.topics.join(", ") || "none"}
- status: ${entry.status}${ctxBlock}

CANDIDATE SENSES (Open English WordNet, verified lexical evidence):
${
  candidates
    .map(
      (s) =>
        `- ${s.sense}: ${s.definitions.join("; ")}${s.members.length ? ` [members: ${s.members.join(", ")}]` : ""}`,
    )
    .join("\n") || "(none)"
}

Return strict JSON with: chosenSense, confidence, partOfSpeech, academicMeaning, contextDefinition, academicRegister, collocations, wordFamily, grammaticalPatterns, naturalExamples, frequentlyConfusedWords, typicalLearnerErrors, skillUsefulness.`;
  return { system: SYSTEM, messages: [{ role: "user", parts: [{ kind: "text", text }] }] };
}

/**
 * Deterministically validates an AI draft against BlackTim + Open English WordNet facts,
 * separating verified lexical facts from unresolved candidates and AI-authored examples.
 */
export function validateAcademicEnrichment(
  entry: Entry,
  candidates: Candidate[],
  draft: AcademicAiDraft,
  pronunciation: PronunciationEvidence = {
    status: "unavailable_not_invented",
    ipaUk: null,
    ipaUs: null,
    evidenceSource: null,
  },
): AcademicEnrichmentValidated {
  const issues: string[] = [];
  let chosenSense = draft.chosenSense;
  const chosenCandidate = chosenSense ? (candidates.find((c) => c.sense === chosenSense) ?? null) : null;
  if (chosenSense && !chosenCandidate) {
    issues.push("rejected chosenSense not present in verified WordNet candidates");
    chosenSense = null;
  }

  const root = (entry.base_word ?? entry.word).toLowerCase().split(/\s+/)[0];
  const stem = root.slice(0, Math.max(3, Math.min(5, root.length - 1)));
  const validExamples = draft.naturalExamples.filter((ex) => ex.toLowerCase().includes(stem));
  if (validExamples.length < draft.naturalExamples.length) {
    issues.push("dropped AI-authored example sentences that did not contain target word stem");
  }
  if (validExamples.length === 0) {
    issues.push("no valid AI-authored example sentences remained after stem verification");
  }

  const dedup = (arr: string[]) => [...new Set(arr.map((x) => x.trim()).filter(Boolean))];
  const unresolved = candidates.filter((c) => c.sense !== chosenSense);

  const needsReview =
    draft.confidence < 0.7 ||
    issues.length > 0 ||
    (candidates.length > 1 && chosenSense === null) ||
    validExamples.length === 0;

  return {
    status: needsReview ? "needs_review" : "ai_suggested",
    chosenSense,
    issues,
    verifiedLexicalFacts: {
      source: "blacktim_and_open_english_wordnet",
      entryId: entry.id,
      word: entry.word,
      baseWord: entry.base_word,
      cefrLevel: entry.level,
      partOfSpeech: entry.part_of_speech,
      guideword: entry.guideword,
      topics: entry.topics,
      blacktimStatus: entry.status,
      chosenWordnetSense: chosenCandidate,
    },
    unresolvedSenseCandidates: unresolved,
    pronunciationEvidence: pronunciation,
    aiAuthoredExamples: dedup(validExamples),
    educationalUsageSuggestions: {
      academicMeaning: draft.academicMeaning.trim(),
      contextDefinition: draft.contextDefinition.trim(),
      academicRegister: draft.academicRegister,
      collocations: dedup(draft.collocations),
      wordFamily: dedup(draft.wordFamily),
      grammaticalPatterns: dedup(draft.grammaticalPatterns),
      frequentlyConfusedWords: draft.frequentlyConfusedWords,
      typicalLearnerErrors: dedup(draft.typicalLearnerErrors),
      skillUsefulness: draft.skillUsefulness,
    },
    provenanceNotice:
      "Verified lexical facts come from BlackTim and Open English WordNet; usage suggestions and example sentences are AI-authored unverified educational supplements, not publisher-authored material.",
  };
}
