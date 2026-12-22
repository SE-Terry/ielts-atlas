# Phase 7 — AI feedback integration

Phase 7 **consumes** validated Writing and Speaking reports that already exist in `assessment_jobs`
(status completed / completed_with_uncertainty / partially_completed, with a result). It never
creates assessment jobs, never re-sends a report to a provider, and never loads a local model.

## What is read

* Criterion bands (AI estimates) and annotation categories from each report.
* Whether audio was actually assessed (`heardAudio`) — only then can Pronunciation become evidence.
* The report's own priorities (first one shown as the detail of a read-back item).

## How it is used

1. **Evidence** — criteria become competencies (`phase7-learning-evidence.md`); a criterion is a
   relative weakness only if it is ≥ 1 band below the report's other criteria in more than one report.
2. **Read-back** — a new report creates a "Read your writing feedback and note one change to try"
   item on today's plan (10 min, reference mode) linking to `/assessments/:id`. Completing it
   marks the report reviewed; no AI call is made.
3. **Remediation** — Writing practice picks the task that addresses the weak criterion
   (weak task coverage → a Task 2 prompt, when the day has room for 45 minutes) with a reason that cites the reports; Speaking remediation targets the
   weak criterion, never pronunciation from transcripts.
4. **Programme anchor** — the median of recent Writing task-band estimates, labelled as an AI
   estimate, when no official result exists.

## Optional AI on new practice

Writing and Speaking practice items are marked `ai_optional`: the learner may request feedback in
the existing flow, which keeps its consent, budget and "Estimated assessment time: 10–25 minutes"
wording. The planner never requests it.

## Tests

`apps/api/test/learning-http.test.ts` scenarios D and E insert scripted report rows directly
(no provider), then assert: Writing remediation appears with the right reason code; the number of
`assessment_jobs` rows is unchanged by planning; the read-back item completes; Speaking
pronunciation stays "not enough evidence" with a note mentioning the transcript.
