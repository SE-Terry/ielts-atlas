# Phase 10 integration handoff

> Written before Phase 10. Since 2026-12-23 production runs `f22c944` with 20 migrations and 23,817 search rows, the companion on for every active learner: see [AI features](ai-capabilities.md). The rest describes the state before.

Phase 10 had not started. Its work is planned for separate worktrees that all begin at the same verified `main`. This page says what an AI examiner and tutor can build on, and what is not true yet.

## Production baseline, 2026-12-22

| Item | Value |
|---|---|
| Application | `a568f82` (Phase 9.12.1), all five services from one release directory. `main` adds only this page and test-script cleanup |
| Previous release | `c00079c`, kept for rollback. Same database and catalogue, so only the release link changes |
| Catalogue | `2e8798d663f5e8601f383a3031a9fe6b993f7d20243bb92c4a94b1b4cfc28e85` |
| Database | 18 migrations, the newest is `110`. 9.12.1 adds none |
| Models | `gemini-4-hydrogen` in the cloud; `qwen4-35b-a3b` locally with 16k context, and 64k when a prompt needs it; Whisper `small.en` for speech |
| Limits | USD 2 a day, USD 20 a month, six assessments per learner per day |
| Test template | `atlas_p9_catalogue` in the test container: this catalogue and all 18 migrations, no accounts. `scripts/phase8-preview.sh` clones it |
| Access | Learner site public by invitation, registration off. Administration on the tailnet only |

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

## Examination readiness and coverage

| Published Listening tests | Number | State |
|---|---|---|
| Cambridge 21, Tests 1–4 | 4 | Proposed. Checked by software; the owner should listen once before approving |
| Cambridge 19, Tests 1–4 | 4 | Practice only: some recordings end too early for test conditions |
| Cambridge 20 | 0 | Withheld and not published: there is no answer key |

| Proposed for test conditions | Number | Approved by the owner |
|---|---|---|
| Academic Reading papers | 14 | 0 |
| Listening tests | 4 | 0 |
| Writing Task 1 / Task 2 | 30 / 27 | 0 |
| Speaking scenarios | 38 | 0 |
| **Total** | **113** | **0** |

Until the owner approves, no exam under test conditions can be started. Practice exams are open. Listening tests mixed from different
recordings are switched off. `exam_evidence` holds the recommendation for one exact revision; `exam_certifications` holds approvals. The
portal shows each component in one place only: approved, proposed, practice only or withheld.

For practice there are 55 Academic Reading sections (71 with General Training), 28 Listening sections, 43 original Task 1 visuals, 70 textbook
units, 72 exercises checked by the server, 277 recordings linked to a verified page (of 402) and 12,277 vocabulary entries.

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
* The cloud reviewer gets the picture for six Academic tasks from the official IELTS and IDP samples, and for no other Task 1 task.
* The page "How AI estimates work" and the consent text say this since 9.12.1.
* The note in a report depends on the models following their instruction. `usage.sawVisual` records who received the picture, but the report
  does not use it yet, and the cross-review and consolidation prompts do not repeat the instruction.

Work for Phase 10, in this order:

1. Owner decision: make original Atlas visuals (`atlas-academic`) cloud eligible. Do not widen the policy for any other source.
2. Choose per task, from the source policy, which reviewer gets the picture. Show the learner which reviewer saw it.
3. Give both reviewers a verified text description or data table of the visual, so that the local model can check facts too. The
   catalogue does not store one today; it has to be written and checked for each visual.
4. Until then, treat Task Achievement for Task 1 as language and structure only.
5. Add a fixed note to every Task 1 report, taken from `usage.sawVisual` and not from the model's own words.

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

## Requirement: spending outside the learner ledger

| December 2026, until the 22nd | USD |
|---|---|
| Production ledger (`ai_usage`) | 0.134474 |
| Isolated benchmark, not in that ledger | 0.310704 |
| Total | 0.445178 of 20.00 |

`ai_usage` is written only by the code that makes a call. There is no supported way to add a benchmark or another operational cost, so production
believes it has more budget left than it has. Phase 10 needs one before it runs any paid evaluation:

* An owner-only entry for operational or external spending: date, provider, amount, purpose, evidence, who entered it. Never a learner, a job or an invented call.
* It counts toward the same daily and monthly limits, under the same lock as `reserve()`.
* The portal shows it apart from learner work, and corrections are new entries with an audit record.
* The recorded total can be compared with the provider's bill each month.

Do not write such rows by hand before this exists. The limits stay at USD 2 a day and USD 20 a month.

## Checks still open

* Recording a Speaking answer on an iPhone was never tested on a device. Treat it as experimental.
* Nobody has used the site or the exam workspace with a screen reader. Automatic accessibility checks pass.
* No full mock has been taken by a person on the production site, on a phone or a computer.

## Limits for Phase 11

* One machine runs the site, the database, the local model, speech recognition and the camera system. One local request at a time.
* The first local request after a cold start takes more than six minutes.
* The public address sometimes does not answer for a few seconds, while the local site does. Four such moments of 2 to 11 seconds were
  recorded on 2026-12-22, one of them before the release. The cause is not known. Logs and timings are kept privately with the release. Investigate
  the path through Vercel and Funnel before changing the application.
* Copies of production data for rehearsals were removed on 2026-12-22. Start tests from `atlas_p9_catalogue` and delete any new copy the same day.
* Backups are on the same machine. Losing it would lose the data and every backup.
* Limits stay at USD 2 a day, USD 20 a month and six assessments per learner per day until the owner changes them.
