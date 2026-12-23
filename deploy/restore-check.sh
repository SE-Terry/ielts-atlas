#!/usr/bin/env bash
# Prove the newest backup restores, without touching the live database or files:
# restores the dump into a scratch database and the archives into a scratch folder,
# compares them with the live system, then removes both.
set -euo pipefail
cd "$(dirname "$0")/.."
DEST="${ATLAS_BACKUP_DIR:-$HOME/Backups/ielts-atlas}"
dump="$(ls -1t "$DEST"/atlas-*.dump | head -1)"
config="$(ls -1t "$DEST"/config-*.tar.gz | head -1)"
data="$(ls -1t "$DEST"/data-*.tar.gz | head -1)"
check_db=atlas_restore_check
scratch="$(mktemp -d)"
dc() { docker compose exec -T postgres "$@"; }
cleanup() { dc dropdb -U atlas --if-exists "$check_db" >/dev/null 2>&1 || true; rm -rf "$scratch"; }
trap cleanup EXIT

echo "Restoring $(basename "$dump") into scratch database $check_db"
dc dropdb -U atlas --if-exists "$check_db" >/dev/null
dc createdb -U atlas "$check_db"
dc pg_restore -U atlas -d "$check_db" --no-owner --exit-on-error < "$dump"
tables="$(dc psql -U atlas -d atlas -Atc "select string_agg(quote_ident(relname), ' ' order by relname) from pg_stat_user_tables")"
mismatch=0
for t in $tables; do
  live=$(dc psql -U atlas -d atlas -Atc "select count(*) from $t")
  restored=$(dc psql -U atlas -d "$check_db" -Atc "select count(*) from $t")
  if [ "$live" != "$restored" ]; then echo "  rows differ in $t: live $live, restored $restored"; mismatch=1; fi
done
echo "  $(echo "$tables" | wc -w) tables compared (rows changed since the dump are reported above)"
dc psql -U atlas -d "$check_db" -Atc "select 'catalogue version '||v from publication"

echo "Extracting $(basename "$config") and $(basename "$data") into a scratch folder"
tar -xzf "$config" -C "$scratch"
tar -xzf "$data" -C "$scratch"
for f in release.json settings/.env systemd tailscale-serve.json; do [ -e "$scratch/$f" ] || { echo "  missing $f in config archive"; mismatch=1; }; done
# Every educational file must match the live copy byte for byte (only possible when unchanged since the archive).
if (cd "$scratch" && find data "Legacy MsG" -type f -print0 2>/dev/null | xargs -0 sha256sum) > "$scratch/.sums" && sha256sum --quiet -c "$scratch/.sums"; then
  echo "  $(wc -l < "$scratch/.sums") archived files match the live files"
else
  echo "  some archived files differ from the live files (expected only if data changed after the archive)"; mismatch=1
fi
[ "$mismatch" = 0 ] && echo "Restore check passed." || { echo "Restore check found differences."; exit 1; }
