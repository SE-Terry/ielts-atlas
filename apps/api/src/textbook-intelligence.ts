/**
 * Phase 9.5-9.6: Academic Textbook Intelligence API routes.
 *
 * Exposes verified textbook units, verified interactive exercises (with server-side
 * scoring and hidden answer keys until submission), verified audio alignments with
 * transcript provenance, draft persistence, immutable attempt history, and the
 * read-only Phase 7 planner compatibility catalog.
 *
 * Security invariants:
 * - Every route runs behind app.ts learnerSession authentication (401 anonymous, suspended blocked).
 * - Answer keys (`answer_spec`) are NEVER returned before submission.
 * - Withdrawn resources (`wb_resources.published = false`) immediately hide dependent units,
 *   exercises, and audio alignments.
 * - Cross-learner isolation: drafts and attempts are strictly scoped to `owner`.
 */
import { z } from "zod";
import * as c from "../../../packages/contracts";
import { db, rows, sql } from "../../../packages/database";
import { one, Problem, route } from "./routes";

const normAnswer = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[.,!?;:'’‘"“”()]+/g, "") // phones type curly quotation marks
    .replace(/\s+/g, " ");

type AnswerSpecItem = { accepted: string[]; explanation: string };
type AnswerSpec = {
  source?: string;
  mode?: string;
  guidance?: string;
  items?: Record<string, AnswerSpecItem>;
};

export function scoreExerciseResponse(
  interactiveMode: string,
  answerSpec: AnswerSpec,
  response: Record<string, string>,
): {
  scoreRaw: number | null;
  scoreMax: number | null;
  correct: boolean | null;
  feedback: Record<string, unknown>;
} {
  if (interactiveMode !== "objective" || !answerSpec.items) {
    return {
      scoreRaw: null,
      scoreMax: null,
      correct: null,
      feedback: {
        mode: interactiveMode,
        guidance:
          answerSpec.guidance ??
          "Compare your work against the checklist. No automatic score is claimed for subjective or pronunciation self-review.",
        source: answerSpec.source ?? "Verified guided self-review",
      },
    };
  }

  const specItems = answerSpec.items;
  const itemResults: Record<
    string,
    { submitted: string; correct: boolean; accepted: string[]; explanation: string }
  > = {};
  let raw = 0;
  const keys = Object.keys(specItems);

  for (const k of keys) {
    const submitted = String(response[k] ?? "").trim();
    const spec = specItems[k];
    const acceptedNorms = spec.accepted.map(normAnswer);
    const subNorm = normAnswer(submitted);
    const ok = subNorm.length > 0 && acceptedNorms.includes(subNorm);
    if (ok) raw++;
    itemResults[k] = {
      submitted,
      correct: ok,
      accepted: spec.accepted,
      explanation: spec.explanation,
    };
  }

  return {
    scoreRaw: raw,
    scoreMax: keys.length,
    correct: raw === keys.length,
    feedback: {
      mode: "objective",
      source: answerSpec.source ?? "Publisher-verified key",
      items: itemResults,
    },
  };
}

route(
  "GET",
  "textbooks/:id/intelligence",
  c.byId,
  c.empty,
  c.textbookIntelligence,
  async ({ owner, p }) => {
    await one(sql`select id from wb_books where id=${p.id}`);

    const unitRows = await rows<{
      unit_key: string;
      book_id: string;
      asset: string;
      unit_number: number | null;
      title: string;
      printed_start_page: number | null;
      printed_end_page: number | null;
      pdf_start_page: number;
      pdf_end_page: number;
      academic_classification: z.infer<typeof c.academicClassification>;
      skills: string[];
      learning_objectives: string[];
      validation_state: string;
    }>(sql`
      select u.unit_key, u.book_id, u.asset, u.unit_number, u.title,
             u.printed_start_page, u.printed_end_page, u.pdf_start_page, u.pdf_end_page,
             u.academic_classification, u.skills, u.learning_objectives, u.validation_state
      from wb_textbook_units u
      join wb_resources r on r.v = u.v and r.asset = u.asset and r.published
      where u.book_id = ${p.id}
      order by (r.metadata->>'category' = 'student-book') desc, u.pdf_start_page, u.unit_number
    `);

    const exRows = await rows<{
      id: string;
      book_id: string;
      asset: string;
      unit_key: string;
      section: string;
      exercise_number: string;
      title: string;
      page_start: number;
      page_end: number;
      printed_pages: number[];
      skill: string;
      academic_relevance: z.infer<typeof c.academicClassification>;
      question_type: string;
      learning_objective: string;
      topic: string | null;
      cefr_level: string | null;
      estimated_minutes: number;
      interactive_mode: "objective" | "guided_subjective" | "pronunciation_self_review" | "reference_only";
      validation_state: string;
      audio_refs: unknown[];
      has_draft: boolean;
      attempt_count: number;
      last_correct: boolean | null;
      last_score_raw: number | null;
      last_score_max: number | null;
    }>(sql`
      select e.id, e.book_id, e.asset, e.unit_key, e.section, e.exercise_number, e.title,
             e.page_start, e.page_end, e.printed_pages, e.skill, e.academic_relevance,
             e.question_type, e.learning_objective, e.topic, e.cefr_level, e.estimated_minutes,
             e.interactive_mode, e.validation_state, e.audio_refs,
             exists(select 1 from wb_exercise_drafts d where d.owner=${owner} and d.exercise_id=e.id) has_draft,
             (select count(*)::int from wb_exercise_attempts a where a.owner=${owner} and a.exercise_id=e.id) attempt_count,
             la.correct last_correct, la.score_raw last_score_raw, la.score_max last_score_max
      from wb_textbook_exercises e
      join wb_resources r on r.v = e.v and r.asset = e.asset and r.published
      left join lateral (
        select correct, score_raw, score_max
        from wb_exercise_attempts
        where owner=${owner} and exercise_id=e.id
        order by id desc limit 1
      ) la on true
      where e.book_id = ${p.id} and e.published
      order by e.page_start, e.exercise_number, e.id
    `);

    const audioRows = await rows<{
      id: string;
      audio_asset: string;
      pdf_asset: string | null;
      unit_key: string | null;
      page_numbers: number[];
      disc_number: number | null;
      track_number: string | null;
      title: string;
      classification: string;
      duration_seconds: string | null;
      transcript_provenance: "publisher_verified" | "machine_generated" | "none";
      transcript_text: string | null;
      confidence: string;
    }>(sql`
      select a.id, a.audio_asset, a.pdf_asset, a.unit_key, a.page_numbers,
             a.disc_number, a.track_number, coalesce(ra.metadata->>'title', a.id) title,
             a.classification, a.duration_seconds::text, a.transcript_provenance,
             a.transcript_text, a.confidence::text
      from wb_audio_alignments a
      join wb_resources ra on ra.v = a.v and ra.asset = a.audio_asset and ra.published
      where a.book_id = ${p.id} and a.published and a.validation_state = 'verified'
        and (a.pdf_asset is null or exists(
          select 1 from wb_resources rp where rp.v = a.v and rp.asset = a.pdf_asset and rp.published
        ))
      order by coalesce(a.disc_number, 0), coalesce(a.track_number, ''), a.id
    `);

    const exercises = exRows.map((e) => ({
      id: e.id,
      bookId: e.book_id,
      asset: e.asset,
      unitKey: e.unit_key,
      section: e.section,
      exerciseNumber: e.exercise_number,
      title: e.title,
      pageStart: e.page_start,
      pageEnd: e.page_end,
      printedPages: e.printed_pages ?? [],
      skill: e.skill,
      academicRelevance: e.academic_relevance,
      questionType: e.question_type,
      learningObjective: e.learning_objective,
      topic: e.topic,
      cefrLevel: e.cefr_level,
      estimatedMinutes: e.estimated_minutes,
      interactiveMode: e.interactive_mode,
      validationState: e.validation_state,
      audioCount: Array.isArray(e.audio_refs) ? e.audio_refs.length : 0,
      hasDraft: e.has_draft,
      attemptCount: e.attempt_count,
      lastCorrect: e.last_correct,
      lastScoreRaw: e.last_score_raw,
      lastScoreMax: e.last_score_max,
    }));

    // The exercise page withholds a transcript until the learner has tried the exercise. The reader
    // must not show the same words beside the page meanwhile.
    const untried = new Set(
      exRows
        .filter((e) => e.attempt_count === 0 && Array.isArray(e.audio_refs))
        .flatMap((e) => (e.audio_refs as { asset?: string }[]).map((a) => a.asset)),
    );
    const verifiedAudio = audioRows.map((a) => ({
      id: a.id,
      audioAsset: a.audio_asset,
      pdfAsset: a.pdf_asset,
      unitKey: a.unit_key,
      pageNumbers: a.page_numbers ?? [],
      discNumber: a.disc_number,
      trackNumber: a.track_number,
      title: a.title,
      classification: a.classification,
      durationSeconds: a.duration_seconds ? Number(a.duration_seconds) : null,
      transcriptProvenance: a.transcript_provenance,
      transcriptText: untried.has(a.audio_asset) ? null : a.transcript_text,
      transcriptHiddenUntilSubmit: untried.has(a.audio_asset) && Boolean(a.transcript_text),
      confidence: Number(a.confidence),
    }));

    const units = unitRows.map((u) => {
      const unitEx = exercises.filter((e) => e.unitKey === u.unit_key);
      const unitAudio = verifiedAudio.filter((a) => a.unitKey === u.unit_key);
      return {
        unitKey: u.unit_key,
        bookId: u.book_id,
        asset: u.asset,
        unitNumber: u.unit_number,
        title: u.title,
        printedStartPage: u.printed_start_page,
        printedEndPage: u.printed_end_page,
        pdfStartPage: u.pdf_start_page,
        pdfEndPage: u.pdf_end_page,
        academicClassification: u.academic_classification,
        skills: u.skills ?? [],
        learningObjectives: u.learning_objectives ?? [],
        validationState: u.validation_state,
        exerciseCount: unitEx.length,
        completedExerciseCount: unitEx.filter((e) => e.attemptCount > 0 && e.lastCorrect !== false).length,
        verifiedAudioCount: unitAudio.length,
      };
    });

    return {
      bookId: p.id,
      units,
      exercises,
      verifiedAudio,
      summary: {
        totalUnits: units.length,
        verifiedExercises: exercises.length,
        completedExercises: exercises.filter((e) => e.attemptCount > 0 && e.lastCorrect !== false).length,
        verifiedAudioTracks: verifiedAudio.length,
        verifiedPageAudioLinks: verifiedAudio.reduce((acc, a) => acc + a.pageNumbers.length, 0),
        objectiveExercises: exercises.filter((e) => e.interactiveMode === "objective").length,
        guidedSelfReviewExercises: exercises.filter((e) => e.interactiveMode !== "objective").length,
      },
    };
  },
);

const exerciseParams = z.strictObject({
  id: c.learnId,
  exerciseId: z.string().regex(/^[a-z0-9][a-z0-9-]{2,119}$/),
});

async function loadExerciseDetail(owner: string, bookId: string, exerciseId: string) {
  const ex = await one<{
    id: string;
    v: string;
    book_id: string;
    asset: string;
    unit_key: string;
    edition: string;
    section: string;
    exercise_number: string;
    title: string;
    page_start: number;
    page_end: number;
    printed_pages: number[];
    skill: string;
    academic_relevance: z.infer<typeof c.academicClassification>;
    question_type: string;
    instructions: string;
    content: Record<string, unknown>;
    audio_refs: Record<string, unknown>[];
    transcript_refs: Record<string, unknown>[];
    learning_objective: string;
    topic: string | null;
    cefr_level: string | null;
    estimated_minutes: number;
    prerequisites: string[];
    interactive_mode: "objective" | "guided_subjective" | "pronunciation_self_review" | "reference_only";
    validation_state: string;
  }>(sql`
    select e.id, e.v, e.book_id, e.asset, e.unit_key, e.edition, e.section, e.exercise_number,
           e.title, e.page_start, e.page_end, e.printed_pages, e.skill, e.academic_relevance,
           e.question_type, e.instructions, e.content, e.audio_refs, e.transcript_refs,
           e.learning_objective, e.topic, e.cefr_level, e.estimated_minutes, e.prerequisites,
           e.interactive_mode, e.validation_state
    from wb_textbook_exercises e
    join wb_resources r on r.v = e.v and r.asset = e.asset and r.published
    where e.book_id = ${bookId} and e.id = ${exerciseId} and e.published
  `);

  // Filter audio_refs to only currently published audio resources (withdrawal safe!)
  const pubAudio = new Set(
    (
      await rows<{ asset: string }>(
        sql`select asset from wb_resources where v=${ex.v} and book=${bookId} and published`,
      )
    ).map((r) => r.asset),
  );
  const safeAudio = (Array.isArray(ex.audio_refs) ? ex.audio_refs : []).filter(
    (a) => typeof a.asset === "string" && pubAudio.has(a.asset),
  );

  const [draftRow] = await rows<{ response: Record<string, string> }>(
    sql`select response from wb_exercise_drafts where owner=${owner} and exercise_id=${exerciseId}`,
  );
  const attemptRows = await rows<{
    id: number;
    response: Record<string, string>;
    score_raw: number | null;
    score_max: number | null;
    correct: boolean | null;
    feedback: Record<string, unknown>;
    practice_id: string | null;
    created: string;
  }>(sql`
    select id::int, response, score_raw, score_max, correct, feedback, practice_id, created::text
    from wb_exercise_attempts
    where owner=${owner} and exercise_id=${exerciseId}
    order by id asc
  `);

  // Only expose audio transcript text AFTER at least one attempt (prevents premature disclosure!)
  const hasAttempt = attemptRows.length > 0;
  const sanitizedAudio = safeAudio.map((a) => ({
    ...a,
    transcript: hasAttempt ? a.transcript ?? null : null,
    transcriptHiddenUntilSubmit: !hasAttempt && Boolean(a.transcript),
  }));

  const latest = attemptRows.at(-1);
  return {
    id: ex.id,
    bookId: ex.book_id,
    asset: ex.asset,
    unitKey: ex.unit_key,
    edition: ex.edition,
    section: ex.section,
    exerciseNumber: ex.exercise_number,
    title: ex.title,
    pageStart: ex.page_start,
    pageEnd: ex.page_end,
    printedPages: ex.printed_pages ?? [],
    skill: ex.skill,
    academicRelevance: ex.academic_relevance,
    questionType: ex.question_type,
    instructions: ex.instructions,
    content: ex.content ?? {},
    audioRefs: sanitizedAudio,
    transcriptRefs: ex.transcript_refs ?? [],
    learningObjective: ex.learning_objective,
    topic: ex.topic,
    cefrLevel: ex.cefr_level,
    estimatedMinutes: ex.estimated_minutes,
    prerequisites: ex.prerequisites ?? [],
    interactiveMode: ex.interactive_mode,
    validationState: ex.validation_state,
    audioCount: sanitizedAudio.length,
    hasDraft: Boolean(draftRow),
    attemptCount: attemptRows.length,
    lastCorrect: latest?.correct ?? null,
    lastScoreRaw: latest?.score_raw ?? null,
    lastScoreMax: latest?.score_max ?? null,
    draft: draftRow?.response ?? null,
    attempts: attemptRows.map((a) => ({
      id: a.id,
      response: a.response,
      scoreRaw: a.score_raw,
      scoreMax: a.score_max,
      correct: a.correct,
      feedback: a.feedback,
      practiceId: a.practice_id,
      created: a.created,
    })),
  };
}

route(
  "GET",
  "textbooks/:id/exercises/:exerciseId",
  exerciseParams,
  c.empty,
  c.textbookExerciseDetail,
  ({ owner, p }) => loadExerciseDetail(owner, p.id, p.exerciseId),
);

const responseMap = z.record(z.string().min(1).max(40), z.string().max(12000));

route(
  "PUT",
  "textbooks/:id/exercises/:exerciseId/draft",
  exerciseParams,
  z.strictObject({ response: responseMap }),
  c.textbookExerciseDetail,
  async ({ owner, p, q }) => {
    await one(sql`
      select e.id from wb_textbook_exercises e
      join wb_resources r on r.v = e.v and r.asset = e.asset and r.published
      where e.book_id = ${p.id} and e.id = ${p.exerciseId} and e.published
    `);
    await db.execute(sql`
      insert into wb_exercise_drafts(owner, exercise_id, response, updated)
      values (${owner}, ${p.exerciseId}, ${JSON.stringify(q.response)}::jsonb, now())
      on conflict (owner, exercise_id) do update set response = excluded.response, updated = now()
    `);
    return loadExerciseDetail(owner, p.id, p.exerciseId);
  },
);

route(
  "POST",
  "textbooks/:id/exercises/:exerciseId/submit",
  exerciseParams,
  z.strictObject({
    response: responseMap,
    practiceId: z.uuid().optional(),
  }),
  c.textbookExerciseDetail,
  async ({ owner, p, q }) => {
    const hasContent = Object.values(q.response).some((val) => val.trim().length > 0);
    if (!hasContent) throw new Problem(400, "Complete at least one item before submitting");

    await db.transaction(async (tx) => {
      const ex = await one<{
        id: string;
        interactive_mode: string;
        answer_spec: AnswerSpec;
      }>(
        sql`
          select e.id, e.interactive_mode, e.answer_spec
          from wb_textbook_exercises e
          join wb_resources r on r.v = e.v and r.asset = e.asset and r.published
          where e.book_id = ${p.id} and e.id = ${p.exerciseId} and e.published
        `,
        tx,
      );
      if (q.practiceId) {
        await one(
          sql`select id from practices where id=${q.practiceId} and owner=${owner} and status<>'abandoned'`,
          tx,
        );
      }
      const graded = scoreExerciseResponse(ex.interactive_mode, ex.answer_spec ?? {}, q.response);
      await tx.execute(sql`
        insert into wb_exercise_attempts(
          owner, exercise_id, response, score_raw, score_max, correct, feedback, practice_id
        ) values (
          ${owner}, ${ex.id}, ${JSON.stringify(q.response)}::jsonb,
          ${graded.scoreRaw}, ${graded.scoreMax}, ${graded.correct},
          ${JSON.stringify(graded.feedback)}::jsonb, ${q.practiceId ?? null}
        )
      `);
      await tx.execute(
        sql`delete from wb_exercise_drafts where owner=${owner} and exercise_id=${ex.id}`,
      );
    });
    return loadExerciseDetail(owner, p.id, p.exerciseId);
  },
);

/**
 * Stable, read-only Phase 7 adaptive learning planner integration endpoint.
 * Exposes Academic-relevant verified textbook exercises, 30 grammar lessons,
 * academic vocabulary lessons, and 20 pronunciation activities with full planner metadata
 * without modifying Claude's planner tables or engine.
 */
route(
  "GET",
  "learning/textbook-catalog",
  c.empty,
  c.empty,
  c.phase7TextbookCatalog,
  async () => {
    const exRows = await rows<{
      id: string;
      book_id: string;
      unit_key: string;
      title: string;
      skill: string;
      academic_relevance: z.infer<typeof c.academicClassification>;
      learning_objective: string;
      topic: string | null;
      estimated_minutes: number;
      cefr_level: string | null;
      prerequisites: string[];
      page_start: number;
      interactive_mode: string;
    }>(sql`
      select e.id, e.book_id, e.unit_key, e.title, e.skill, e.academic_relevance,
             e.learning_objective, e.topic, e.estimated_minutes, e.cefr_level,
             e.prerequisites, e.page_start, e.interactive_mode
      from wb_textbook_exercises e
      join wb_resources r on r.v = e.v and r.asset = e.asset and r.published
      where e.published and e.academic_relevance <> 'general_training_specific'
      order by e.book_id, e.page_start, e.id
    `);

    const courseRows = await rows<{
      id: string;
      version: number;
      body: {
        id: string;
        title: string;
        level: string;
        band: string;
        minutes: number;
        prerequisites: string[];
        units: {
          id: string;
          title: string;
          lessons: {
            id: string;
            title: string;
            activities: { id: string; skill: string; kind: string; title: string }[];
          }[];
        }[];
      };
    }>(sql`
      select c.id, c.version, c.body
      from wb_courses c
      where c.published
        and c.version = (select max(version) from wb_courses where id = c.id and published)
      order by c.id
    `);

    const items: z.infer<typeof c.phase7TextbookCatalogItem>[] = [];
    for (const e of exRows) {
      items.push({
        id: `tb:${e.id}`,
        kind: "textbook_exercise",
        title: e.title,
        skill: e.skill,
        academicRelevance: e.academic_relevance,
        learningObjective: e.learning_objective,
        topic: e.topic,
        estimatedMinutes: e.estimated_minutes,
        cefrLevel: e.cefr_level,
        prerequisites: e.prerequisites ?? [],
        bookId: e.book_id,
        unitKey: e.unit_key,
        exerciseId: e.id,
        courseId: null,
        pageStart: e.page_start,
        available: true,
        practiceReady: true,
        interactiveMode: e.interactive_mode,
        href: `/textbooks/${e.book_id}/exercises/${e.id}`,
      });
    }

    let grammarLessons = 0;
    let vocabularyLessons = 0;
    let pronunciationActivities = 0;

    for (const row of courseRows) {
      const b = row.body;
      const isGrammar = b.id === "academic-grammar";
      const isVocab = b.id === "academic-vocabulary";
      const isPron = b.id === "academic-pronunciation";
      for (const u of b.units) {
        for (const l of u.lessons) {
          if (isGrammar) grammarLessons++;
          if (isVocab) vocabularyLessons++;
          if (isPron) pronunciationActivities += l.activities.length;

          const primarySkill = isGrammar
            ? "grammar"
            : isVocab
              ? "vocabulary"
              : isPron
                ? "pronunciation"
                : l.activities[0]?.skill ?? "reading";
          const kind = isGrammar
            ? "grammar_lesson"
            : isVocab
              ? "vocabulary_lesson"
              : isPron
                ? "pronunciation_activity"
                : "course_lesson";

          items.push({
            id: `course:${b.id}:v${row.version}:${l.id}`,
            kind,
            title: `${b.title} · ${l.title}`,
            skill: primarySkill,
            academicRelevance: b.id === "foundation" ? "general_foundation" : "academic_specific",
            learningObjective: `${u.title}: ${l.title}`,
            topic: u.title,
            estimatedMinutes: Math.max(8, Math.round(b.minutes / Math.max(1, b.units.reduce((n, x) => n + x.lessons.length, 0)))),
            cefrLevel: null,
            prerequisites: b.prerequisites ?? [],
            bookId: null,
            unitKey: u.id,
            exerciseId: null,
            courseId: b.id,
            pageStart: null,
            available: true,
            practiceReady: true,
            interactiveMode: isPron ? "pronunciation_self_review" : "objective",
            href: `/courses/${b.id}?version=${row.version}`,
          });
        }
      }
    }

    return {
      version: "phase9.5-catalog-v1",
      academicDirection: "academic_focused" as const,
      counts: {
        textbookExercises: exRows.length,
        grammarLessons,
        vocabularyLessons,
        pronunciationActivities,
        total: items.length,
      },
      items,
    };
  },
);
