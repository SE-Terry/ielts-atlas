# Phase 10E release plan: AI learning companion

**Done on 2026-12-23** with release `616e79a`: the window below ran once, in 72 seconds, with the companion switched off. Four more releases the same day needed no migration:
`5bebf93` (the 43 descriptions of Atlas pictures wait for `AI_PRACTICE_VISUAL_LOCAL_ENABLED`), `77a6440` (one rule for every learner; the consent names tutor questions), `bd9738e` (a safer sign-in form)
and `f22c944` (sign-in limit). The companion is on for everybody. The privacy gate is installed. This page stays the
procedure for going back and for the next release of this kind. See [the activation](phase10e-activation-plan.md).

## What would change

| Part | Before | Since 2026-12-23 |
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
| `COMPANION_USERS` | same | empty | Who gets them once they are on: account ids, or `*`. Empty means nobody |
| `AI_TUTOR_ENABLED` | learner API | `false`, as today | The tutor itself. It is off for everybody today; the companion needs it on |
| `AI_PRACTICE_VISUAL_LOCAL_ENABLED` | worker | `false` | Descriptions of Atlas maps and processes, and chart data, for the local reviewer; each visual also needs an approved row |
| `AI_ATLAS_VISUAL_CLOUD_ENABLED` | worker | `false` | Atlas pictures and descriptions to Gemini |

The package folder is copied to the private storage beside the textbooks, owned by the service account, folder mode 0500, files 0400. It is outside the
release directory, the web roots and Git. Each process checks the whole folder once, when it first needs it; a later change is noticed at the next start, so keep it read-only. No site serves it: the API reads it and returns single notes through the learner's permission check.

## Production-like rehearsal

Done once in Phase 10E.1 with `scripts/phase10e-protected-rehearsal.sh`, on a copy of a fresh backup (result: private report). The copy holds real people, so:
the owner approves it; it lives in the isolated container under the name `atlas_rehearsal_10e_<date>` and only while the script runs; no key, provider, notification or
worker is connected to it; nobody signs in as a family member; only counts, states and digests are printed; the script removes the copy also after a failure.
Repeat it if the release commit changes in a way that touches the database.

## Window

| # | Step | Continue only if |
|---|---|---|
| 1 | Fast-forward `main` to the release commit and build a new release directory from `git archive`, frozen lockfile, production `ADMIN_API_INTERNAL_URL` | no preview port in either build |
| 2 | `node deploy/release-static.mjs <release>` | no error |
| 3 | Copy the private inputs, verify all fingerprints, add the settings above | equal |
| 4 | Check: 18 migrations, catalogue `2e8798d6…`, no assessment running, none waiting | true |
| 5 | Stop both webs, both APIs, then the worker. PostgreSQL keeps running | stopped |
| 6 | `deploy/backup.sh`, checksum, `deploy/restore-check.sh` | table digests equal |
| 7 | `packages/database/migrate.ts` | 20 rows, earlier tables unchanged |
| 8 | Install the privacy gate (below) | the gate refuses `a568f827` and passes the new release |
| 9 | Publish with a written authorization (below) | 1,108 written, 20 held out, 43 V1, no chart, 22,709 unchanged |
| 10 | Publish again | 0 written |
| 11 | Enter the outside AI spending (below) | the month rises once by the stated amount |
| 12 | Switch `~/atlas/current`; start APIs, webs, worker | health checks pass; index says 23,817 |
| 13 | Smoke tests, then 30 minutes of observation | no restart, no error, latency as before |

After step 12 the worker computes the search vectors of the new rows by itself, on the processor; the 1,108 rows took three and a half minutes.
Run the smoke tests at a normal pace: the site limits requests per address, and a fast parallel test is refused with 429.

If a step up to 6 fails, start the earlier release again: nothing has changed. After step 7 the way back is `deploy/rollback.sh`.

### Written authorization

`phase10d-publish.ts`, `ai-expenses.ts` and `release-privacy.ts` refuse every database whose name does not start with `atlas_test_`, `atlas_e2e_` or `atlas_rehearsal_`.
For any other they need `--authorization <file>`: the owner's own file, mode 600, outside the release and Git, valid for at most 24 hours. There is no setting that switches the check off.

```json
{ "v": 1, "operation": "publish-education",
  "database": { "name": "atlas", "system": "<server identity>", "oid": 0 },
  "release": "<the full release commit>",
  "inputs": { "catalogue": "…", "education": "…", "offsets": "…", "visualsV1": "…", "visualsV2": "…", "charts": "{\"world_bank_wdi\":\"withheld\",…}", "approver": "none" },
  "approvedBy": "<who>", "approvedAt": "<UTC>", "expires": "<UTC, at most 24 hours later>" }
```

| Checked before anything is written | |
|---|---|
| Database | name, server identity (`pg_control_system()`) and number (`pg_database.oid`): a restored copy or another server does not match |
| Release | the name of the release directory, or a checkout without changes |
| Inputs | every fingerprint, and exactly the chart states and approver that were agreed |
| Quiet | no other connection to the database, so no service is running |
| Record | one entry in the administration audit log, and a report file with counts and digests before and after |

