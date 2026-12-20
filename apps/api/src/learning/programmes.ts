/**
 * Starting-resource recommendation (Phase 7). Pure. Uses only what the catalogue states: each
 * book's publisher description and stated band range (config/textbooks.json, edition-specific)
 * and its companion Atlas programme (the importer's mapping). No invented prerequisites: a stated
 * range is shown as the publisher's description, never as an entry requirement or a promise.
 * See docs/phase7-textbook-recommendations.md.
 */
import type { LearningFields, Programme, ProgrammeOption } from "../../../../packages/contracts/learning";

export type BookInfo = {
  id: string;
  series: string;
  title: string;
  level: string;
  band: string | null;
  description: string;
  edition: string;
  programme: string | null;
  /** Published resources the learner can open in the reader. */
  available: number;
  started: boolean;
  /** The main published document (Student's Book first) and its verified unit starting pages. */
  resource?: string | null;
  units?: { page: number; label: string }[];
  /** Published recordings for the book (0 when none are verified, e.g. withheld audio). */
  audio?: number;
  /** The learner's saved reader page in the main document, if any. */
  page?: number | null;
};
export type CourseInfo = {
  id: string;
  title: string;
  band: string;
  level: string;
  minutes: number;
  prerequisites: string[];
  enrolled: boolean;
  finished: boolean;
};

/** A point on the band scale the learner's evidence puts them near, with where it came from. */
export type Anchor = { band: number | null; basis: Programme["basis"]; text: string };

/** Indicative only: used to choose a first book, never shown as a level or score. */
const LEVEL_POINT: Record<string, number> = { starting: 3.5, building: 4.5, confident: 5.5, advanced: 6.5 };
const LEVEL_TEXT: Record<string, string> = {
  starting: "you said everyday English still feels hard",
  building: "you said you can handle familiar topics",
  confident: "you said you can discuss most topics",
  advanced: "you said you use English for work or study",
};

export function anchor(p: Pick<LearningFields, "official" | "level">, aiMedian: number | null): Anchor {
  if (p.official)
    return { band: p.official.overall, basis: "official", text: `Based on the official overall band ${p.official.overall.toFixed(1)} you entered${p.official.date ? ` (${p.official.date})` : ""}.` };
  if (aiMedian !== null)
    return { band: aiMedian, basis: "ai_estimate", text: `Based on your recent AI Writing estimates (median ${aiMedian.toFixed(1)}). These are practice estimates, not an official result.` };
  if (p.level && p.level !== "unsure")
    return { band: LEVEL_POINT[p.level], basis: "self_reported", text: `Based on how you described your English: ${LEVEL_TEXT[p.level]}. That is your own description, used only to choose a first book.` };
  return { band: null, basis: "unknown", text: "There is not enough information yet to judge a starting level, so this is a general starting point. An optional diagnostic would make it more specific." };
}

