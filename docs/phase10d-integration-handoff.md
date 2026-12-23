# Phase 10D integration handoff

One local release candidate that joins the learning companion (10A), the shared AI gateway (10B), the educational package (10C) and the recovered chart
data (10C.1). **Not pushed, not merged, not deployed.** Release steps: [Phase 10E plan](phase10-release-plan.md).

## How the parts meet

| Question | One answer in the code |
|---|---|
| Which model may answer? | `decide()` in `packages/ai/routing.ts`; consent, budget and local-only rules are inside |
| May this still be sent? | `authorize` in `apps/api/src/companion/engine.ts` runs before every request, including repairs, and again before the answer is stored |
| Which passages may this learner see? | `educationGate()` in `packages/ai/education-scope.ts`, used by keyword search, vector search, direct requests, notes and dispatch |
| Which records are still unanswered? | `packages/ai/protected-records.ts`: a marked submission of the same version, and no open exam |
| Who pays, and how much? | `metered()` and `packages/ai/budget.ts`; tutor, examiner, assessment and operational costs share one total |
| Who goes first on the local model? | assessments. A tutor question waits up to 15 minutes and says so |

There is one ask path, and the four adapters of 10A are gone. With `COMPANION_ENABLED` off the learner has the released tutor page and prompt, with these
differences, all of them stricter:

* The tutor is closed from the moment an exam under test conditions is prepared until it ends, not only during a section. Earlier conversations are closed too.
* A conversation answered by the model here stays here, also after the learner allows Gemini.
* Gemini gets one line about the learner (module, target, date, language), not a summary of their reports, and none of their earlier questions. The page therefore offers
  general questions when Gemini answers; to discuss a report, open it and choose "Ask the tutor".
* The last 4 turns are sent, shortened to 800 characters each.

## The gate for `p10c:` rows

A row opens only if all of these hold at that moment: the package on disk matches its pinned fingerprint and the published catalogue; the row is
one of its 1,106 grants and its text is unchanged; the account is active, Academic, and has no open exam under test conditions; the row's own condition is met; it is not
held out; its source is not withdrawn; and for Gemini, the source allows it and the learner agreed. If anything is missing the answer is no.

| Kind | Opens when |
|---|---|
| Reading and Listening explanations | the learner's own marked attempt of that version |
| Textbook exercises | the learner tried the exercise |
| Writing, speaking, grammar and vocabulary guidance, patterns | any active Academic learner; local only |
| Two notes that tell the server how to run an interview | never shown |

A note marked `restricted_exam_key` follows the first row. The app already shows those answers in the learner's own results; the note adds the reason.

## Positions in a text

Reading: 149 exact sentences (107 as delivered, 42 corrected), 301 paraphrases marked as approximate, 113 known only to the section, 52 where the text gives no answer.
Listening: 167 exact and 92 approximate parts of the transcript, 105 known only to the section. No recording time exists, so none is shown.

770 of the notes contain a verbatim excerpt; 761 are quoted to learners. The other nine are known only to the section, so their excerpt is withheld.

## Task 1 data

* **V1**: 43 verified descriptions of original maps and processes. The local reviewer gets the data while `AI_PRACTICE_VISUAL_LOCAL_ENABLED` is on (since `5bebf93`; before, publishing was enough). Gemini gets neither picture nor data.
* **V2**: 1,014 recovered charts, 9 of them disputed. All are delivered as staged and nothing is imported. To use one, the owner switches on `AI_PRACTICE_VISUAL_LOCAL_ENABLED`
  *and* publishes its source as `local`. The disputed nine cannot get that value. Only the figures of the 52 charts written by Atlas can also be opened for Gemini, with a named
  approver, `AI_ATLAS_VISUAL_CLOUD_ENABLED` and the learner's consent; World Bank and Gapminder data never. No V2 picture is ever sent.
* If only one reviewer had the visual or its data, the report shows all its corrections of the content and none of the other's guesses (`buildReport` in
  `packages/ai/assessment/writing.ts`). The merging model does not decide this.
