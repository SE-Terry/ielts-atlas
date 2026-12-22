#!/usr/bin/env bash
# Release and rollback on an isolated copy (docs/phase10d-integration-handoff.md). Never production: the copy is made
# from an isolated database of synthetic people inside the test container, and dropped at the end.
#   RELEASED_BUILD=… TEXTBOOK_ROOT=… (and the private inputs) scripts/phase10d-rehearsal.sh [template]
# A copy of production data has its own script: scripts/phase10e-protected-rehearsal.sh.
set -euo pipefail; umask 077
cd "$(dirname "$0")/.."
[ "$(docker inspect -f '{{index .Config.Labels "atlas.isolation"}}' atlas-phase7-test)" = phase7 ] || { echo "not the isolated container" >&2; exit 1; }
T=${1:-atlas_e2e_p911bench} DB=atlas_e2e_d10_rehearsal
sql() { docker exec atlas-phase7-test psql -XAtq -v ON_ERROR_STOP=1 -U atlas_p7 "$@"; }
real=$(sql -d "$T" -c "select count(*) from \"user\" where email not like '%@atlas.invalid' and email not like '%.test'")
[ "$real" = 0 ] || { echo "$T holds $real accounts that are not synthetic" >&2; exit 1; }
# A database that already knows Phase 10 (the exam browser suite migrates its own) would rehearse no migration at all.
newest=$(sql -d "$T" -c "select count(*)||' '||max(m::text) from migrations m")
case "$newest" in "18 (110_"*) ;; *) echo "$T is not at the 18 migrations of the earlier release" >&2; exit 1 ;; esac
sql -d postgres -c "drop database if exists $DB with (force)" -c "create database $DB template $T"
S=$(mktemp -d); trap 'rm -rf "$S"; sql -d postgres -c "drop database if exists $DB with (force)"' EXIT
export DATABASE_URL="postgresql://atlas_p7:$(cat "${PHASE8_DB_PASS_FILE:-$HOME/.config/ielts-atlas-phase7/db.pass}")@127.0.0.1:55491/$DB" AI_STORAGE_PATH="$S"
export REHEARSAL_PEOPLE="$S/people.json"
for who in one two three four; do
  P=$(openssl rand -hex 24)
  printf '%s' "$P" | env AUTH_SECRET="$(openssl rand -hex 32)" AUTH_BASE_URL=http://127.0.0.1:3790 ALLOWED_ORIGINS=http://127.0.0.1:3790 API_PORT=3799 DATASET_ROOT=/nonexistent node --import tsx packages/database/provision.ts "rh-$who@atlas.invalid" "Synthetic $who" >/dev/null
  printf '{"who":"%s","email":"rh-%s@atlas.invalid","password":"%s"}\n' "$who" "$who" "$P" >>"$REHEARSAL_PEOPLE"
done
node --import tsx scripts/phase10d-rehearsal.mts
