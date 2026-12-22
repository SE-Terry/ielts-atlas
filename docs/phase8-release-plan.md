# Phase 8 integration, release and rollback plan

> Superseded by the [unified release plan](phase8-phase9-unified-release-plan.md). Kept as history.

Deployed on 2026-12-22 as part of the [unified release](phase8-phase9-unified-release-plan.md). This page is the original plan.

## Integration order

1. Merge the Phase 9 integration branch and this branch into a new integration branch. A trial merge
   on 22 December 2026 (`906a2c3`) found one conflict, in `loadCandidates` in
   `apps/api/src/learning/store.ts`: keep the visual-type ranking from Phase 9 **and** the Academic
   default from Phase 8.
2. Migrations 081 and 100 do not touch the same tables. The Phase 9 rehearsal passed in both orders.
3. Use one readiness screen: the exam page of the portal. The Phase 9 coverage report stays the evidence.
4. Run every suite again on the merged commit.

Phase 8 can also be released alone. Learners would then get Reading, Writing, Speaking and
partial Listening practice, and no full mock.

## What changes in production

* Migration `081_phase8_exams.sql`: four new tables and one trigger function. No existing table changes.
* The learner API, worker, learner web, admin API and admin web from one release directory.
* No change to AI limits, models, Tailscale, Vercel, PostgreSQL settings or other services.
* `EXAM_SYNTHETIC` must not be set. Even if it were, the production database name disables it.

## Steps

1. Rehearse 081 on an isolated restore of a production backup and compare every existing table.
2. Follow the [Phase 7.1 procedure](phase7-release-plan.md): stop, back up and verify, migrate, switch, start, check.
3. Run `deploy/release-static.mjs` for the web release.
4. Acceptance: anonymous exam routes 401; the catalogue loads; a synthetic learner completes one
   practice exam and is removed; the portal's exam page works on the tailnet only; 8443 and 9443 are unchanged.
5. The owner approves material in the portal. Exam mode opens by itself when enough is approved.

## Rollback

Point `~/atlas/current` at `b4c2bbe` and restart the five units. **Keep migration 081.** The older code
ignores its tables, and answers from exams stay readable as ordinary practice. A section in progress at
that moment loses its exam timer but keeps its saved answers.

To stop only test conditions, withdraw the approvals in the portal. No deployment is needed.
