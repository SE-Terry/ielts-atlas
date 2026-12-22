# Phase 7 — Learning profile

Stored in `learning_profiles` (one row per learner, `owner` → `"user"` on delete cascade). Module,
target band, exam date, preferred skills and timezone stay in the existing `profiles.preferences`
so they are not duplicated; the API merges both into `L.LearningProfile`.

## Fields

| Field | Values | Used for |
|---|---|---|
| `objective` | `exam` · `proficiency` · `general` | stage D/E only with an exam; general lightens Writing weight |
| `level` | `starting` · `building` · `confident` · `advanced` · `unsure` · null | self-description; a programme anchor only, never shown as a band |
| `official` | `{ overall, date?, reading?, listening?, writing?, speaking? }` or null | strongest anchor; entered by the learner, never inferred |
| `skillTargets` | per-skill target bands | +0.25 priority weight |
| `examPlan` | `booked` · `planned` · `none` | whether an exam date is meaningful |
| `days` | ISO weekdays 1–7 (empty = every day) | study days |
| `minutes` | 10–240 per study day | daily budget; required work never exceeds it |
| `sessionMinutes` | optional cap for one sitting | caps textbook blocks |
| `unavailable` | dates | treated as rest days |
| `style` | `mixed` · `textbook` · `practice` | guided strand on/off, textbook required or optional |
| `emphasis` | `balanced` · `vocabulary` · `focus` | vocabulary weight; `focus` = only the focus skills are required |
| `focus` | skills the learner asked to focus on | +1 weight, reason says "You asked to focus on …" |
| `series` | `auto` · `mindset` · `complete` · `atlas` | book series preference |
| `startingResource` | chosen book/course, or null for "Let Atlas suggest" | overrides the recommendation |
| `onboarding` | `{ status: not_started · in_progress · skipped · completed, step }` | invite shown only while not started/in progress |

All fields are optional. "I am not sure" is a first-class answer. Onboarding can be skipped at any
step ("Skip this step", "Not now") and the rest of the app works without it.

## Changes and revisions

`PUT /learning/profile` saves only changed fields (the settings form sends a diff). When a
*material* field changes (`MATERIAL` in `store.ts`: module, target, exam, objective, level, official,
days, minutes, unavailable, style, emphasis, focus, series, startingResource) the plan's future,
untouched days are rebuilt and a revision is recorded in plain words, e.g.
"Study time changed from 30 to 45 minutes a day." Completed, in-progress and learner-edited
activities are kept.

## Privacy

The profile is visible only to its owner. It holds no free text other than an optional short
reason on manual rebuilds (≤ 200 chars). Deleting the account deletes the profile, plan, revisions,
activities and diagnostics (cascade).
