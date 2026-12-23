import type { EvidenceMethod, StudyNote } from "../../../../packages/contracts";
import type { EducationalEvidenceV1 } from "../../../../packages/contracts/education";

/** The verified package itself is read by packages/ai/education-package.ts; who may see what, by education-scope.ts. */
export { type Education, education, readPackage, spanIn } from "../../../../packages/ai/education-package";
export { educationGate } from "../../../../packages/ai/education-scope";

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
// A full stop before a small letter belongs to an abbreviation.
const SENTENCE_END = /[.!?]["'’”)]*(?=\s+["'“‘(]?[A-Z0-9]|\s*$)/g;
/** The found words with the rest of their sentence, so a learner never starts reading in the middle of a clause. Too far to the next full stop: "…" says that something is missing. */
export function inSentence(text: string, quoted: string, reach = 260) {
  const body = squash(text), at = body.indexOf(quoted);
  if (at < 0) return quoted;
  const before = body.slice(0, at), last = [...before.matchAll(SENTENCE_END)].at(-1);
  const start = last ? last.index + last[0].length : 0;
  const end = at + quoted.length;
  const head = at - start <= reach ? before.slice(start).trimStart() : "…";
  if (/[.!?]["'’”)]*$/.test(quoted)) return head + quoted;
  const [stop] = body.slice(end).matchAll(SENTENCE_END);
  return head + quoted + (stop && stop.index + stop[0].length <= reach ? body.slice(end, end + stop.index + stop[0].length) : "…");
}
/**
 * What may be said about where the evidence is. The method decides, never the presence of a position:
 * records that know only the section still carry character numbers. A quotation is shown only when it
 * really is in the learner's text.
 */
export function studyNote(r: EducationalEvidenceV1, text: string | null): StudyNote {
  const { skill, questionType, explanation, strategy, commonError, whyWrongAlternatives, humanVerified } = r;
  const base = { skill, questionType, explanation, strategy, commonError, whyWrongAlternatives, humanVerified };
  const method: EvidenceMethod = (r.passagePosition ?? r.transcriptPosition)?.verificationMethod ?? "section_level_only";
  if (method === "section_level_only") return { ...base, method, excerpt: null, display: null };
  const quoted = squash((r.sourceEvidenceRef.excerpt ?? "").replace(/…$/, ""));
  if (quoted && text && squash(text).includes(quoted)) return { ...base, method, excerpt: quoted, display: r.skill === "reading" ? inSentence(text, quoted) : quoted };
  return { ...base, method: method === "absent_not_given" ? method : "section_level_only", excerpt: null, display: null };
}
/** The same limits, in words the model must keep to. */
export function noteText(n: StudyNote, listening: boolean) {
  const text = listening ? "transcript" : "passage";
  const place: Record<EvidenceMethod, string> = {
    exact_substring_match: `Software found the answer's words in this sentence of the ${text}: "${n.excerpt}"`,
    exact_transcript_match: `Software found the answer's words in this part of the ${text}: "${n.excerpt}"`,
    lexical_paraphrase_alignment: `Software judged this the closest sentence of the ${text}; it may not be the only evidence: "${n.excerpt}"`,
    lexical_transcript_alignment: `Software judged this the closest part of the ${text}; it may not be the only evidence: "${n.excerpt}"`,
    absent_not_given: `The passage does not state this.${n.excerpt ? ` The nearest related sentence, which does NOT settle it: "${n.excerpt}"` : ""}`,
    section_level_only: `The exact sentence is NOT known, only the section. Say so; do not name or quote a sentence as the evidence.`,
  };
  return [
    n.explanation, place[n.method], listening ? "No time in the recording is known: never give one." : "",
    n.whyWrongAlternatives.length ? `Why other answers fail: ${n.whyWrongAlternatives.join(" ")}` : "", `Common mistake: ${n.commonError}`, `Method: ${n.strategy}`,
    n.humanVerified ? "" : "This note was prepared by software and has not been checked by a person.",
  ].filter(Boolean).join("\n");
}
