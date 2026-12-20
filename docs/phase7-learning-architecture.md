# Phase 7 — Learning architecture

Phase 7 adds a personal study layer on top of the existing practice, Workbook, course, textbook,
vocabulary (FSRS) and AI-assessment features. It **reads** those records; it never changes them,
never locks them, and never calls an AI provider.

```
 learner records (existing tables, read-only)            learning_* tables (migration 080)
 ─────────────────────────────────────────────           ─────────────────────────────────
 practices / practice answers  ─┐                        learning_profiles      (one per learner)
 assessment_jobs (reports)     ─┤                        learning_plans         (one per learner)
 vocabulary review log (FSRS)  ─┼─► evidence.ts ──┐      learning_plan_revisions(what changed, why)
 workbook sessions / answers   ─┤   (pure)        │      learning_activities    (planned items + state)
 course enrolments, books      ─┘                 ▼      learning_diagnostics   (optional checks)
                                    programmes.ts + engine.ts (pure, deterministic)
                                                  │
                         store.ts (loads input, persists plan, revisions, activity state)
                                                  │
                     routes.ts  /api/v1/learning/*  (owner = Better Auth session only)
                                                  │
                     apps/web  /learning/*  + Overview "next entry" visa + Today's plan panel
```

## Modules

| File | Role | Side effects |
|---|---|---|
| `apps/api/src/learning/evidence.ts` | Competency model from raw records; thresholds in `THRESHOLDS` | none (pure) |
| `apps/api/src/learning/programmes.ts` | Starting book / course / practice recommendation | none (pure) |
| `apps/api/src/learning/engine.ts` | Priorities, rotation, stages A–E, 7-day plan, `single()` for add/replace | none (pure; no clock, `today` is input) |
| `apps/api/src/learning/store.ts` | Loads engine input from the database, persists plans and revisions | DB (learning_* only) |
| `apps/api/src/learning/diagnostics.ts` | Optional placement checks built from existing question-bank items | DB; starts ordinary practices |
| `apps/api/src/learning/review.ts` | Weekly review and readiness, computed from records | read-only |
| `apps/api/src/learning/routes.ts` | 11 routes under `/api/v1/learning` | — |
| `packages/contracts/learning.ts` | Zod contracts shared by API and web | — |

## Design rules that shape the code

* **Deterministic.** The same input gives the same plan (seeded by learner id + date). Tests assert this.
* **Read-only towards other features.** The FSRS scheduler, due dates, practice scoring and AI
  reports are inputs. Planning never writes to them (integration test F compares card rows before
  and after).
* **No AI in planning.** Plans, evidence, weekly reviews and readiness are computed. AI feedback is
  only ever requested by the learner from existing Writing/Speaking flows; existing reports are
  re-read, never re-sent (test D asserts the job count is unchanged).
* **Server-side identity.** Every route takes the owner from the session. No route accepts a learner
  id. Activities, plans and diagnostics are looked up `where owner = $session`.
* **Nothing locked.** The plan only links to resources that stay open from their own pages.

## Request costs (isolated preview, seeded learner, 10 warm requests)

See `reports/phase7-performance-report.md`. GET endpoints 8–106 ms median; a full rebuild ~250 ms.
Opening the dashboard performs no AI call and loads no model.
