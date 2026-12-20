# Phase 7 — Learning evidence

`apps/api/src/learning/evidence.ts` turns a learner's own records into **competencies** with a
state, a confidence, a plain-language note and links to the records behind it. It is recomputed on
each request; nothing is copied into Phase 7 tables except the competency *states* stored with a
plan, used to describe what changed between revisions.

## Sources

| Source | Competencies | Window |
|---|---|---|
| Reading/Listening answers (first attempts only) | by question type: headings, verification (T/F/NG, Y/N/NG), matching, completion, short answer, choice, labelling | 120 days |
| Writing AI reports | Task coverage, Coherence and Cohesion, Lexical Resource, Grammatical Range and Accuracy | 180 days |
| Speaking AI reports | Fluency and Coherence, Lexical Resource, Grammatical Range and Accuracy, Pronunciation (only from assessed audio) | 180 days |
| Vocabulary reviews (FSRS log) | Vocabulary retention (grade > 1 = recalled) | 60 days |
| Workbook first attempts | Word choice and word forms; Grammar and sentence accuracy | all |

## States and thresholds (`THRESHOLDS`)

| State | Objective question types | Workbook | Vocabulary recall |
|---|---|---|---|
| `insufficient` | < 8 first-attempt items **or** < 2 sessions | < 5 items | < 20 reviews |
| `strength` | accuracy ≥ 80 % | ≥ 80 % | ≥ 85 % |
| `needs_work` | accuracy < 60 % | < 60 % | < 70 % |
| `developing` | otherwise | otherwise | otherwise |

Confidence: `low` at the minimum, `moderate` above it, `high` at ≥ 20 items across ≥ 3 sessions.

AI criteria: a criterion is `needs_work` only when it sits **≥ 1 band below the median of the
report's other criteria** in more than one report (a relative weakness inside the learner's own
reports, never an absolute judgement), and is always labelled as coming from AI estimates.

**Recurring patterns** are listed only when seen in at least 2 separate sources (and ≥ 3 wrong
answers for question types).

## What evidence never does

* Treat one incorrect response, or one report, as a persistent weakness.
* Combine objective accuracy, Workbook scores and AI estimates into an overall band.
* Turn CEFR-tagged vocabulary recall into a CEFR level.
* Judge pronunciation from transcript text.
* Say a learner is weak somewhere without the records to show it — `insufficient` reads
  "Not enough evidence yet" and says what is missing.

## Display

The Roadmap's "Your evidence" section shows each competency with its state, the raw counts
("0 of 4 first-attempt answers correct across 1 session: too few to judge yet") and links to the
practices or reports behind it. AI-derived values use periwinkle and the **AI ESTIMATE** label.
