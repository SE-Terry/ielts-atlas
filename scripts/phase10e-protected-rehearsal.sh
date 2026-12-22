#!/usr/bin/env bash
# The release, its publication and the way back, rehearsed on a protected copy of the production backup. Needs the
# owner's approval: the copy holds real people. It exists only for the length of this script, in the isolated container,
# under its own name; no service, key or provider is connected to it, nobody signs in as a real person, and only counts,
# states and digests leave it. The copy and its files are removed at the end, also after a failure.
#   BACKUP=<atlas-….dump> RELEASED_BUILD=<built earlier release> OWNER_APPROVED=yes (and the private inputs) scripts/phase10e-protected-rehearsal.sh
set -euo pipefail; umask 077
cd "$(dirname "$0")/.."
[ "${OWNER_APPROVED:-}" = yes ] || { echo "a copy of real data needs the owner's approval" >&2; exit 1; }
[ "$(docker inspect -f '{{index .Config.Labels "atlas.isolation"}}' atlas-phase7-test)" = phase7 ] || { echo "not the isolated container" >&2; exit 1; }
: "${BACKUP:?}" "${RELEASED_BUILD:?}" "${REHEARSAL_REPORT:?}"
DB=atlas_rehearsal_10e_$(date -u +%Y%m%d)
sql() { docker exec atlas-phase7-test psql -XAtq -v ON_ERROR_STOP=1 -U atlas_p7 "$@"; }
[ -z "$(sql -d postgres -c "select 1 from pg_database where datname='$DB'")" ] || { echo "$DB exists already" >&2; exit 1; }
S=$(mktemp -d); STARTED=$(date -u +%FT%TZ)
finish() { rm -rf "$S"; sql -d postgres -c "drop database if exists $DB with (force)"; [ -z "$(sql -d postgres -c "select 1 from pg_database where datname like 'atlas\_rehearsal\_%'")" ] && echo "The copy is gone ($STARTED to $(date -u +%FT%TZ))"; }
trap finish EXIT
sql -d postgres -c "create database $DB"
docker exec -i atlas-phase7-test pg_restore -U atlas_p7 -d "$DB" --no-owner --no-privileges --exit-on-error < "$BACKUP"
export REHEARSAL_BACKUP_SHA256; REHEARSAL_BACKUP_SHA256=$(sha256sum "$BACKUP" | cut -d' ' -f1)
export DATABASE_URL="postgresql://atlas_p7:$(cat "${PHASE8_DB_PASS_FILE:-$HOME/.config/ielts-atlas-phase7/db.pass}")@127.0.0.1:55491/$DB" AI_STORAGE_PATH="$S" REHEARSAL_WORK="$S" REHEARSAL_STARTED="$STARTED"
node --import tsx scripts/phase10e-protected-rehearsal.mts