A tool that is refused names what does not match, for example `Not authorized: release does not match`. Everything is one transaction; a second run writes nothing.

```
node --env-file=<.env> --import tsx scripts/phase10d-publish.ts --database atlas \
  --charts world_bank_wdi=withheld,gapminder=withheld,atlas_illustrative=withheld,atlas_academic=local \
  --authorization <file> --report <new private file> [--check]
```

`--charts` states the whole situation: a source that is left out is withdrawn. `--check` does the work and undoes it.

### Privacy gate

The earlier search has no learner check for package rows, and the earlier tutor does not know which conversations must stay on this server. So that this does not depend on somebody remembering:

```
install -D -m 644 deploy/privacy-gate.mjs ~/atlas/bin/privacy-gate.mjs
for s in atlas-api atlas-admin-api atlas-assessment-worker; do
  install -D -m 644 deploy/systemd/privacy-gate.conf ~/.config/systemd/user/$s.service.d/70-privacy-gate.conf; done
systemctl --user daemon-reload
```

From then on systemd asks the gate before each of the three starts. It refuses the earlier release on a migrated database until the privacy step has succeeded, refuses Phase 10 after that step
until `forward` has run, and refuses when it cannot tell.

### Outside AI spending

Money spent in an isolated database is not in production's ledger. The entries file lists each expense with a fixed id, its real date and its evidence; no learner or submission is named.

```
node --env-file=<.env> --import tsx scripts/ai-expenses.ts --database atlas --entries <file> --actor <owner id> --authorization <file> [--check]
```

An id is recorded once, however often this runs. What production has recorded itself must not be in the file. The portal's form (`POST /api/admin/ai/expenses`) follows the same rules.

## Smoke tests

* Sign-in with style sheet; pages `private, no-store`; anonymous API and media 401; public `/api/admin` 404; portal on the tailnet only.
* Companion off: `coaching` and `speaking/interviews` answer 503, the menu does not show them, and the earlier tutor works as before.
* A finished practice of each skill, a textbook page, the plan and an exam page open.
* Portal → AI: package `phase10c-edu-v1@a64b1fa17a8f`, companion off, spending limits unchanged.
* A synthetic learner, removed afterwards, finishes one section and sees no package note of another section.

## Switching on

See [the activation plan](phase10e-activation-plan.md). Each stage is a separate decision of the owner.

## Decisions about sources

| Source | Records | State | Options |
|---|---:|---|---|
| World Bank data (WDI) | 914, of which 9 disputed | withheld | (a) keep, (b) allow the 905 undisputed for the local reviewer |
| Gapminder data | 48 | withheld | (a) keep, (b) allow locally |
| Charts written by Atlas | 52 | withheld | (a) keep, (b) allow locally, (c) also the figures to Gemini, with an approver and the learner's consent |
| `EG.CFT.ACCS.ZS` | 9 | quarantined | stay closed; the contract refuses an approval |
| Original Atlas maps and processes, V1 | 43 | allowed for the local reviewer, used only while the switch is on | (a) local only, (b) also to Gemini |
| Official practice pictures | 6 | already allowed to Gemini | no change |
| Study notes on public sources | 179 | may be used by Gemini if the learner allows cloud | (a) as now, (b) local only |

Option (b) for all three means at most 1,005 more charts, never pictures and never Gemini. **1,048 is the number of undisputed descriptions that exist, not a number that is switched on.**

## Rollback

| Problem | Action | Data |
|---|---|---|
| Companion | `COMPANION_ENABLED=false`, restart the two APIs | nothing |
| Package | unset `EDUCATION_PACKAGE_ROOT`, restart the two APIs: every note is closed | nothing |
| Application | `deploy/rollback.sh <directory of a568f827> <authorization>`, run from the new release | see below |

The script stops the sites and both APIs, lets the worker finish, runs `scripts/release-privacy.ts rollback`, and only then switches and starts. If the privacy step fails, everything stays stopped
and the gate keeps the earlier release from starting. The step needs an authorization `release-rollback` naming the fingerprint of `scripts/phase10d-rollback.sql`. **Write it on the day of the release**, so that it is at hand.
It is valid for at most 24 hours, so a later rollback needs a new one.

The step deletes only the copied package rows. It rewrites stopped answers into a form the earlier release can show, and marks every answer of a conversation that belongs on this server so that it is not
sent to Gemini. A partial or failed double assessment that holds a private local review can no longer be merged by Gemini. It counts all texts, reports and spending before and after and refuses if one differs.
Texts stay readable. Migrations 120 and 130, conversations, reports, ledger and holdouts stay.

The earlier release does not know the table of outside expenses, so its limits do not count them. The step reports the amount; lower `AI_MONTHLY_BUDGET_USD` by it until the month ends.

Forward again: stop, `scripts/release-privacy.ts forward` with its own authorization, publish, start.

Restoring the dump is for disaster recovery only; it discards newer work.

## Afterwards

Delete restored copies and their files on the agreed date, keep the previous release directory, and record the fingerprints, times and counts. The archive of the World Bank data is on
this host only and is not an off-site backup.
