# Phase 7 — Recommendation engine

`apps/api/src/learning/engine.ts` — pure and deterministic. Input: profile, evidence, eligible
question-bank candidates, courses, books, vocabulary schedule, open practice, existing reports,
locked activities and `today`. Output: stage, stages A–E, skill priorities, programme, constraints
and 7 days of items, each with a reason and evidence links.

## 1. Skill priorities

Each of Reading, Listening, Writing, Speaking and Vocabulary/grammar starts at weight 1:

| Condition | Change |
|---|---|
| A competency in the skill is `needs_work` | +1.5 × confidence (low 0.5, moderate 1, high 1.25) |
| No settled evidence in the skill | +0.5 (not for language) |
| All evidence is `strength` | −0.4 (kept in the mix) |
| Learner asked to focus on it | +1 |
| A per-skill target is set | +0.25 |
| Language: vocabulary emphasis / starting level | +1.25 / +0.75, then −0.5 overall |
| Not practised for more than 7 days | +0.5 |
| Objective "general", Writing | −0.25 |

Weights are floored at 0.25 so **no skill is starved**. A smooth weighted round-robin turns weights
into the order of skills across the week's study days, covering all four when preparing for an exam.

## 2. Stage (A–E)

| Stage | When |
|---|---|
| E Consolidation | exam within 10 days |
| D Exam preparation | exam within 42 days |
| C Targeted practice | at least one `needs_work` area with moderate or high confidence |
| A Orientation and foundations | self-described "starting", official overall < 4.5, or nothing known yet |
| B Skill development | otherwise |

Stages can move back as well as forward and none of them predicts a score.

## 3. One study day

In order, each only if it fits and is not already on the day:
1. Open practice to finish (today).
2. Due vocabulary reviews — the count comes from the FSRS schedule; the planner never moves a due date.
3. Workbook answers to correct (today).
4. Guided strand (style ≠ practice): next course lesson, starting a course, or a readable book.
5. The day's skill practice from the rotation; if it does not fit what remains of a short day, the
   next skill whose activity fits.
6. A second, targeted skill on alternate days when evidence shows a clear need.
7. Read back an unread AI report (no new AI call).
7b. Further rotation skills, one practice per skill per day, while they fit the remaining minutes.
8. An optional diagnostic once, while two or more skills have no evidence.

Then required items are fitted into the learner's minutes, minus any locked work already on that
day; anything that does not fit stays visible as **optional**. Rest days and unavailable dates carry
no required work; missed days carry no penalty and are not "made up".

### Weekly Writing and Speaking

After the days are filled, `weeklyCoverage()` makes sure each study week has at least one Writing and
one Speaking activity where time permits (reason code `coverage.weekly`). In order, it promotes an
optional item that fits, adds one that fits, or makes a repeated Reading, Listening, textbook or
course item optional to make room. Foundation learners get the short forms (Writing Task 1, Speaking
Part 1). If nothing fits, the task is listed as optional and the plan states why. It never exceeds
the learner's daily minutes, uses no randomness beyond the plan seed, and makes no AI call.

With emphasis `focus` ("Only my focus skills") other skills carry no required practice, and coverage
applies only to Writing or Speaking when they are in focus.

Practice selection (`choose`) prefers question types the evidence marks as needing work, avoids
items done recently and items already used in the week, and is seeded so results are stable.

## 4. Replanning

Rebuilds happen on profile changes, on "Rebuild upcoming days", on a new week and when the learner
asks to replace an item. Only future, untouched items are regenerated; completed, in-progress,
skipped (with reason), moved and manually added items are locked. Every rebuild writes a revision
with the changes in plain words.

## 5. Explanations

Every item carries `reason { code, text, personalized }` and `evidence[]` links. `personalized:false`
marks general guidance (no evidence yet), which the UI words accordingly.

## 6. Evaluation

`scripts/phase7-evaluate.ts` runs ten synthetic profiles (brief §57) against the isolated
development catalogue; see `reports/phase7-recommendation-evaluation.md`. This validates the
implementation's behaviour, not educational outcomes or any prediction.
