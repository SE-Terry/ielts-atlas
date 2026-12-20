# Phase 6F production procedure

**Activation decision, 20 December 2026.** The owner accepted the lack of independent commercial storage redundancy for this release and authorized a local recovery gate. A fresh production database dump, isolated full restoration, row digest comparison, preserved builds and configuration, and commercial checksum verification remain mandatory. TrueNAS and other off-host recovery remain deferred disaster-recovery work. The local release and resources share a host failure domain. This exception applies to this release only.

## Before downtime

1. Verify the complete private source inventory, original intake and approved grants before and after publication. Follow the private backup report for deferred independent protection. Never use the Frigate destination.
2. Recheck the production migration ledger, active owner, queue, resource publications, import jobs, table digests and catalogue version against the private snapshots. Preserve the current data directory and its sibling validation reports. Stop on unexplained changes. Rehearse schema changes on a new isolated restore before proceeding.
3. Pin ef9bd92abdb1d00c9020b99fcc3a28a58caef996. Verify the release branch differs only by approved operational documents. After acceptance follow the Git procedure below. Verify the approved main target differs from the deployment SHA only in operational documentation. Check for automatic deployment hooks before either step. Stop on unexpected drift. Never stash another workstream. Before switching live services away from the old checkout paths, preserve the old built artifacts and pre-merge tracked source privately before advancing main. Do not rebuild in place.
4. Use the already staged release below. To reproduce in a new empty directory use `git archive "$rev" | tar -xC "$release"` with pipe failure checking, then inside it run `pnpm install --offline --frozen-lockfile`, `uv sync --frozen --offline --no-dev --no-install-package playwright` and `ADMIN_API_INTERNAL_URL=http://127.0.0.1:3201 pnpm build`. Check both Next BUILD_ID files, admin routes manifest targeting 3201, API main.js and admin.js, worker main.js and Python intake imports. Never use preview configuration.
5. Save the effective five user units, drop-ins, enablement, previous release pointer or absence, Tailscale Serve JSON, both existing application environments and build artifacts in private recovery storage. Protect files with mode 0600 and directories with 0700. Prepare protected copies of learner .env, .env.web, .env.ai and portal .env.admin in the config directory below. Extend regular backup coverage to this directory and both library roots. Preserve existing DB target, independent signing keys, trusted front door, origins, disabled signup, storage, provider flags and shared USD 2 daily and 20 monthly caps. Set DATASET_ROOT to the existing absolute main data directory and ASSET_ROOT to its attachments directory. Set TEXTBOOK_ROOT in both API configurations to /mnt/data/ielts-atlas/phase6f/library, ADMIN_INTAKE_PYTHON to the pinned release .venv/bin/python and retain the private admin staging path. Verify effective precedence without printing credentials.
6. Verify manifest SHA-256 d82976f0e6426d802e2c97ffe580454c9878267e9f84804d04e4936166e964ad, grants and no intervening admin publications. Confirm the active catalogue remains 56a9aa10d076f3cbb424a7cc6f330057af599208b5d859dc98d807a2ab15fe83 or revalidate the newer version. Never run dataset import, test reset or seed commands. Run the dry run below against the isolated restore using its own protected env before the outage.

## Approved maintenance window only

7. Drain assessments and imports, prevent new writes, stop the two web units, idle assessment worker and both APIs with systemctl --user. Verify no active leases. Take the matched final backup and save the ledger separately. Example in a private shell with no inherited application variables.

```bash
set -euo pipefail
umask 077
rev=ef9bd92abdb1d00c9020b99fcc3a28a58caef996
release="$HOME/atlas/releases/$rev"
cfg="$HOME/.config/atlas-release"
snap=$(mktemp -d "$HOME/Backups/ielts-atlas/phase6f-XXXXXXXX")
docker exec ielts-atlas-postgres-1 psql -XAt -v ON_ERROR_STOP=1 -U atlas -d atlas -c 'select file from migrations order by file' >"$snap/ledger"
docker exec ielts-atlas-postgres-1 pg_dump -U atlas -d atlas -Fc -Z6 >"$snap/current.dump"
sha256sum "$snap/current.dump" >"$snap/checksum"
sha256sum -c "$snap/checksum"
docker exec -i atlas-phase6b2-test pg_restore -l <"$snap/current.dump" >"$snap/toc"
test -s "$snap/toc"
```

8. Verify a full restore with pg_restore --exit-on-error --no-owner --no-privileges to a fresh restricted database on atlas-phase6b2-test only. Check its isolation label phase6b2, independent volume and loopback 55472 first. Compare ledger, table identities, constraints and record digests. If the live schema changed, suspend deployment and repeat migration and publication rehearsal. A readable TOC alone is insufficient.
9. Only if 001–009, 060–062 and 070 match, with only 071 outstanding, run the following in the release. Confirm the intended target before each write. Use the dry-run flag on the isolated clone first. Verify the new ledger and active session protections before publishing.

