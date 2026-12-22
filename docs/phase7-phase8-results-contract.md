# Phase 7 ↔ Phase 8 results contract

For the next phase (learner-created content). Phase 8 has not been started.

## How results reach the plan

Evidence is derived when read; nothing is copied into `learning_*` tables. Record results where they belong:

| Learner work | Record | Effect |
|---|---|---|
| Vocabulary, including personal words | `cards`, `reviews` | due-review items and retention evidence, no planner change |
| Reading or Listening practice | `practices`, `selections`, `submissions` | question-type evidence from first attempts |
| Writing or Speaking AI feedback | `assessment_jobs` | criterion estimates, kept apart from exercise scores |
| Workbook exercises | `wb_sessions`, `wb_attempts` | language evidence |

## Rules

* Learner-authored questions must not feed skill evidence as if they were reviewed material. Mark their
  origin and exclude them from `loadEvidence`, or give them a separate, labelled dimension.
* A new kind of plan item needs a new activity kind in `packages/contracts/learning.ts`, an `href`, and a
  completion rule. Do not reuse an existing kind with a different meaning.
* Every query filters by the session's owner. Personal content is private by default.
* Reason codes are stable identifiers. Add new ones; do not rename existing ones.
* Loading a page or building a plan never calls an AI provider.
* Use migration 081 or later.
