/** Synthetic Phase 7 planner inputs. Course and book metadata come from the repository's own files. */
import { readFileSync, readdirSync } from "node:fs";
import type { Evidence, LearningFields } from "../../../packages/contracts/learning";
import { parsePackage } from "../src/course-package";
import { buildEvidence, type EvidenceInput } from "../src/learning/evidence";
import type { Candidate, CourseState, EngineInput, PlannerProfile } from "../src/learning/engine";
import type { BookInfo } from "../src/learning/programmes";

export const TODAY = "2027-01-04"; // a Monday
const mapping: Record<string, string> = {
  "mindset-foundation": "foundation",
  "mindset-1": "developing",
  "mindset-2": "intermediate",
  "mindset-3": "advanced",
  "complete-4": "developing",
  "complete-5": "intermediate",
  "complete-6": "advanced",
};

export function books(available = 2): BookInfo[] {
  return (JSON.parse(readFileSync("config/textbooks.json", "utf8")) as Record<string, string>[]).map((b) => ({
    id: b.id,
    series: b.series,
    title: b.title,
    level: b.level,
    band: b.band ?? null,
    description: b.description,
    edition: b.edition,
    programme: mapping[b.id],
    available,
    started: false,
  }));
}

export function courses(over: Partial<Record<string, Partial<CourseState>>> = {}): CourseState[] {
  return readdirSync("courses")
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => parsePackage(JSON.parse(readFileSync(`courses/${f}`, "utf8"))))
    .map((p) => {
      const lessons = p.units.flatMap((u) => u.lessons);
      const base: CourseState = {
        id: p.id,
        version: p.version,
        title: p.title,
        band: p.band,
        level: p.level,
        minutes: p.minutes,
        prerequisites: p.prerequisites,
        enrolled: false,
        active: false,
        finished: false,
        session: null,
        next: { lesson: lessons[0].id, title: lessons[0].title, minutes: Math.max(10, Math.round(p.minutes / lessons.length)) },
        mistakes: 0,
        remainingMinutes: p.minutes,
      };
      return { ...base, ...over[p.id] };
    });
}

export function candidates(): Candidate[] {
  const out: Candidate[] = [];
  const kinds: Candidate["types"][] = [["verification", "matching"], ["headings", "completion"], ["choice", "short_answer"], ["matching"], ["completion", "verification"]];
  for (const [i, types] of kinds.entries()) out.push({ id: `r${i}`, skill: "reading", title: `Reading passage ${i}`, detail: "13 questions", minutes: 20, types });
  for (const [i, t] of (["completion", "matching", "choice", "labelling"] as const).entries())
    out.push({ id: `l${i}`, skill: "listening", title: `Listening ${i}`, detail: "Questions 1–10", minutes: 12, types: [t] });
  for (let i = 0; i < 6; i++) out.push({ id: `w1-${i}`, skill: "writing", title: `Task 1 prompt ${i}`, detail: "Academic Writing Task 1", minutes: 20, types: [], task: 1 });
  for (let i = 0; i < 6; i++) out.push({ id: `w2-${i}`, skill: "writing", title: `Task 2 prompt ${i}`, detail: "Academic Writing Task 2", minutes: 40, types: [], task: 2 });
  for (const part of [1, 2, 3]) for (let i = 0; i < 4; i++) out.push({ id: `s${part}-${i}`, skill: "speaking", title: `Part ${part} prompt ${i}`, detail: `Speaking Part ${part}`, minutes: 6, types: [], task: part });
  return out;
}

export function evidence(over: Partial<EvidenceInput> = {}): Evidence {
  return buildEvidence({ now: `${TODAY}T08:00:00Z`, objective: [], reports: [], reviews: [], workbook: [], official: null, level: null, target: null, ...over });
}

export const fields = (over: Partial<LearningFields> = {}): LearningFields => ({
  objective: "exam",
  level: null,
  official: null,
  skillTargets: {},
  examPlan: "none",
  days: [1, 2, 3, 4, 5],
  minutes: 45,
  sessionMinutes: null,
  unavailable: [],
  style: "mixed",
  emphasis: "balanced",
  focus: [],
  series: "auto",
  startingResource: null,
  onboarding: { status: "completed", step: 9 },
  ...over,
});

export function input(over: Omit<Partial<EngineInput>, "profile"> & { profile?: Partial<PlannerProfile> } = {}): EngineInput {
  const { profile, ...rest } = over;
  const ev = rest.evidence ?? evidence();
  return {
    seed: "learner-a",
    today: TODAY,
    horizon: 7,
    ai: { writing: true, speakingAudio: false },
    evidence: ev,
    candidates: candidates(),
    exposure: {},
    lastPractised: {},
    open: [],
    courses: courses(),
    books: books(),
    vocab: { due: 0, cards: 0, dueOn: {}, secondsPerCard: null },
    durations: {},
    reports: [],
    diagnostics: [],
    aiMedian: null,
    locked: [],
    ...rest,
    profile: { ...fields(), module: "Academic", target: null, exam: null, preferred: [], ...profile },
  };
}

/** n reports with the given criterion bands (writing Task 2 criteria). */
export function writingReports(n: number, bands: { tr: number; cc: number; lr: number; gra: number }, annotations: string[] = []) {
  return Array.from({ length: n }, (_, i) => ({
    id: `00000000-0000-4000-8000-00000000000${i}`,
    skill: "writing" as const,
    at: `2027-01-0${i + 1}T10:00:00Z`.replace("2027-01-0", "2026-12-2"),
    heardAudio: false,
    annotations,
    criteria: [
      { criterion: "task_response", band: bands.tr },
      { criterion: "coherence_cohesion", band: bands.cc },
      { criterion: "lexical_resource", band: bands.lr },
      { criterion: "grammatical_range_accuracy", band: bands.gra },
    ],
  }));
}

/** Objective sessions: each has `n` items of `type`, `right` of them correct. */
export function objective(skill: "reading" | "listening", type: Candidate["types"][number], sessions: { n: number; right: number }[]) {
  return sessions.map((s, i) => ({
    session: `00000000-0000-4000-9000-0000000000${String(i).padStart(2, "0")}`,
    skill,
    entity: `${skill[0]}${i}`,
    at: `2026-12-${String(10 + i).padStart(2, "0")}T10:00:00Z`,
    first: true,
    diagnostic: false,
    items: Array.from({ length: s.n }, (_, k) => ({ type, correct: k < s.right })),
  }));
}