```bash
cd "$release"
mkdir -p reports
run_atlas() {
  node --env-file="$cfg/.env" --env-file="$cfg/.env.ai" --env-file="$cfg/.env.admin" --import tsx "$@"
}
run_atlas packages/database/migrate.ts
run_atlas packages/dataset-importer/verify.ts
# Pause for ledger, owner, session, grant and integrity comparison.
run_atlas scripts/workbook-import.ts --publish-reviewed
run_atlas packages/dataset-importer/verify.ts
```

10. Compare the reviewed counts in the private readiness report and verify existing learner, audit, FSRS and queue records. Install each deploy/phase6e/NAME.conf as ~/.config/systemd/user/NAME.service.d/60-release.conf after checking for conflicts. Verify units with systemd-analyze --user verify. Use a fresh sibling symlink to the pinned release and atomic rename to ~/atlas/current after checking the old path is absent or a known link. Run systemctl --user daemon-reload. Start atlas-api and atlas-admin-api, verify loopback 3100/api/v1/health and 3201/api/admin/health, then atlas-web and atlas-admin-web on loopback 3000 and 3200. Start atlas-assessment-worker last after checking queue and budget settings. Verify active, enabled, working directories and restart counters for all five. Leave PostgreSQL, STT, models, embeddings, edge and Tailscale untouched.
11. Use read-only checks. Expect learner login 200, public /api/admin/me 404, private unauthenticated /api/admin/me 401 and anonymous protected media denial including Range. Confirm 443, 8443, 9443 and 10000 routes unchanged. Repeat cellular test. With existing authorized sessions inspect shelf, reader, audio seeking, course resume, previous history, disclosure and owner dashboard. Verify disabled users have no usable sessions by read-only database checks and reference isolated disable/restore evidence. No production account mutations, new submissions or paid jobs. Compare queue IDs, retries and audit events, check logs for errors and recheck after 15 minutes before closing the window.
12. Stop on a failed backup, schema, publication, access, private boundary, health or data check. Follow [rollback](phase6e-rollback.md). Record actual SHA, ledger, service transitions, counts and interruption privately. Allow several minutes of interruption for both apps including final dump, restore, publication and startup. Rehearsed publication alone took about 45 seconds. The full interval is unmeasured.

## Final activation amendment

The local recovery decision above supersedes the earlier independent backup condition. This amendment takes precedence over the earlier ordering. Keep the source checkout and origin untouched until **after** operational acceptance. Deploy the pinned artifact independently of main.

- For future independent recovery, verify the approved off-host target and its private read, write and restore permissions. Include original intake, derived assets, grants, publication and import metadata, the active dataset with sibling validation manifests, private configuration, service definitions and current database. Protect configuration and database recovery material with encryption and restricted access. Verify the complete copy against relative hashes. Recover representative original and derived files to isolated scratch, open PDF pages, decode audio and restore the database into the protected test instance. Preserve previous recovery points. Repeat the final dump and verification with writes fenced.
- Run the reviewed publication dry run against the current target before applying publication. Stop on any unexplained change. Compare the approved page sets, mappings, active dataset and queued jobs before reopening access. Use a dedicated synthetic learner for stateful smoke checks, never an existing family member.
- Recheck remote ancestry and all checkout changes after acceptance. Copy only the identified independent work to private recovery storage, verify hashes and compare affected paths with the exact fast-forward diff. Require a clean index and no overlap. If another agent is using main or the inventory changed, pause coordination. Otherwise a normal fast-forward can preserve unrelated unstaged and untracked files. Recheck their hashes and Git status before a normal push. Never stage those files or advance Phase 7. Record deployed code and operational documentation revisions separately.


## Operational acceptance

The coordinated services use application revision `ef9bd92` from a versioned deployment directory. Migration 071 adds active-session and account-transition triggers. Keep the API account checks together with the database protection. The commercial library is served from the approved private staging root. Retain both this root and the original intake. The dataset and assets still use absolute paths to the existing data tree. Preserve these paths when managing Git worktrees. Include the release configuration directory, drop-ins and private grants in recovery snapshots.

For the production smoke check, use operator-provisioned synthetic learners with unique random credentials. Scope status changes to exact synthetic IDs, emails and learner role, audit them and confirm stale sessions cannot resume. After testing, disable the synthetic identities. Remove only the matched test records after checking for unexpected practices or assessments. Preserve audit history. Never use an existing family account for state-changing tests.
