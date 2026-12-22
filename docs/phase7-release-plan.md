# Phase 7.1 release plan

Unified release of Personalized Learning (`6546e43`) and Open Graph branding (`ca8e885`) on top of
`main` `6d14ed2`. It follows the [Phase 6F procedure](phase6f-release.md) with the differences below.

## What changes in production

* One additive migration, `080_phase7_learning.sql`: five `learning_*` tables. No existing table changes.
* A new immutable release directory. The units, drop-ins, configuration and dataset paths are unchanged.
* No resource publication, dataset import, AI limit, Tailscale, Vercel or PostgreSQL container change.

## Gates before downtime

1. Tests, typecheck, lint, builds and isolated browser suites pass on the release commit.
2. Migration 080 is rehearsed on an isolated restore of a production backup. Every existing table
   except the ledger keeps its row digest, and a second run changes nothing.
3. The release is built in a new directory from `git archive`, and its artifacts are checked.
4. The production ledger is exactly 001–009, 060–062, 070, 071, and no assessment job is active.

## Maintenance window

1. Stop the worker, both webs and both APIs.
2. Take the matched `pg_dump`, checksum it, restore it to the isolated container and compare all table digests.
3. Run `packages/database/migrate.ts` from the release with the release configuration. Compare the
   existing tables again.
4. Atomically switch `~/atlas/current`, then start the APIs, webs and worker in that order, checking health.

## Acceptance

Login 200; anonymous learning APIs and media 401; public `/api/admin/me` 404; private
unauthenticated 401; Open Graph metadata and image served through the public front door; synthetic
learners complete the plan flow and are then removed; Tailscale routes unchanged; no unit restarts.

## Rollback

Point `~/atlas/current` at the previous release and restart the five units. **Keep migration 080**:
the previous code ignores its tables. See [rollback boundaries](phase6e-rollback.md). Restoring the
dump is a disaster-recovery decision only, because it would discard newer learner work.

## Accepted risk

Backups are on the same host. Off-host recovery (TrueNAS) remains deferred by the owner.
