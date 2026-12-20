# Phase 7 — Roadmap and planning

## Roadmap

Five stages, **A Orientation and foundations → B Skill development → C Targeted practice → D Exam
preparation → E Consolidation**, chosen by the rules in `phase7-recommendation-engine.md`. Each stage
lists what it is for and a short checklist of evidence-based milestones ("Reading practised",
"A guided course in progress or finished"). Stages move both ways as evidence changes; the page
states that none of them predicts a score.

## Plans

`learning_plans` holds one plan per learner (version, paused flag, current state).
`learning_activities` holds the items for a rolling 7-day window. Each item has `kind`, `day`,
`minutes`, `required`, `mode` (`scored` · `guided` · `review` · `reference` · `ai_optional`; timed practice is flagged in `ref.timed`),
`status`, `origin` (`engine` · `learner`), a reason and evidence links, and the practice id once
started.

### Learner actions (`POST /learning/activities/:id`)

| Action | Effect |
|---|---|
| start | Starts the real activity (practice, review, lesson, reader) and links it; returns the URL |
| complete | Manual kinds only (reading in a book, feedback read-back); scored items complete from their own records |
| start (again) | On an item already in progress, continues the linked practice |
| skip / restore | Hides from today with no penalty; restore puts it back |
| defer | Moves to the next study day |
| replace | Suggests another activity of the same kind (`single()`) |
| reschedule | Moves to a chosen date inside the window |

`POST /learning/activities` adds an activity the learner chooses. Learner-added and edited items
are never removed by a rebuild.

### Revisions

Every rebuild writes `learning_plan_revisions` with the trigger (created, profile change, manual
rebuild, new evidence, new week, resumed) and the changes in plain words. Shown on the Today page
under "What changed".

### Pausing

A paused plan is left exactly as it is; resuming rebuilds future days.

## Weekly review

`GET /learning/review?start=YYYY-MM-DD` — computed from records for one week: days studied,
practice sessions per skill with raw counts, planned activities done, vocabulary reviews, Workbook
exercises, what stood out (question types going well / to work on, with counts) and the focus for
next week. No streaks, no "missed days" counts, no scores.

## Readiness

`GET /learning/readiness` — days to the exam (if any), consistency over the last 4 weeks, deck
state, the official result the learner entered, per-skill evidence steps (none → practised →
evidence → settled), gaps, and any AI estimates labelled as such. It states that it does not
predict a result and shows no probabilities.
