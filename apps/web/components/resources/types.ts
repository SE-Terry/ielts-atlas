/**
 * Provisional view models for textbooks, the reader, courses and Workbook.
 *
 * These are PRESENTATIONAL contracts only: the components in this folder render whatever they are
 * given and fetch nothing. Codex owns the real data (database, ingestion, protected media) on
 * feat/phase6a-textbook-workbooks; the integration step maps its API responses onto these shapes
 * (docs/phase4.2-design-integration-contract.md). Field names may change at that point.
 */

export type SkillInk = "writing" | "speaking" | "reading" | "listening" | "vocabulary" | "textbook";

export type TextbookSummary = {
  id: string;
  title: string;
  series?: string;
  /** e.g. "Academic", "General Training", "Both" */
  module?: string;
  level?: string;
  /** Number of units or tests the import found. */
  units: number;
  /** Units with practice the learner can start. Never invented: omit when unknown. */
  readyUnits?: number;
  /** Authenticated cover URL from the protected media API, if the source has one. Never a made-up cover. */
  coverUrl?: string;
  /** Learner's own progress, from their sessions only. Omit when the learner has none. */
  progress?: { completedUnits: number; lastOpened?: string };
  ink?: SkillInk;
};

export type ReaderOutlineItem = { id: string; label: string; page: number; depth: 0 | 1 };

export type ReaderPage = {
  number: number;
  /** Authenticated page image or text; the reader shows one of them. */
  imageUrl?: string;
  text?: string;
  alt?: string;
};

export type CourseLesson = {
  id: string;
  title: string;
  skill: SkillInk;
  minutes?: number;
  status: "not_started" | "in_progress" | "completed" | "unavailable";
  href?: string;
};

export type CourseUnit = { id: string; title: string; lessons: CourseLesson[] };

export type WorkbookItem = {
  id: string;
  number: number;
  prompt: string;
  kind: "gap" | "choice";
  options?: string[];
  /** Present only after the learner checks; the component never holds answer keys before that. */
  result?: { correct: boolean; answer: string; explanation?: string };
};
