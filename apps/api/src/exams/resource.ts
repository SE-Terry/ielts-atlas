/** Phase 8 component types and structural rules. Pure: no database (see pool.ts for loading). */
import { createHash } from "node:crypto";
import type { QuestionType } from "../learning/evidence";

export type Issue =
  | "not_ready"
  | "missing_instructions"
  | "missing_answer"
  | "numbering"
  | "missing_text"
  | "missing_pages"
  | "missing_key"
  | "missing_audio"
  | "missing_transcript"
  | "recording_too_short"
  | "no_permission"
  | "structure"
  | "missing_visual"
  | "missing_cue"
  | "missing_questions"
  | "withdrawn";
export const ISSUE_TEXT: Record<Issue, string> = {
  not_ready: "A question group is marked not ready",
  missing_instructions: "Instructions are missing",
  missing_answer: "An answer key entry is missing",
  numbering: "Question numbers are incomplete or repeated",
  missing_text: "The passage or task text is missing",
  missing_pages: "Source pages are not available to learners",
  missing_key: "The answer key source is missing",
  missing_audio: "The recording is missing or blocked",
  missing_transcript: "The transcript is missing",
  recording_too_short: "The recording is too short for a complete test",
  no_permission: "The source has no recorded permission",
  structure: "Not the structure of a complete paper",
  missing_visual: "The Task 1 visual is missing",
  missing_cue: "The cue card is missing",
  missing_questions: "The part has too few questions",
  withdrawn: "Withdrawn by an administrator",
};
export type Basis = "editorial" | "synthetic";
export type Certified = { id: string; basis: Basis } | null;
export type Group = { id: string; type: QuestionType; first: number; last: number; items: number };
export type Section = {
  id: string;
  area: "Academic Reading" | "Listening";
  source: string;
  test: string | null;
  order: number;
  first: number;
  last: number;
  groups: Group[];
  audio: string | null;
  duration: number | null;
  digest: string;
  issues: Issue[];
  certified: Certified;
  /** Listening part inside a longer recording, from the approval. */
  bounds: { startMs: number; endMs: number } | null;
};
export type Paper = { id: string; skill: "reading" | "listening"; name: string; source: string; sections: Section[]; digest: string; issues: Issue[]; certified: Certified };
export type Task = { id: string; canonical: string; part: 1 | 2; source: string; visual: string | null; asset: string | null; page: number | null; themes: string[]; digest: string; issues: Issue[]; certified: Certified };
export type SpeakingPrompt = { id: string; part: 1 | 2 | 3; source: string; topic: string | null; questions: number; digest: string; issues: Issue[] };
export type Scenario = { id: string; topic: string | null; origin: "source" | "editorial" | "practice"; members: SpeakingPrompt[]; digest: string; issues: Issue[]; certified: Certified };
export type Pool = { v: string; papers: Paper[]; sections: Section[]; tasks: Task[]; speaking: SpeakingPrompt[]; scenarios: Scenario[] };

export const SYNTHETIC_SOURCE = "synthetic-fixture";
/** Test approvals count only when a test database says so. Production never matches. */
export function syntheticAllowed(url = process.env.DATABASE_URL, flag = process.env.EXAM_SYNTHETIC) {
  if (flag !== "true") return false;
  try {
    return /^\/atlas_(p8|e2e|test)_/.test(new URL(String(url)).pathname);
  } catch {
    return false;
  }
}

export const uniq = <T>(xs: T[]) => [...new Set(xs)];
/** Structural checks for a complete 40-question paper. Pure, exported for tests. */
export function paperIssues(skill: "reading" | "listening", sections: Section[]): Issue[] {
  const out: Issue[] = sections.flatMap((s) => s.issues);
  const numbers = sections.flatMap((s) => s.groups.flatMap((g) => Array.from({ length: g.last - g.first + 1 }, (_, i) => g.first + i)));
  if (numbers.length !== 40 || numbers.some((n, i) => n !== i + 1)) out.push("numbering");
  if (skill === "reading" && sections.length !== 3) out.push("structure");
  if (skill === "listening") {
    // One recording for the whole test, or the four original parts of the same test.
    if (sections.length !== 1 && sections.length !== 4) out.push("structure");
    if (sections.reduce((n, s) => n + (s.duration ?? 0), 0) < 1200) out.push("recording_too_short");
  }
  return uniq(out);
}

/** Digest of an ordered set of component digests. */
export const hashOf = (parts: string[]) => (parts.length === 1 ? parts[0] : createHash("sha256").update(parts.join("\n")).digest("hex"));

