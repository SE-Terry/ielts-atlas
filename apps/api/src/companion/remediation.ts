import type { CoachingStep } from "../../../../packages/contracts";
import type { RemediationPatternV1 } from "../../../../packages/contracts/education";
import { rows, sql } from "../../../../packages/database";
import { education } from "./education";

/**
 * What coaching says about a weakness, and the lesson for it. The words, thresholds and lesson ids come
 * from the remediation catalogue of Phase 10C (education.ts); without its package only the lesson
 * remains. `version` travels with every recommendation, so a decision names the material that was shown.
 */
export type RemediationQuery = { competency: string; skill: CoachingStep["skill"]; topic: string };
export type RemediationResource = NonNullable<CoachingStep["resource"]>;
export interface RemediationSource {
  readonly id: string;
  /** The best resource for one weakness, or null. Must return published, Academic material only. */
  find(query: RemediationQuery): Promise<RemediationResource | null>;
}

/** What a course lesson must be about, per competency. Everything else has no lesson yet. */
const LESSONS: Record<string, { course: string; words: string[] }> = {
  "writing.grammar": { course: "academic-grammar", words: ["complex sentences", "agreement", "clause"] },
  "speaking.grammar": { course: "academic-grammar", words: ["present perfect", "conditional"] },
  "language.grammar": { course: "academic-grammar", words: ["clause structure", "agreement"] },
  "writing.coherence": { course: "academic-grammar", words: ["cohesion through", "connectors", "cohesion"] },
  "writing.lexical": { course: "academic-vocabulary", words: ["paraphras", "collocation"] },
  "speaking.lexical": { course: "academic-vocabulary", words: ["speaking", "collocation"] },
  "language.vocabulary": { course: "academic-vocabulary", words: ["word families", "collocation"] },
  "speaking.fluency": { course: "academic-pronunciation", words: ["thought groups", "fluency"] },
  "speaking.pronunciation": { course: "academic-pronunciation", words: ["stress", "intonation", "sound"] },
};

async function lessonsOf(where: ReturnType<typeof sql>) {
  return rows<{ id: string; version: number; title: string; lessons: { id: string; title: string }[] }>(sql`
    select c.id, c.version, c.body->>'title' title, (select jsonb_agg(jsonb_build_object('id', l->>'id', 'title', l->>'title')) from jsonb_array_elements(c.body->'units') u, jsonb_array_elements(u->'lessons') l) lessons
    from wb_courses c where c.published and ${where} order by c.version desc`);
}
type Course = Awaited<ReturnType<typeof lessonsOf>>[number];
const lessonIn = (course: Course, lesson?: { title: string }): RemediationResource => ({ title: lesson ? `${lesson.title} (${course.title})` : course.title, href: `/courses/${course.id}`, source: "IELTS Atlas course", version: `${course.id}@${course.version}` });

/**
 * Which pattern of the Phase 10C catalogue describes each competency of the planner. A pattern about
 * one cause (a missing overview, a wrong figure) is not listed: a low criterion does not show the cause.
 */
export const PATTERN_OF: Record<string, string> = {
  "reading.verification": "reading-tfng-false-vs-ng",
  "reading.main_ideas": "reading-matching-headings-detail-trap",
  "reading.matching": "reading-paraphrase-and-scanning",
  "reading.choice": "reading-paraphrase-and-scanning",
  "reading.detail": "reading-completion-word-limit-grammar",
  "listening.detail": "listening-distractor-self-correction",
  "listening.matching": "listening-distractor-self-correction",
  "listening.choice": "listening-distractor-self-correction",
  "listening.labelling": "listening-distractor-self-correction",
  "writing.grammar": "grammar-repeated-errors",
  "language.grammar": "grammar-repeated-errors",
  "writing.lexical": "language-limited-vocabulary-variety",
  "speaking.lexical": "language-limited-vocabulary-variety",
  "speaking.fluency": "speaking-underdeveloped-answers",
};

/** The published courses: the lesson the catalogue names for a pattern, otherwise one matched by its title. */
export const publishedCourses: RemediationSource = {
  id: "published-courses",
  async find({ competency }) {
    const named = (await education())?.patterns.get(PATTERN_OF[competency] ?? "")?.existingResourceRefs.filter((r) => r.kind === "course_lesson").map((r) => r.id) ?? [];
    if (named.length) {
      const all = await lessonsOf(sql`true`);
      for (const id of named)
        for (const course of all) {
          const lesson = course.lessons.find((l) => l.id === id);
          if (lesson) return lessonIn(course, lesson);
        }
    }
    const want = LESSONS[competency];
    if (!want) return null;
    const [course] = await lessonsOf(sql`c.id = ${want.course}`);
    return course ? lessonIn(course, want.words.map((w) => course.lessons.find((l) => l.title.toLowerCase().includes(w))).find(Boolean)) : null;
  },
};
export const remediation: { source: RemediationSource } = { source: publishedCourses };

export type Seen = { /** Misses, or reports that point the same way. */ times: number; /** Separate sittings they come from. */ sessions: number; /** Marked against a key, or by two reviewers. One AI comment alone is neither. */ corroborated: boolean };
/** The catalogue's thresholds, applied as written: a pattern needs enough of them, in enough separate sessions. */
export function standingOf(t: RemediationPatternV1["thresholds"], seen: Seen): "observation" | "pattern" | null {
  if (seen.corroborated && seen.times >= t.persistentMinOccurrences && seen.sessions >= t.distinctSessionsRequired) return "pattern";
  return seen.times >= t.preliminaryMinOccurrences ? "observation" : null;
}
export async function adviceFor(competency: string, seen: Seen): Promise<CoachingStep["remediation"]> {
  const lessons = await education();
  const p = lessons?.patterns.get(PATTERN_OF[competency] ?? "");
  if (!lessons || !p) return null;
  const standing = standingOf(p.thresholds, seen);
  const need = `${p.thresholds.persistentMinOccurrences} times in ${p.thresholds.distinctSessionsRequired} separate sessions`;
  const basis =
    standing === "pattern" ? `Seen ${seen.times} times in ${seen.sessions} separate sessions, so it is worth working on.`
    : standing === "observation" ? `An early sign, not a settled weakness. ${seen.corroborated ? `It would need to appear at least ${need}.` : "It rests on AI comments that a second reviewer has not confirmed often enough."}`
    : "Too little work so far to call this a weakness.";
  return { pattern: p.weaknessId, version: lessons.version, standing, basis, explanation: p.educationalExplanation, activities: p.recommendedActivities, followUp: p.measurableFollowUp };
}
