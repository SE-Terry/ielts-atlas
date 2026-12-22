# Phase 10 integration handoff

State after the Academic release of 2026-12-22 (application `c00079c`, catalogue `2e8798d6…`). Phase 10 has not started.
This page says what an AI examiner and tutor can build on, and what is not true yet.

## Interfaces to build on

| Need | Where | Notes |
|---|---|---|
| Model providers | `packages/ai/types.ts` (`AIProvider`, `GenerateRequest`, `Capabilities`) | Gemini and the local model behind one interface. Declare a capability; do not test for a provider name |
| Paid calls | `metered()` in `packages/ai/gateway.ts`, `reserve()`/`settle()` in `packages/ai/budget.ts` | Every paid call reserves its cost first. Do not call a provider around this |
| Assessment jobs | `packages/ai/assessment/service.ts`, `packages/ai/queue.ts` | Separate review, cross-review and consolidation steps, each retried alone |
| Retrieval | `searchProfile()`, `rubricChunks()`, `search()` in `packages/ai/retrieval.ts` | Pass `external: true` for anything that leaves the machine |
| Exam results | `packages/contracts/exams.ts` (`examDetail`, `examResults`, `examCapacity`), `apps/api/src/exams/results.ts` | Results arrive per component. A partial result is normal, not an error |
| Approval evidence | tables `exam_evidence` and `exam_certifications` | Evidence is a proposal. Only the owner approves, and an approval names one exact revision |
| Textbook retrieval | `apps/api/src/textbook-intelligence.ts`, tables `wb_textbook_units`, `wb_textbook_exercises`, `wb_audio_alignments` | Answer specifications stay on the server until a learner has tried the exercise |

## Baseline: one real mock

One run on 2026-12-22 with a synthetic learner, original texts and synthetic speech. It is one sample with one cold start, not a distribution.

| Measure | Result |
|---|---|
| Two Writing and three Speaking assessments | 54 minutes in total |
| Writing, from request to report | 40 and 44 minutes, queued together and including a cold model start |
| Speaking, from request to report | 6 to 8 minutes each |
| Cloud | 9 requests, 10 to 23 seconds each, USD 0.31 |
| Local model | 13 requests, median 8.8 tokens a second. 6 of 13 replies needed repair |
| Estimates shown to learners | Writing 10–25 minutes, Speaking 5–15, full mock 35–95 |

The estimates can be exceeded when the queue is busy: the local model handles one request at a time. The cheapest gain is fewer
over-long fields in the local model's first reply; each repair costs one to five minutes.

## Academic coverage

71 Reading sections, 55 of them Academic, and 28 Listening sections. 14 complete Academic Reading papers and 4 complete
Cambridge 21 Listening tests are proposed for test conditions, with 30 Task 1 tasks, 27 Task 2 tasks and 38 Speaking scenarios.
**None is approved until the owner approves it.** The four Cambridge 19 Listening tests are for practice only, Cambridge 20 is
withheld because it has no answer key, and Listening tests mixed from different recordings are switched off.

## Source eligibility and privacy

* `ai_source_policy` decides what may leave the machine. A source with no entry is local only. Keep that default.
* 405 of 22,709 search passages are local only. Commercial books, recordings, transcripts and keys must stay local.
* An active exam must never send its key, transcript or model answer to a learner or a cloud provider.
* A tutor answer written locally can be part of the chat history that is sent to the cloud, if the learner allows cloud use later.
  Decide whether Phase 10 should mark such messages as local only.

## Writing: what the reviewers can and cannot see

* The local reviewer never sees the Task 1 picture.
* The cloud reviewer sees it only when its source is cloud eligible. The original Atlas maps and processes have no policy entry, so
  today **neither** reviewer sees them, although the project owns them.
* Reports say so: the reviewer is told not to judge figures and to list that part of Task Achievement as not checked.
* The page "How AI estimates work" mentions only the local model. It should say that the cloud reviewer may also not see the picture.

Work for Phase 10, in this order:

1. Owner decision: make original Atlas visuals (`atlas-academic`) cloud eligible. Do not widen the policy for any other source.
2. Choose per task, from the source policy, which reviewer gets the picture. Show the learner which reviewer saw it.
3. Give both reviewers a verified text description or data table of the visual, so that the local model can check facts too. The
   catalogue does not store one today; it has to be written and checked for each visual.
4. Until then, treat Task Achievement for Task 1 as language and structure only.
5. Correct the wording on the methodology page.

## Calibration

* Overall Writing bands were compared with examiner-marked scripts; see [assessment calibration](assessment-calibration.md). There are
  no examiner marks per criterion.
* Speaking has no marked sample at all. Pronunciation comes from one cloud reviewer. Do not present it as a validated band.
* The local reviewer is more lenient than the cloud reviewer when an essay misses the question (Task Response 6 against 2 in the
  baseline run). Keep showing the disagreement; do not average it away.

## Where an examiner and tutor can connect

* After a report: turn each criterion's weakest evidence into a study-plan activity (`POST learning/activities`).
* Textbook exercises: explain a wrong answer after an attempt, with the unit page and recording as the source.
* Speaking scenarios: a live examiner can follow the three-part structure that is already stored for each scenario.
* Results: explain a partial or disputed result in plain words.

## Small things to correct

* The exam page counts the four practice-only Cambridge 19 tests as "waiting for approval" (8 instead of 4 Listening tests).
* Spending outside production, such as a benchmark, has no place in the ledger, so the production total does not include it.

## Limits for Phase 11

* One machine runs the site, the database, the local model, speech recognition and the camera system. One local request at a time.
* The first local request after a cold start takes more than six minutes.
* Backups are on the same machine. Losing it would lose the data and every backup.
* Limits stay at USD 2 a day, USD 20 a month and six assessments per learner per day until the owner changes them.
