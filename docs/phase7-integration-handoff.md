# Phase 7 — Integration handoff

> **Superseded.** Phase 7 was integrated on `integration/phase7-unified-release`. See
> [phase7-release-plan.md](phase7-release-plan.md) for the release. This page records the original handoff.

## Branch

`feat/phase7-adaptive-learning` in worktree `/home/terry/Project/ielts-atlas-learning`, based on
`3945f03` (an ancestor of `main`; `main` has moved on by 18 commits, including Phase 6D admin and
`071_active_sessions.sql`). Commits are logical and self-contained; see `git log 3945f03..`.

## Migration

* One new file: `packages/database/migrations/080_phase7_learning.sql` — five new `learning_*`
  tables, all `owner → "user" on delete cascade`; references `practices` (set null / cascade).
* **Additive only**: rehearsed on a fresh database with `main`'s 001–071 then 080 — no existing
  object changed, re-run is a no-op (`reports/phase7-migration-inventory.md`).
* Numbering: 080 sorts after 070/071 and leaves 072–079 for Phase 6E. If 6E takes 080, rename
  this file (no other file refers to the name) before anything is applied anywhere shared.
* Not applied to production, and should only be applied as part of a reviewed release with a backup.

## Touch points in existing code

| File | Change |
|---|---|
| `apps/api/src/app.ts` | `import "./learning/routes";` |
| `apps/api/src/practice.ts` | `startPractice` extracted from the existing route so diagnostics and plans start ordinary practices; route behaviour unchanged |
| `packages/contracts/index.ts` | exports `learning` |
| `apps/web/components/shell.tsx` | "Study plan" nav entry |
| `apps/web/app/(learning)/overview.tsx` | next-entry visa follows the plan; Today's plan panel |
| `apps/web/app/globals.css` | two textbook ink tokens |

Likely conflicts with `main`: `overview.tsx`, `shell.tsx` (Phase 6D/6E navigation) and `app.ts`
imports. Resolve by keeping both sides; Phase 7 adds, it does not remove.

## Verification to repeat after integration

```
./scripts/phase7-test.sh                          # API: engine + HTTP scenarios (needs an isolated DB)
cd apps/web && node_modules/.bin/playwright test -c playwright.phase7.config.ts
node --env-file=.env.phase7-dev --import tsx scripts/phase7-evaluate.ts
```

`phase7-test.sh` and the Playwright config refuse to run unless pointed at the isolated Phase 7
container (loopback 55491 / ports 37xx). Adjust the guards for the integration environment rather
than removing them.

## Not done here, deliberately

* No Phase 6E work, auth changes, or resource-publication changes.
* No AI provider calls; scripted report rows in tests only.
* No production migration, deploy, service restart, Tailscale/Funnel/Vercel change.

## Phase 8 compatibility

See `reports/phase7-final-report.md` §Phase 8: learner-created vocabulary can feed the existing
review count without planner changes; custom content can be planned through `single()` with a new
`ActivityKind`; reason codes and evidence refs are stable identifiers suitable for analytics.