/** Publisher-stated range, parsed from the catalogue ("4–5", "5–6.5") or a single target ("6.5"). */
export function statedRange(b: Pick<BookInfo, "band" | "description">): [number, number] | null {
  if (b.band) {
    const m = b.band.match(/(\d(?:\.5)?)\s*[–-]\s*(\d(?:\.5)?)/);
    if (m) return [Number(m[1]), Number(m[2])];
    const single = Number(b.band);
    if (Number.isFinite(single)) return [single - 1, single];
  }
  if (/CEFR A2/.test(b.description)) return [3, 4];
  return null;
}
function courseRange(band: string): [number, number] | null {
  const m = band.match(/(\d(?:\.\d)?)\s*[–-]\s*(\d(?:\.\d)?)/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

function fit(range: [number, number] | null, a: Anchor, target: number | null) {
  if (!range) return 99;
  const [lo, hi] = range;
  if (a.band === null) return lo; // unknown level: start from the gentlest material
  // Best: the learner's current point sits inside the range, a little above its bottom.
  const at = a.band;
  const inside = at >= lo - 0.5 && at <= hi;
  let score = inside ? Math.abs(at - (lo + 0.5)) : at < lo ? (lo - at) * 2 + 1 : (at - hi) * 2 + 1;
  if (target !== null && hi < target - 1.5 && at >= lo) score += 0.5; // books well below the target are less useful
  return score;
}

function bookOption(b: BookInfo, courses: CourseInfo[], reasons: string[]): ProgrammeOption {
  const range = statedRange(b);
  const companion = courses.find((c) => c.id === b.programme) ?? null;
  const caveats = [
    "A stated band range describes who the book is written for; finishing it does not guarantee that band.",
  ];
  if (/Academic/.test(b.description)) caveats.push("The publisher describes this book as Academic-focused.");
  if (b.available > 0 && b.audio === 0) caveats.push("No audio for this book is available here, so its listening exercises cannot be played in the reader.");
  if (b.available > 0 && b.units?.length) caveats.push(`Opens at the verified unit starts (${b.units.length} units); exercises inside the pages are not marked or checked here.`);
  return {
    kind: "book",
    id: b.id,
    title: b.title,
    series: b.series,
    level: b.level,
    statedRange: b.band ? `Band ${b.band} (publisher)` : range ? "CEFR A2 (publisher)" : null,
    available: b.available > 0,
    availability: b.available > 0 ? `${b.available} approved ${b.available === 1 ? "document" : "documents"} to read here` : "Listed in the catalogue, but its pages are not available to read here yet",
    reasons,
    caveats,
    companion: companion ? companion.title : null,
  };
}
function courseOption(c: CourseInfo, reasons: string[]): ProgrammeOption {
  return {
    kind: "course",
    id: c.id,
    title: c.title,
    series: "Atlas originals",
    level: c.level,
    statedRange: `Written for bands ${c.band}`,
    available: true,
    availability: `${c.minutes} minutes of guided lessons${c.enrolled ? (c.finished ? ", finished" : ", in progress") : ""}`,
    reasons,
    caveats: c.prerequisites.length ? [`Builds on ${c.prerequisites.join(", ")}; you can still open it directly.`] : [],
    companion: null,
  };
}
const practiceOption = (reasons: string[]): ProgrammeOption => ({
  kind: "practice",
  id: null,
  title: "Independent IELTS practice",
  series: "Question bank",
  level: null,
  statedRange: null,
  available: true,
  availability: "Reading, Listening, Writing and Speaking tasks from the question bank",
  reasons,
  caveats: [],
  companion: null,
});

export function recommendProgramme(
  p: Pick<LearningFields, "official" | "level" | "series" | "startingResource" | "style" | "objective">,
  target: number | null,
  books: BookInfo[],
  courses: CourseInfo[],
  aiMedian: number | null,
): Programme {
  const a = anchor(p, aiMedian);
  const commercial = books.filter((b) => b.series !== "Atlas originals");
  const rankBooks = (list: BookInfo[]) =>
    [...list].sort((x, y) => fit(statedRange(x), a, target) - fit(statedRange(y), a, target) || x.id.localeCompare(y.id));
  const rankCourses = [...courses].sort((x, y) => fit(courseRange(x.band), a, target) - fit(courseRange(y.band), a, target) || x.id.localeCompare(y.id));
  const why = (range: string | null) =>
    a.band === null
      ? "A gentle starting point while your level is still unknown."
      : `Its stated range (${range}) is close to where your current evidence puts you.`;

  // Learner choice wins.
  if (p.startingResource) {
    const b = books.find((x) => x.id === p.startingResource);
    const c = courses.find((x) => x.id === p.startingResource);
    if (b || c) {
      const chosen = b ? bookOption(b, courses, ["You chose this as your starting resource."]) : courseOption(c as CourseInfo, ["You chose this as your starting resource."]);
      if (b && !chosen.available) {
        const companion = courses.find((x) => x.id === b.programme);
        chosen.caveats.push(companion ? `Until its pages are available, the plan uses its companion programme, ${companion.title}.` : "Until its pages are available, the plan uses question-bank practice.");
      }
      return { primary: chosen, alternatives: rankCourses.slice(0, 2).filter((x) => x.id !== p.startingResource).map((x) => courseOption(x, [why(`bands ${x.band}`)])), basis: "learner_choice", basisText: a.text };
    }
  }
  const bestBook = (seriesName: string) => rankBooks(commercial.filter((b) => b.series === seriesName))[0];
  const options: ProgrammeOption[] = [];
  const preferPractice = p.series === "practice" || (p.series === "auto" && p.style === "practice");
  if (preferPractice) options.push(practiceOption(["You prefer to study with IELTS tasks rather than a book."]));
  if (p.series === "atlas") {
    const c = rankCourses[0];
    if (c) options.push(courseOption(c, ["You prefer the original Atlas programmes.", why(`bands ${c.band}`)]));
  }
  for (const seriesName of p.series === "complete" ? ["Complete IELTS", "Mindset for IELTS"] : ["Mindset for IELTS", "Complete IELTS"]) {
    const b = bestBook(seriesName);
    if (!b) continue;
    const reasons = [why(b.band ? `band ${b.band}` : "CEFR A2")];
    if ((p.series === "mindset" && seriesName === "Mindset for IELTS") || (p.series === "complete" && seriesName === "Complete IELTS")) reasons.unshift("It is in the series you prefer.");
    if (b.started) reasons.push("You have already opened it.");
    options.push(bookOption(b, courses, reasons));
  }
  for (const c of rankCourses.slice(0, 2)) if (!options.some((o) => o.id === c.id)) options.push(courseOption(c, [why(`bands ${c.band}`), "Guided lessons with scored exercises."]));
  if (!preferPractice) options.push(practiceOption(["If you would rather not follow a book, practise directly from the question bank."]));
  // An unavailable book cannot be the first step: put the first readable option first, keep the rest as alternatives.
  const primaryIndex = options.findIndex((o) => o.available);
  const primary = options[primaryIndex];
  const rest = options.filter((_, i) => i !== primaryIndex);
  const skipped = options.slice(0, primaryIndex).filter((o) => o.kind === "book");
  if (skipped.length) primary.reasons.push(`${skipped.map((o) => o.title).join(" and ")} would also fit, but ${skipped.length === 1 ? "its pages are" : "their pages are"} not available to read here yet.`);
  if (a.band === null && primary.kind !== "practice") primary.reasons.push("An optional diagnostic would make this more specific.");
  return { primary, alternatives: rest.slice(0, 4), basis: a.basis, basisText: a.text };
}