* Two-unit charts state the unit of each axis and warn against comparing across them. A missing value is given as missing, not as zero.

## Commands

| Purpose | Command |
|---|---|
| All suites | `scripts/release-tests.sh` (lanes: api ai admin learning exams companion python) |
| Publish in isolation, twice for idempotence | `scripts/phase10d-publish.ts --database <atlas_test_…> --charts <source>=<state>,… [--check] [--report file]` |
| Every row for every kind of learner | `scripts/phase10d-retrieval-sweep.ts rows`, then `ranked` (`SHARD=1/3`) |
| AGY's two guard checks on the combined code | `scripts/retrieval-guard-check.ts`, `scripts/phase10c-security-check.ts` |
| Positions and prompts | `scripts/phase10d-excerpts.ts`, `scripts/phase10d-visual-prompts.ts` |
| Release, rollback and forward again | `RELEASED_BUILD=<release directory> scripts/phase10d-rehearsal.sh` |
| Preview with the real package | `scripts/phase10a-preview.sh db | build | serve` on loopback |

The private inputs are named by variables: `EDUCATION_PACKAGE_ROOT`, `EDUCATION_OFFSETS_FILE`, `PHASE10_VISUALS_V1`, `PHASE10C1_PACKAGE_ROOT`.
`EDUCATION_TEST_PIN` lets a test use a synthetic package. It works only with scripted providers and an isolated test database.

## Two branches with the same application

`integration/phase10-unified-ai` keeps the full history of all contributors and must stay local: its history contains private reports, and the generators of the
educational package contain its text. `release/phase10-ai-companion` starts from `main` and has the same `apps/` and `packages/`, without those files. Only this one is meant to be published.
Tools named in the older documents (`scripts/phase10c/`, `scripts/phase10c-publish.ts`, `scripts/phase10c1/recover_visuals.py`) exist only on the local branches.

## Rollback

Go back only with `deploy/rollback.sh`. The earlier search does not know the gate, and the earlier tutor would send conversations to Gemini that must stay here. The script runs the privacy step
(`scripts/release-privacy.ts rollback`) before the earlier release starts, and `deploy/privacy-gate.mjs` lets systemd refuse that release until the step has succeeded. The step deletes the copied package
rows, rewrites stopped answers and marks the turns of conversations that stay here. Their text is still shown, in the colour of an error. It deletes no conversation. Before Phase 10 serves again, run
`scripts/release-privacy.ts forward` and publish. Rehearsed with the released build `a568f82`; details in [the release plan](phase10-release-plan.md).

## Checking the accuracy of the reviewers later

Known today, from the old Writing calibration (16 official answers, an older prompt): Gemini is 0.94 band off on average and 0.88 too low; the local model 0.73 and 0.67. No
automatic correction is made. Before any change of prompt, model or evaluator:

1. Choose the answers first and freeze them. The 20 Cambridge answers are only provisional: **none is accepted** until two people compare each with the printed page.
2. Keep them out of search, prompts and examples. `ai_holdout` does this for the 20 now.
3. Run both evaluators on the same answers, blind, once per reviewer. Commercial answers stay on the local model.
4. Report number, average error, direction of error, errors by band range, failed replies and quotations that are not in the answer.
5. Keep the earlier evaluator if the new one is worse on average by more than 0.1 band, or in any band range by more than 0.25, or fails more often. The evaluator version is stored with every report, so earlier reports stay readable.

There are no examiner scores by criterion and no marked Speaking recordings, so nothing can be said about those.

## Known limits

* Verified with scripted models only. Speed and quality of real answers are not measured.
* The app shows an answer when it is complete. It does not stream words.
* No study note was checked by a person.
* No test on a physical phone or iPhone. Recording there is untested.
* A catalogue publication while a Writing assessment is waiting can end that assessment with "references withdrawn". Publish when no assessment is waiting, as the release plan says.
* The examiner does not hear the learner, so its questions do not depend on the answers. Pronunciation is not judged from a transcript.
