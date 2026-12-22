# Phase 10E release plan: AI learning companion

**Prepared, not executed.** Nothing here has been done in production. Each step marked **owner** needs a separate approval. Exact private
values and counts are in the private readiness report.

## What would change

| Part | Now | After |
|---|---|---|
| Application | `a568f827698c23c3dbe2769ecd8635dc7ab9f73e` | the release commit named in the readiness report, from `main` `592a65da` |
| Migrations | 18, newest `110` | 20: `120_phase10a_companion.sql`, then `130_shared_ai.sql` |
| Catalogue | `2e8798d6…` | the same |
| Search rows | 22,709 | 23,817: 1,108 rows of `phase10c-edu-v1` are added, no existing row changes |
| Task 1 descriptions | – | 43 verified descriptions (V1) of the original Atlas maps and processes |
| Learning companion | not present | installed, **switched off** |

| Pinned input | SHA-256 |
|---|---|
| `120_phase10a_companion.sql` | `4024d2caa3f75872bd1bb8094aa9182b9e30739897eab748bd3f614215b128c1` |
| `130_shared_ai.sql` | `2536be332c1213b6f1493413b0603ca455ff2cee390fe238bd18814eb4b4aebb` |
| Educational package | `a64b1fa17a8f375248fdf0ba04d99faf671bbb40d570eff8031eb6193cabd2e9` |
| Reading position corrections (`reading-offsets-v1.json`) | `88bacd7c578f25eecd7d7a12d0bdb47c16004077aa7db3a5f5eef06e103b1dda` |
| Task 1 descriptions V1 (`academic-v1.json`) | `f63131ce4078899119d9e9ef367410353ddfd8dfc2d3d512977e43626da9971a` |
| Chart data V2 | `bc90284068ad01eefca7138075c2bcb521ca08f8b9804a11a45c6e442277bc7b` |

Not changed: Tailscale, Funnel, Vercel, registration, spending limits, models, llama-swap, speech and embedding services, memory, firewall, PostgreSQL
settings. `EXAM_SYNTHETIC`, `AI_TEST_PROVIDERS` and `EDUCATION_TEST_PIN` must not be set.

## Settings

| Setting | Where | First release | Meaning |
|---|---|---|---|
| `EDUCATION_PACKAGE_ROOT` | learner API, admin API, worker | the read-only private folder | Without it, or if one byte differs, every package row stays closed |
| `EDUCATION_OFFSETS_FILE` | same | the private corrections file | Also checked against its fingerprint |
| `COMPANION_ENABLED` | learner API, admin API | `false` | Tutor workspace, coaching and examiner |
| `AI_PRACTICE_VISUAL_LOCAL_ENABLED` | worker | `false` | Chart data for the local reviewer; each chart also needs an approved row |
| `AI_ATLAS_VISUAL_CLOUD_ENABLED` | worker | `false` | Atlas pictures and descriptions to Gemini |

The package folder is copied to the private storage beside the textbooks, owned by the service account, folder mode 0500, files 0400. It is outside the
release directory, the web roots and Git. No site serves it: the API reads it and returns single notes through the learner's permission check.

## Production-like rehearsal (**owner**, before the window)

The isolated rehearsal used synthetic people. This one uses a copy of real data, so it has its own rules.

1. **Approval in writing**, naming the backup, the place and the deletion time (at most 24 hours).
2. Take a fresh `pg_dump` with `deploy/backup.sh`, record its checksum, and restore it into a new database named `atlas_rehearsal_10e_<date>` in the isolated
   container, on loopback, with its own password. No service of production knows this database.
3. Start only loopback servers, with a new `AUTH_SECRET`, `AI_TEST_PROVIDERS` unset and `AI_ENABLED=false`: no provider can be reached. No email, no notification, no worker.
   Do not sign in as a family member and do not open their texts. Only counts, states and digests are printed.
4. Run migrations twice, publish twice, compare the digests of every earlier table, start the candidate, stop it, run `scripts/phase10d-rollback.sql`, start
   `a568f827` and check that it opens a conversation of a synthetic account made for this purpose.
5. Delete the database, the restored files and the temporary password. Record names, times and checksums. The deletion is checked by listing databases and files.

`scripts/phase10d-rehearsal.sh` refuses a copy with accounts that are not synthetic. That is deliberate; the steps above are run by hand, with a person watching.

## Window

