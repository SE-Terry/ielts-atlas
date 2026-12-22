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
  not_ready: "Marked not ready in the catalogue",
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
/** The recorded review of this exact revision: put forward for the owner's decision, or kept for practice. Null when nobody reviewed it. */
export type Review = "proposed" | "practice" | null;
export type Paper = { id: string; skill: "reading" | "listening"; name: string; source: string; sections: Section[]; digest: string; issues: Issue[]; certified: Certified; review: Review };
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

/** What a reviewer confirms before a component may be used in exam mode. Every statement is required. */
export const CERTIFICATION_KINDS = ["reading_paper", "reading_section", "listening_paper", "listening_part", "writing_task", "speaking_scenario"] as const;
export type CertificationKind = (typeof CERTIFICATION_KINDS)[number];
export const CHECKS: Record<CertificationKind, { id: string; text: string }[]> = {
  reading_paper: [
    { id: "original", text: "The three passages and 40 questions belong to one original Academic paper" },
    { id: "text", text: "Passages and questions were compared with the source pages" },
    { id: "key", text: "All 40 answers were compared with the published key" },
  ],
  reading_section: [
    { id: "text", text: "The passage and questions were compared with the source pages" },
    { id: "key", text: "Every answer was compared with the published key" },
    { id: "numbers", text: "The original question numbers are kept" },
  ],
  listening_paper: [
    { id: "audio", text: "The whole recording was checked from start to end; it matches the questions and is complete" },
    { id: "key", text: "All 40 answers were compared with the published key" },
    { id: "transcript", text: "The transcript belongs to this recording" },
  ],
  listening_part: [
    { id: "bounds", text: "The recording starts before the part's instructions and ends after its last answer" },
    { id: "audio", text: "The whole part was listened to and matches its ten questions" },
    { id: "key", text: "All ten answers were compared with the published key" },
    // Mixing parts of different tests is only as good as the joins: this has to be heard, not computed.
    { id: "delivery", text: "It was played in the exam screen next to parts of other tests, and no instruction, pause or answer is lost at the joins" },
  ],
  writing_task: [
    { id: "academic", text: "This is an Academic task, not a General Training letter" },
    { id: "text", text: "The task text is complete and readable" },
    { id: "visual", text: "For Task 1, the image is the right one and every label is readable" },
  ],
  speaking_scenario: [
    { id: "coherent", text: "Part 3 develops the topic of the Part 2 cue card" },
    { id: "text", text: "Every question and the cue card are complete" },
  ],
};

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
/** A Speaking scenario is identified by its three prompts, in order. */
export const scenarioId = (members: string[]) => `scenario-${hashOf(members).slice(0, 24)}`;
