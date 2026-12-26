import type { EvidenceMethod } from "@atlas/contracts";
import type { ClaimV1, DisclosureV1 } from "@atlas/contracts/ai";

/**
 * What Atlas may say about evidence, in one place. The words come from recorded facts (DisclosureV1 of
 * Phase 10B, the verification method of Phase 10C), never from what a model wrote about itself.
 */
export const REVIEWER: Record<string, string> = { gemini: "Google Gemini", local: "The AI on this server" };
const nameOf = (provider: string) => REVIEWER[provider] ?? provider;

type Reviewer = DisclosureV1["reviewers"][number];
const NOT_GIVEN: Partial<Record<string, string>> = {
  unavailable: "Read text only. No picture or data was available to it.",
  withheld: "Read text only. The picture was held back, because its source may not be sent there.",
};
/**
 * What one reviewer was given. Data about a chart is never called looking at the chart. The shared contract
 * may gain values (the visual schema is being extended): one this page does not know is said to be unclear,
 * and is never taken as proof that something was seen or checked.
 */
export function received(r: Reviewer, skill: string): string {
  if (skill === "speaking") return r.received.includes("audio") ? "Heard your recording." : "Read the machine transcript only. It did not hear you.";
  if (r.visual === "not_applicable") return "Read the task and your answer.";
  const image = r.received.includes("image");
  const data = r.received.includes("structured");
  const got = image && data ? "Was sent the original picture and Atlas's data about it" : image ? "Was sent the original picture" : data ? "Was given Atlas's data about the picture as text. It did not see the picture" : "";
  if (!got) return NOT_GIVEN[r.visual] ?? "It is not clear what this reviewer knew about the picture. Check your figures yourself.";
  if (r.visual === "uncertain") return `${got}, and was not sure how to read it. Check your figures yourself.`;
  return r.canVerifyVisual && r.visual === "supplied" ? `${got}.` : `${got}, but could not check your figures against it.`;
}

export type EvidenceSummary = { reviewers: { name: string; text: string }[]; notes: string[]; unknown: boolean };
export function evidenceOf(d: DisclosureV1 | undefined, skill: string, area: string | null): EvidenceSummary | null {
  // Reports from before this was recorded. It matters where a picture was part of the task; a Speaking report says itself who heard it.
  if (!d) return skill === "writing" && area === "Academic Writing Task 1" ? { reviewers: [], notes: [], unknown: true } : null;
  const notes = [
    !d.partial ? "" : d.reviewers.length > 1 ? "Both reviews were finished, but they could not be combined into one report. You can read each of them." : "Not every review was finished, so this report is incomplete.",
    d.disagreement ? "The reviewers gave different bands for at least one criterion." : "",
    d.pronunciationLimited ? "Pronunciation is the least certain part of this report, even where a reviewer heard you." : "",
  ].filter(Boolean);
  return { reviewers: d.reviewers.map((r) => ({ name: nameOf(r.provider), text: received(r, skill) })), notes, unknown: false };
}

/** A report from one reviewer. It lacks something only when two were asked for. */
export const oneReviewer = (mode: string) =>
  mode === "dual"
    ? { tone: "warn" as const, title: "Single reviewer", text: "Two AI reviewers were asked for, but only one finished, so there is no second opinion." }
    : { tone: "info" as const, title: "One AI reviewer", text: "One AI reviewer marked this answer, so there is no second opinion to compare it with." };

/** Claims are one reviewer's reading of your text, not facts Atlas checked. */
export const VERDICT: Record<ClaimV1["verdict"], string> = { verified: "The reviewer thinks this is right", contradicted: "The reviewer thinks this is wrong", unverifiable: "The reviewer could not check this" };
export function claimsOf(value: unknown): ClaimV1[] {
  if (!Array.isArray(value)) return [];
  return value.filter((c): c is ClaimV1 => typeof c?.claim === "string" && typeof c?.basis === "string" && Object.hasOwn(VERDICT, c?.verdict)).slice(0, 12);
}

/** Where the evidence for an answer is, and how that is known. `quote` introduces the only sentence that may be shown. */
export const PLACE: Record<EvidenceMethod, { label: string; quote: string | null }> = {
  exact_substring_match: { label: "Sentence found", quote: "The answer's own words are in this sentence:" },
  exact_transcript_match: { label: "Found in the transcript", quote: "The answer's own words are in this part of the transcript:" },
  lexical_paraphrase_alignment: { label: "Closest sentence", quote: "Software judged this the closest sentence. The text puts the answer in other words, so check it yourself:" },
  lexical_transcript_alignment: { label: "Closest part of the transcript", quote: "Software judged this the closest part of the transcript. The speaker may use other words, so check it yourself:" },
  absent_not_given: { label: "Not stated in the passage", quote: "This is the nearest related sentence. It does not settle the statement:" },
  section_level_only: { label: "Exact place not known", quote: null },
};
