// View models for the authenticated library. Availability and progress come from the API.
export type SkillInk = "writing" | "speaking" | "reading" | "listening" | "vocabulary" | "textbook";

export type TextbookSummary = {
  id: string;
  title: string;
  series?: string;
  /** e.g. "Academic", "General Training", "Both" */
  module?: string;
  level?: string;
  /** Number of units or tests the import found. */
  units: number; detail: string; resume: boolean;
  /** Units with practice the learner can start. Never invented: omit when unknown. */
  readyUnits?: number;
  /** Authenticated cover URL from the protected media API, if the source has one. Never a made-up cover. */
  coverUrl?: string;
  /** Learner's own progress, from their sessions only. Omit when the learner has none. */
  progress?: { completedUnits: number; lastOpened?: string };
  ink?: SkillInk;
};

export type CourseLesson = {
  id: string;
  title: string;
  skill?: SkillInk; open?: () => void; busy?: boolean;
  minutes?: number;
  status: "not_started" | "in_progress" | "completed" | "unavailable";
  href?: string;
};

export type CourseUnit = { id: string; title: string; lessons: CourseLesson[] };

