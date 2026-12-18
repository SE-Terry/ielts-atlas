import { z } from "zod";
import { type Connection, rows, sql } from "../database";
import type { Message } from "./types";

/**
 * Vocabulary enrichment: disambiguate a BlackTim entry against its WordNet candidate senses
 * and write learner notes, as a separate, versioned, unverified layer. The model may pick only
 * a sense it was shown; examples must use the word; low confidence goes to human review.
 */
export const ENRICHMENT_PROMPT_VERSION = "enrich-1";

export const enrichment = z.object({
  chosenSense: z.string().max(200).nullable(),
  confidence: z.number().min(0).max(1),
  partOfSpeech: z.string().max(40),
  definition: z.string().max(300),
  explanation: z.string().max(500),
  examples: z.array(z.string().max(200)).max(3),
  collocations: z.array(z.string().max(60)).max(6),
  synonyms: z.array(z.string().max(40)).max(6),
  antonyms: z.array(z.string().max(40)).max(4),
  commonMistakes: z.array(z.string().max(200)).max(3),
  vietnamese: z.string().max(200),
  topics: z.array(z.string().max(40)).max(4),
});
export type Enrichment = z.infer<typeof enrichment>;

export type Entry = { id: string; word: string; base_word: string | null; level: string | null; guideword: string | null; part_of_speech: string | null; topics: string[]; status: string };
export type Candidate = { sense: string; definitions: string[]; examples: string[]; members: string[] };

const SYSTEM = `You write study notes for an English vocabulary list used by IELTS learners (CEFR levels).
- Pick which WordNet SENSE matches the entry, using its level, guideword, part of speech and topics. Choose only an id from CANDIDATE SENSES, or null if none fits.
- confidence: 0-1, how sure you are of that choice. Use below 0.7 when several senses could fit.
- Write a short learner-friendly definition and explanation for the chosen meaning; examples must use the word naturally; collocations must be common; commonMistakes are typical learner errors; vietnamese is a brief gloss.
- Do not invent rare meanings. If unsure, say so through a low confidence.
Reply with JSON only.`;

export async function entryWithCandidates(id: string, c?: Connection): Promise<{ entry: Entry; candidates: Candidate[] } | null> {
  const [entry] = await rows<Entry>(sql`select v.id, v.word, v.base_word, v.level, v.guideword, v.part_of_speech, v.topics, v.status from vocabulary v join publication p on p.v = v.v where v.id = ${id}`, c);
  if (!entry) return null;
  const candidates = await rows<{ sense: string; definitions: string[] | null; examples: string[] | null; members: string[] | null }>(
    sql`select s.id sense, s.definitions, s.examples, s.members from candidates k join senses s on s.v = k.v and s.id = k.sense
        join publication p on p.v = k.v where k.entry = ${id} limit 12`,
    c,
  );
  return { entry, candidates: candidates.map((x) => ({ sense: x.sense, definitions: x.definitions ?? [], examples: (x.examples ?? []).slice(0, 2), members: (x.members ?? []).slice(0, 8) })) };
}

export function enrichmentMessages(entry: Entry, candidates: Candidate[]): { system: string; messages: Message[] } {
  const text = `ENTRY (data): "${entry.word}"${entry.base_word && entry.base_word !== entry.word ? ` (base: ${entry.base_word})` : ""}; level ${entry.level ?? "?"}; part of speech ${entry.part_of_speech ?? "?"}; guideword ${entry.guideword ?? "none"}; topics ${entry.topics.join(", ") || "none"}.
CANDIDATE SENSES (WordNet, data):
${candidates.map((s) => `- ${s.sense}: ${s.definitions.join("; ")}${s.members.length ? ` [words: ${s.members.join(", ")}]` : ""}${s.examples.length ? ` e.g. ${s.examples.join(" / ")}` : ""}`).join("\n") || "(none: no WordNet sense was matched)"}

Return JSON: chosenSense, confidence, partOfSpeech, definition, explanation, examples, collocations, synonyms, antonyms, commonMistakes, vietnamese, topics.`;
  return { system: SYSTEM, messages: [{ role: "user", parts: [{ kind: "text", text }] }] };
}

/** Enforce what the model may claim; decide whether a person needs to look at it. */
export function validateEnrichment(entry: Entry, candidates: Candidate[], e: Enrichment) {
  const issues: string[] = [];
  let chosen = e.chosenSense;
  if (chosen && !candidates.some((c) => c.sense === chosen)) {
    issues.push("picked a sense it was not shown");
    chosen = null;
  }
  const stem = (entry.base_word ?? entry.word).toLowerCase().split(/\s+/)[0].slice(0, Math.max(3, Math.min(5, (entry.base_word ?? entry.word).length - 1)));
  const examples = e.examples.filter((x) => x.toLowerCase().includes(stem));
  if (examples.length < e.examples.length) issues.push("dropped examples that do not use the word");
  const status = e.confidence < 0.7 || issues.length > 0 || (candidates.length > 1 && !chosen) ? "needs_review" : "ai_suggested";
  return { status: status as "needs_review" | "ai_suggested", chosenSense: chosen, payload: { ...e, chosenSense: chosen, examples, issues } };
}
