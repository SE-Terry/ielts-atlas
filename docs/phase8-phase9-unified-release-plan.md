# Unified Academic examination and textbook release plan (Phase 9.11)

**Deployed on 2026-12-22** as `c00079c` with catalogue `2e8798d6…`. The steps below are kept as the record of the reviewed plan.
The 113 proposed exam components were imported as evidence only; the owner has not approved any of them yet.

Branch `integration/phase9.11-academic-release` joins the examination engine, the unified Academic
catalogue and the [Phase 9.10 enrichment](phase9.10-integration-handoff.md). See the
[handoff](phase8-phase9-integration-handoff.md) for what was merged and tested. Its unpublished history was
cleaned first; publish only this branch, never `integration/phase8-phase9-academic-release`. Exact paths and owner decisions are in the private release report.

## What changes in production

| Part | Change |
|---|---|
| Database | Three additive migrations: `081` (4 tables), `100` (5 tables), `110` (1 table). No existing table changes |
| Catalogue | Version `56a9aa10…` → `2e8798d6…`, Academic only. 16 papers, 43 Task 1 visuals. 5 answer keys were corrected in the new records; no existing item changes |
| Private files | 66 new files (360 MB) in the asset store, named by their SHA-256 |
| Textbooks | 70 units, 72 exercises, 402 recordings recorded (277 shown next to a page, 125 withheld) |
| Courses | 7 more course packages (4 → 11) |
| Exam evidence | 180 reviewed components, 113 of them recommended. **No approval is created** |
| Applications | Learner API and web, worker, admin API and web, from one release directory |

No change to AI limits, models, Tailscale, Vercel, registration, PostgreSQL settings or other services.
The new General Training records `family-gt1`, `family-gt2` and `workplace-leave-v1` are not published;
existing General Training material stays as it is. `EXAM_SYNTHETIC` must not be set.

## Before downtime

1. Fast-forward `main` to the approved commit. Uncommitted files in the main checkout do not overlap.
2. Build in a new release directory from `git archive`: frozen lockfile install, then `pnpm build` with
   the production `ADMIN_API_INTERNAL_URL`. Check that the admin build does not name a preview port.
3. Run `node deploy/release-static.mjs <release directory>`.
4. Copy the 66 private files into the production asset store without overwriting, and check every
   SHA-256. The running release ignores files its catalogue does not name.
5. Check the ledger is exactly 001–009, 060–062, 070, 071, 080, the catalogue is `56a9aa10…`, and no
   assessment job is active.

## Maintenance window

1. Stop the worker, both webs and both APIs. PostgreSQL keeps running.
2. Take a fresh `pg_dump`, checksum it, restore it into the isolated container and compare all table
   digests with `scripts/db-digest.sh`. Continue only if they are equal.
3. Run `packages/database/migrate.ts` from the release. Compare the digests of the existing tables again;
   only the ledger may differ (15 → 18 rows).
4. Publish the catalogue with `scripts/knowledge/publish_academic.py`: first without `--apply`, and
   compare the target version. Then set `ATLAS_APPROVED_DATASET` to the approved version and use
   `--apply`. The publisher refuses the live database without that exact value. Include
   `--extra-manifest` for Cambridge 19 Listening Tests 2–4 and `--assembly-manifest` for the readiness
   list; without them the version differs. `filesMissingOrDifferent` must be empty: the publisher writes no
   files and refuses to name one that is missing.
5. Set `TEXTBOOK_INTEL_ROOT` to the reviewed data and run `scripts/textbook-intelligence-import.ts
   --dry-run`, then without the flag. Both must print 70 units, 72 exercises, 402 recordings, 6 linked
   documents, 17 recovered pages and 7 courses. This also publishes the course packages.
6. Run `scripts/exam-key-check.ts`: 62 sections, 880 positions, no differences.
7. Run `scripts/exam-evidence-import.ts <manifest>`, then with `--apply`. It refuses a changed component.
8. Switch `~/atlas/current` atomically. Start the APIs, webs and worker in that order, checking health.
   The worker rebuilds its search index when it starts (22,709 chunks, 405 for local use only).

## Acceptance

* Sign-in 200 with its stylesheet; page HTML `private, no-store`; Open Graph data and image through the front door.
* Anonymous API, exam, textbook and media requests 401; public `/api/admin` 404; portal on the tailnet only.
* A synthetic learner opens a textbook page and an exercise, and takes one practice section without AI. Then remove it.
* An earlier finished practice of every skill still opens. `scripts/exam-readiness.ts` shows the expected counts.
* Before the owner approves, every exam under test conditions is unavailable and says why.
* Tailscale routes unchanged; no unit restarts.

## Owner approval in the portal

The checks behind the proposed set were made by software and an AI agent. The owner should play each
proposed Listening test once before approving it.

Exams → the proposed set → review → approve. The dialog lists every component and its limitations, and
records the approval against the exact revision. A changed key, recording, page range or instruction
ends that approval. Withdrawal works at once for new exams and keeps finished ones.

## Rollback

| Problem | Action |
|---|---|
| Application | Point `~/atlas/current` at `b4c2bbe` and restart the five units |
| Catalogue | Set `publication.v` back to `56a9aa10…` and restart the APIs and worker |
| Only exams | Withdraw the approvals in the portal. No deployment needed |

**Keep migrations 081, 100 and 110** and the 66 files. Rehearsed on a copy with learner history: the
`b4c2bbe` build and this one each answered 17 of 17 learner requests and planned a week on both
catalogues, and no practice record changed. An exam section in progress during an application rollback
loses its timer but keeps its saved answers. Restoring the dump is for disaster recovery only, because
it discards newer learner work.

Moving the catalogue back does not undo the textbook import. The 7 courses, page links and recovered
page text stay; the `b4c2bbe` build works with them. A course can be withdrawn in the portal.

## Known limits

* Backups stay on this host. Off-host backup remains deferred by the owner.
* Four Listening tests give each learner four full mocks without repeated Listening. Randomized
  Listening stays unavailable, because no part is approved for it.
* One full mock uses 5 of a learner's 6 assessments in 24 hours. The exam page says so before
  anything is sent, and the rest are sent as the allowance frees up.
