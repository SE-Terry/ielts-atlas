#!/usr/bin/env bash
# From one release to another that uses the same database, forward or back, from Phase 10 on:
#   deploy/switch.sh seal <release directory>    after building: records what was built
#   deploy/switch.sh <release directory>         run from the release that is live now
# Everything is checked while the site still runs; if the new release does not answer, the one before is put back.
# So a new migration is only run here if the release before works with it too (its first line says so, "-- both ways:");
# it then stays in the database, also on the way back. Any other migration needs a release plan of its own.
set -Eeuo pipefail; umask 077
cd "$(dirname "$0")/.."
. deploy/release-common.sh
# What was built, without what a running site writes (.next/cache, .next/server/route-cache: a release that has served
# must still match, or there would be no way back to it) and without static files, which carry their own record.
contents() { (cd "$1" && { find apps/api/dist apps/worker/dist apps/web/.next/server apps/admin/.next/server packages scripts deploy \( -name node_modules -o -name route-cache \) -prune -o -type f -print; ls apps/{web,admin}/.next/{BUILD_ID,own-static.json,routes-manifest.json,build-manifest.json,required-server-files.json} package.json pnpm-lock.yaml; } | LC_ALL=C sort | tr '\n' '\0' | xargs -0 sha256sum); }
if [ "${1:-}" = seal ]; then
  target=$(readlink -f "${2:?the release}"); lacks=$(missing_from "$target"); [ -z "$lacks" ] || refuse "$lacks is missing"
  node deploy/release-static.mjs "$target" >/dev/null
  contents "$target" >"$target/release.sha256"; echo "sealed $(basename "$target"): $(wc -l <"$target/release.sha256") files"; exit 0
fi
target=$(readlink -f "${1:?the release}"); before=$(readlink -f "$HOME_DIR/current")
[ "$target" != "$before" ] || refuse "$target is the release that is running"
lacks=$(missing_from "$target"); [ -z "$lacks" ] || refuse "$target is not a complete release: $lacks is missing"
knows_privacy "$target" && knows_privacy "$before" || refuse "one of the two is from before Phase 10: use deploy/rollback.sh"
apart=$(one_way "$before" "$target"); [ -z "$apart" ] || refuse "the two releases do not have the same migrations ($(echo $apart)): follow the release plan"
[ -f "$target/release.sha256" ] || refuse "$(basename "$target") is not sealed: deploy/switch.sh seal"
[ "$(contents "$target")" = "$(cat "$target/release.sha256")" ] || refuse "$(basename "$target") is not as it was built"
open=$(gated); [ -z "$open" ] || refuse "$open has no privacy gate"
(cd "$target" && node --env-file="$ENV" "$HOME_DIR/bin/privacy-gate.mjs") || refuse "the gate does not let it start"
node deploy/release-static.mjs "$target" || refuse "the files of the earlier pages could not be carried over"
healthy || refuse "the running release does not answer, so a failure of the new one could not be told apart"
# A release that has never run comes from the disk file by file: on a busy computer its API took 30 s to answer. Read it while the site still runs.
find "$target" -path '*/.next/cache' -prune -o -type f \( -name '*.js' -o -name '*.cjs' -o -name '*.mjs' -o -name '*.json' -o -name '*.node' \) -print0 | xargs -0r cat >/dev/null || refuse "the files of $(basename "$target") cannot be read"
left=$(open_work all); [ "$left" = 0 ] || refuse "$left assessments or answers are being worked on: try again later"
${ATLAS_BACKUP:-deploy/backup.sh} database || refuse "the database could not be copied"
# All or nothing, and nothing to do if the release brings no new one. The site that runs goes on with the changed tables.
(cd "$target" && node --env-file="$ENV" --import tsx packages/database/migrate.ts) || refuse "the migrations of $(basename "$target") did not run"

# Whatever stops this half way, a failing stop, a closed terminal or Ctrl-C included, ends in back(); -E carries the trap into functions.
back() { trap - ERR; trap "" INT TERM HUP; echo "$(basename "$target") failed: putting $(basename "$before") back" >&2
  stop_sites || true; $CTL stop atlas-assessment-worker || true; point "$before"
  if start_all && healthy; then echo "$(basename "$before") is serving again" >&2; else echo "AND THE RELEASE BEFORE DOES NOT ANSWER EITHER: look at journalctl --user -u atlas-api" >&2; fi; exit 1; }
trap back ERR INT TERM HUP
stop_sites; $CTL stop atlas-assessment-worker
point "$target"
start_all; healthy
trap - ERR INT TERM HUP
echo "Now serving $(basename "$target")"
