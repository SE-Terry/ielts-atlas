# Phase 8 and Phase 9 integration handoff

Branch `integration/phase8-phase9-academic-release`, from `5468457` (examinations) and `39b52fd`
(catalogue, textbooks, courses). Both source branches and worktrees are unchanged. The merged tree
contains `main` (`b4c2bbe`), so it can be fast-forwarded. Release steps are in the
[release plan](phase8-phase9-unified-release-plan.md).

## Merge

One file conflicted: `apps/api/src/learning/store.ts`. Both sides were kept: Phase 9's ranking by visual
type and wider candidates, and Phase 8's Academic default. Learners on General Training keep it.

| Question | Decision |
|---|---|
| Is this material educationally ready? | `academicReadiness(v)`, one definition for planner and portal |
| Can it be used in an exam? | The Phase 8 engine: readiness, then the owner's approval of that exact revision |
| What was verified? | New table `exam_evidence`. Evidence is shown next to the decision and is never an approval |

## Added during integration

* **Evidence and batch approval.** `scripts/exam-evidence-import.ts` loads a private reviewed manifest.
  The portal shows source, revision, checks, limitations and state, and approves an exact named set once.
* **Capacity before expensive work.** The exam catalogue shows assessments left in 24 hours, the expected
  wait and whether the cloud budget is nearly used. A mock that needs more than the allowance asks first.
* **Unfinished assessments.** The overall estimate says what did not finish. A retry repeats only the failed part.
* **Curated Speaking scenarios.** Labelled as assembled by IELTS Atlas, not as historical IELTS sets.
* **Tutor safeguards.** No tutor during a section under test conditions, and it never quotes answers,
  transcripts or marked samples for work the learner has not submitted.
* **Publisher guard.** The live database is refused unless the owner's approved version is given.

## Defects found and fixed

| Defect | Fix |
|---|---|
| Tutor search could return textbook answers and marked samples | Protected records are excluded per learner |
| One Cambridge 19 Listening answer was marked too loosely | Scoring corrected, with a test |
| HTTP test failed at times with `ECONNRESET` | The test blocked its own server with a synchronous child process. It is asynchronous now; assertions unchanged |
| Three suites were skipped because their containers did not exist | `scripts/release-tests.sh` runs them on isolated databases |
| "Recording is off" flashed while settings loaded | Shown only once the setting is known |

## Running the checks

| Command | Covers |
|---|---|
| `scripts/release-tests.sh [api ai admin learning exams python]` | API, AI pipeline, admin, planner, exams, Python |
| `scripts/exam-key-check.ts` | Every published answer against the reviewed digest |
| `scripts/retrieval-guard-check.ts` | Protected, local-only and General Training text never leaves search |
| `scripts/textbook-intelligence-verify.mjs` | Textbook access, drafts, scoring, withdrawal |
| `playwright.phase8.config.ts`, `playwright.release.config.ts` | Exams with synthetic material; the real catalogue |

Everything uses isolated databases, loopback ports, synthetic learners and scripted AI.

## For the next change

* A new catalogue version needs a new evidence manifest. Unchanged components keep their approval,
  because approvals follow the content digest, not the version.
* Update `config/reviewed-key-digests.json` only after comparing the answers with the source.
* Cambridge 19 Listening parts are for practice: they are separate parts, not one complete test.
* Migration numbers 082–099 and 101–109 stay free.
