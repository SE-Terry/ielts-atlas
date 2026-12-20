/**
 * DESIGN FIXTURES. Invented sample data for the /design-preview page only.
 * Never import this from a real route: real textbook data comes from Codex's API.
 * Titles are generic placeholders, not real publications; there is no cover art.
 */
import type { CourseUnit, ReaderOutlineItem, TextbookSummary, WorkbookItem } from "./types";

export const fixtureBooks: TextbookSummary[] = [
  { id: "fx-1", title: "Sample Academic Course Book", series: "Fixture series", module: "Academic", level: "B2", units: 10, readyUnits: 6, ink: "reading", progress: { completedUnits: 3 } },
  { id: "fx-2", title: "Sample Listening Practice Tests", series: "Fixture series", module: "Both", units: 4, readyUnits: 4, ink: "listening" },
  { id: "fx-3", title: "Sample Writing Skills", series: "Fixture series", module: "Academic", level: "B1–C1", units: 12, readyUnits: 0, ink: "writing" },
  { id: "fx-4", title: "Sample Vocabulary Builder with a Longer Title", series: "Fixture series", module: "General Training", units: 20, ink: "vocabulary" },
  { id: "fx-5", title: "Sample Speaking Course", series: "Fixture series", units: 8, readyUnits: 2, ink: "speaking", progress: { completedUnits: 8 } },
];

export const fixtureOutline: ReaderOutlineItem[] = [
  { id: "o1", label: "Unit 1 · Placeholder topic", page: 1, depth: 0 },
  { id: "o2", label: "Reading", page: 2, depth: 1 },
  { id: "o3", label: "Vocabulary", page: 4, depth: 1 },
  { id: "o4", label: "Unit 2 · Placeholder topic", page: 6, depth: 0 },
  { id: "o5", label: "Listening", page: 7, depth: 1 },
];

export const fixturePageText =
  "This is placeholder text for the reader preview. A real page comes from the authenticated page image or text that the textbook import stores; this fixture only shows the type, measure and spacing of the reading surface.\n\nA second paragraph checks paragraph spacing and the line length, which stays near 65 characters on wide screens.";

export const fixtureCourse: CourseUnit[] = [
  {
    id: "u1",
    title: "Placeholder unit",
    lessons: [
      { id: "l1", title: "Reading: sample lesson", skill: "reading", minutes: 20, status: "completed", href: "#" },
      { id: "l2", title: "Vocabulary: sample lesson", skill: "vocabulary", minutes: 10, status: "in_progress", href: "#" },
      { id: "l3", title: "Writing: sample lesson", skill: "writing", minutes: 40, status: "not_started", href: "#" },
    ],
  },
  {
    id: "u2",
    title: "Second placeholder unit",
    lessons: [
      { id: "l4", title: "Listening: sample lesson", skill: "listening", minutes: 30, status: "unavailable" },
      { id: "l5", title: "Speaking: sample lesson", skill: "speaking", minutes: 15, status: "not_started", href: "#" },
    ],
  },
];

export const fixtureWorkbook: WorkbookItem[] = [
  { id: "w1", number: 1, kind: "gap", prompt: "Fixture gap item: type any word here." },
  { id: "w2", number: 2, kind: "choice", prompt: "Fixture choice item: pick an option.", options: ["Option A", "Option B", "Option C"] },
  { id: "w3", number: 3, kind: "gap", prompt: "Fixture item shown after checking.", result: { correct: false, answer: "sample", explanation: "Fixture explanation text." } },
];
