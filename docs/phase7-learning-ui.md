# Phase 7 — Learning UI

Follows `DESIGN.md` (Passport identity, Manrope, skill inks, periwinkle only for AI). Operate mode:
restrained, scannable, one primary action per view. The exam-style practice frames are unchanged.

## Routes (`apps/web/app/(learning)/learning/`)

| Path | Content |
|---|---|
| `/learning` | Today, unfinished from earlier, the rest of the week; aside: constraints, what the plan leans on (weight bars, labelled "not scores"), suggested resource, Add something, What changed |
| `/learning/roadmap` | Stages A–E timeline with checklist; starting resource and alternatives; Your evidence by skill; recurring patterns |
| `/learning/diagnostic` | Optional checks per skill (start / continue / count recent work instead); results as raw counts; AI ESTIMATE panel; limitations |
| `/learning/review` | Weekly review with previous/next week |
| `/learning/readiness` | Evidence steps per skill, gaps, consistency, official result, AI estimates labelled |
| `/learning/settings` | All profile sections, sticky Save, only changed fields sent |
| `/learning/setup` | Optional five-step onboarding; every step skippable; "Not now" leaves |

Navigation: "Study plan" is the first entry under **You** in the shell. The Overview's next-entry
visa follows today's plan when one exists (with a "See today's plan" link) and a "Today's plan"
panel sits beside the question bank; the set-up invite appears only while onboarding is not started
or in progress.

## Components (`apps/web/components/learning/`)

* `ActivityRow` — skill ShelfMark, title, detail line, minutes / test timing / AI feedback optional,
  "Why this?" disclosure (reason + evidence links), state tag, one action button (filled only for the
  plan's single next activity) and a "More" panel (Mark done for manual kinds, Move to next study day,
  Suggest another, Skip, Reschedule; Restore when skipped).
* `ProfileForm` — setup and settings modes, five sections.
* `LearningNav` — tab navigation (`nav[aria-label="Study plan"]`).
* Data hooks in `apps/web/lib/learning.ts` (TanStack Query; mutations invalidate `learning` and `me`).

## States

Loading uses `RowsSkeleton`; errors use `Failure` with retry; no plan shows an `Empty` illustration
with "Set up a plan" and "Build one from what I have done"; rest days say "Rest day · nothing
required"; paused plans show a notice and Resume.

## Accessibility and responsive behaviour

* axe (WCAG 2.0/2.1/2.2 A and AA) clean on all seven learning pages plus Overview, light and dark,
  with a disclosure and options panel open (`e2e-phase7/a11y.spec.ts`).
* 44 px targets; visible focus; disclosures use `aria-expanded`/`aria-controls`; status changes are
  announced; nothing relies on colour alone (tags carry text).
* Reviewed at 1440, 820 and 390 px, light/dark, reduced motion and 200 % text
  (`reports/phase7-design-review.md`).
