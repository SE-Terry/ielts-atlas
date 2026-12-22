# Phase 7 — Diagnostic methodology

Diagnostics are **optional** placement checks, one per skill, each showing its own estimated time.
They exist only to give the planner real evidence instead of general starting points. The Writing
check keeps the existing wording for optional AI feedback, including "Estimated assessment time:
10–25 minutes", and never submits an assessment on the learner's behalf.

## What a check is

| Skill | Content | Scoring | Output |
|---|---|---|---|
| Reading | One existing question-bank passage (a completed full paper may be reused) | existing deterministic marking | raw correct/total by question type |
| Listening | One existing recording exercise | existing deterministic marking | raw correct/total by question type |
| Writing | One existing Task 1 or Task 2 prompt | none unless the learner requests AI feedback through the normal flow | the response; AI estimate only if one exists |
| Speaking | One existing Part 1/2/3 question | none unless requested through the normal flow | the response; pronunciation only if audio was actually assessed |

No new questions, answer keys or official-looking tests are created. Each check starts an ordinary
practice session (`startPractice`) with `diagnostic: true`, so it opens in the same exam-style frame
and can be resumed. "Count recent work instead" lets a learner skip the check and use practice they
have already done.

## What is never done

* A small raw score is **never converted to a band.** Results are shown as counts by question type.
* Writing/Speaking AI estimates are labelled **AI ESTIMATE** with the calibration notice; they are
  not combined with objective counts into any overall figure.
* Pronunciation is not inferred from a transcript; without assessed audio it stays "not enough
  evidence" with a note that says why.
* One wrong answer is not called a weakness (see thresholds in `phase7-learning-evidence.md`).

## Limitations shown to the learner

Each result lists its own limitations (`LIMITS` in `diagnostics.ts`): one passage is not a test;
passages differ in difficulty; one response covers one task on one topic; AI estimates are not
official bands. These are rendered under "What this check cannot tell you".

## Validation

`reports/phase7-diagnostic-validation.md` lists the checks run: no band output for objective
checks, raw-count accuracy against seeded answers, reuse of completed papers, no AI job created by
starting or finishing a check, isolation between learners.