| # | Step | Continue only if |
|---|---|---|
| 1 | Fast-forward `main` to the release commit and build a new release directory from `git archive`, frozen lockfile, production `ADMIN_API_INTERNAL_URL` | no preview port in either build |
| 2 | `node deploy/release-static.mjs <release>` | no error |
| 3 | Copy the private inputs, verify all fingerprints | equal |
| 4 | Check: 18 migrations, catalogue `2e8798d6…`, no assessment running | true |
| 5 | Stop worker, webs, APIs. PostgreSQL keeps running | stopped |
| 6 | Fresh `pg_dump`, checksum, restore check in the isolated container | table digests equal |
| 7 | `packages/database/migrate.ts` | 20 rows, earlier tables unchanged |
| 8 | Publish, **only while the earlier release is stopped** (its search has no learner check for these rows), with the production form of `phase10d-publish.ts` (below) | 1,108 written, 20 held out, 43 V1, 22,709 unchanged |
| 9 | Publish again | 0 written |
| 10 | Record the Phase 9 test run once in the operational ledger (below) | month total rises once |
| 11 | Switch `~/atlas/current`; start APIs, webs, worker | health checks pass; index says 23,817 |
| 12 | Smoke tests, then 15 minutes of observation | no restart, no error, latency as before |

**Step 8 needs one deliberate change.** The publisher refuses every database that is not isolated. Production needs an explicit, reviewed allowance for exactly one database
name and fingerprint, added and tested in Phase 10E. It was left out so that nothing in this branch can write to production.

**Step 10.** USD 0.310704 was spent in an isolated database and is not in production's ledger. Owner → portal API `POST /api/admin/ai/expenses`, purpose `benchmark`, with one
fixed entry id. Repeating it records nothing. The 0.134474 already recorded by production must not be entered again.

## Smoke tests

* Sign-in with style sheet; pages `private, no-store`; anonymous API and media 401; public `/api/admin` 404; portal on the tailnet only.
* Companion off: `coaching` and `speaking/interviews` answer 503, the menu does not show them, and the earlier tutor works as before.
* A finished practice of each skill, a textbook page, the plan and an exam page open.
* Portal → AI: package `phase10c-edu-v1@a64b1fa17a8f`, companion off, spending limits unchanged.
* A synthetic learner, removed afterwards, finishes one section and sees no package note of another section.

## Switching on, in this order (**owner**, each step separately)

1. Real AI benchmark (private proposal, cap USD 1.50).
2. `COMPANION_ENABLED=true` on both APIs, then one day of observation. The switch is for everyone: `AI_BETA_USERS` limits *all* AI, so using it here would also take the
   writing and speaking estimates away from the others.
3. Chart data for the local reviewer: decide per source, then `AI_PRACTICE_VISUAL_LOCAL_ENABLED`.
4. Anything for Gemini beyond today's rules. Not recommended now.

## Decisions about sources

| Source | Records | State | Options |
|---|---:|---|---|
| World Bank data, empirical charts | 962, of which 9 disputed | staged | (a) keep staged, (b) allow the 953 undisputed for the local reviewer |
| Charts written by Atlas | 52 | staged | (a) keep staged, (b) allow locally |
| `EG.CFT.ACCS.ZS` | 9 | quarantined | stay closed; the contract refuses an approval |
| Original Atlas maps and processes, V1 | 43 | local after publication | (a) local only, (b) also to Gemini |
| Official practice pictures | 6 | already allowed to Gemini | no change |
| Study notes on public sources | 179 | may be used by Gemini if the learner allows cloud | (a) as now, (b) local only |

Option (b) for charts means at most 1,005 more charts, never pictures and never Gemini. **1,048 is the number of undisputed descriptions that exist, not a number that is switched on.**

## Rollback

| Problem | Action | Data |
|---|---|---|
| Companion | `COMPANION_ENABLED=false`, restart the two APIs | nothing |
| Package | unset `EDUCATION_PACKAGE_ROOT`: every note closes at once | nothing |
| Application | stop the five services, run `scripts/phase10d-rollback.sql`, point `~/atlas/current` at `a568f827`, start | see below |

The rollback script is **required before `a568f827` starts**, because the earlier search has no learner check for package rows, and the earlier tutor does not know which
conversations must stay on this server. It deletes only the copied rows, rewrites stopped answers into a form the earlier release can show, and marks the private conversations so that they are not sent to Gemini.
Their text stays readable. Migrations 120 and 130 stay. Conversations, reports, ledger and holdouts stay. Conversations about a
plan, an exam or an interview open in the earlier release as ordinary conversations. Forward again: stop, run `scripts/phase10d-forward.sql`, publish, start. This was rehearsed with the real `a568f827` build.

Restoring the dump is for disaster recovery only; it discards newer work.

## Afterwards

Delete restored copies and their files on the agreed date, keep the previous release directory, and record the fingerprints, times and counts. The archive of the World Bank data is on
this host only and is not an off-site backup.
