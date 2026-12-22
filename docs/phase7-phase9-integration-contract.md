# Phase 7 ↔ Phase 9 contract

For the Phase 9 resource-intelligence work (`feat/phase9-resource-intelligence`).

## Baseline

Rebase or merge onto `main` after the Phase 7.1 release. `feat/phase9-open-graph` is already included.

## What the planner reads

| Source | Used for |
|---|---|
| `sections`, `blocks`, `items`, `papers`, `prompts`, `canonical` (active catalogue version) | practice candidates |
| `wb_courses.body` (latest published version) | course lessons |
| `wb_books.metadata`, `wb_resources.published`, `wb_resources.metadata` (`id`, `category`, `pages`, `sections`) | book suggestions, unit starts, audio availability |

`sections` maps a page number to a unit label. The planner opens those pages directly, so publish an
entry only when it has been reviewed.

## Rules

* New resources become eligible by being published through the existing flow. Do not write to `learning_*` tables.
* Keep `published` false for anything unreviewed; the planner has no other gate.
* Do not change the meaning of these metadata keys. Add new keys (objectives, difficulty, skills)
  beside them. The planner ignores unknown keys until it is taught to use them.
* Ids that learners have used must stay resolvable: plans store resource, course and practice ids.
* Migrations: 072–079 are free, but production has already applied 080. The runner applies any missing
  file, so a lower number still runs, but on a fresh database it runs *before* 080. Prefer 081 or
  later (Phase 8 needs numbers too, so agree on ranges first). Never edit 080.
* Public metadata stays generic: no resource titles, pages or learner data in Open Graph tags.
