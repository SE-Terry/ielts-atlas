#!/usr/bin/env bash
# One IELTS Atlas backup set. It lands in $ATLAS_BACKUP_DIR (default ~/Backups/ielts-atlas, mode 700), never in Git:
#   atlas-<stamp>.dump         the whole database: accounts, study records, catalogue, AI expenses (every run)
#   config-<stamp>.tar.gz      the settings the services run with, units with their drop-ins, the start guard,
#                              Tailscale routes, model profiles, reports, which release was running (every run)
#   <group>-<fingerprint>.tar[.gz]   files, written only when something in them changed:
#     data        educational assets, exports, manifests, uploads, Legacy MsG
#     ai          Speaking recordings, rubric, calibration
#     education   the private study package and its positions file
#     library     textbooks and their recordings
#   history-<fingerprint>.bundle     every branch and tag of the repository, those never pushed included
#   manifest-<stamp>.sha256    the files that together are this set, with their checksums
# More groups: $ATLAS_BACKUP_GROUPS, a file with lines "<name> <base directory> <path>…".
#
#   backup.sh                everything
#   backup.sh database       only the database, checked the same way; prints the file
#   backup.sh old            lists what no set of the last $ATLAS_BACKUP_KEEP_DAYS (14) days needs
#
# It deletes nothing. Removing old files is a decision of the operator; "old" says which ones may go.
# This is a copy on the same computer. It helps against a mistake, not against the loss of the computer: see
# deploy/backup-pbs.sh and deploy/backup-copy.sh for that. The files hold passwords, keys and private material.
set -Eeuo pipefail; umask 077
CONFIG=${ATLAS_CONFIG_DIR:-$HOME/.config/atlas-release} RELEASES=${ATLAS_HOME:-$HOME/atlas} UNITS=${ATLAS_UNITS:-$HOME/.config/systemd/user}
REPO=${ATLAS_REPOSITORY:-$HOME/Project/ielts-atlas} DEST=${ATLAS_BACKUP_DIR:-$HOME/Backups/ielts-atlas}
CONTAINER=${ATLAS_PG_CONTAINER:-ielts-atlas-postgres-1} PGUSER=${ATLAS_PG_USER:-atlas} DB=${ATLAS_DATABASE:-atlas}
STAMP=$(date +%Y-%m-%d_%H%M%S)
mkdir -p "$DEST/.work"; chmod 700 "$DEST"; W=$DEST/.work

if [ "${1:-}" = old ]; then
  days=${ATLAS_BACKUP_KEEP_DAYS:-14}
  find "$DEST" -maxdepth 1 -name 'manifest-*.sha256' -mtime "-$days" -exec cat {} + | cut -c67- | sort -u >"$W/needed"
  [ -s "$W/needed" ] || { echo "no complete set in the last $days days: nothing may go" >&2; exit 1; }
  find "$DEST" -maxdepth 1 -type f -mtime "+$days" \( -name '*.dump' -o -name '*.tar' -o -name '*.tar.gz' -o -name '*.bundle' -o -name 'manifest-*' \) -printf '%f\t%s bytes\t%TF\n' | sort | awk -F'\t' 'NR==FNR{n[$0];next} !($1 in n)' "$W/needed" -
  exit 0
fi

exec 9>"$DEST/.lock"; flock -n 9 || { echo "another backup is running" >&2; exit 1; }
trap 'echo "BACKUP FAILED at line $LINENO: no manifest was written, the last complete set is unchanged" >&2' ERR
setting() { { cat "$CONFIG"/.env "$CONFIG"/.env.ai "$CONFIG"/.env.admin 2>/dev/null || true; } | sed -n "s/^$1=//p" | tail -1; }
pg() { docker exec -i "$CONTAINER" "$@"; }
# Unfinished files have one fixed name each in .work and are overwritten by the next run.
finish() { sync "$W/$1"; mv "$W/$1" "$DEST/$1"; }

# 1. The database. It counts only after its list of contents could be read back.
d=atlas-$STAMP.dump
pg pg_dump -U "$PGUSER" -d "$DB" --format=custom --compress=6 >"$W/dump"
pg pg_restore --list <"$W/dump" >"$W/contents"
grep -q "TABLE DATA public user " "$W/contents"; grep -q "TABLE DATA public migrations " "$W/contents"
sync "$W/dump"; mv "$W/dump" "$DEST/$d"
if [ "${1:-}" = database ]; then echo "$DEST/$d"; exit 0; fi
[ $# = 0 ] || { echo "usage: backup.sh [database|old]" >&2; exit 2; }
files=("$d")

# 2. What the services run with: the active settings, not those of a checkout. Read in place, so no second copy of a key is made.
[ -f "$CONFIG/.env" ] || { echo "no active settings in $CONFIG" >&2; false; }
count() { pg psql -XAtq -U "$PGUSER" -d "$DB" -c "$1"; }
mkdir -p "$W/about"
printf '{"stamp":"%s","release":"%s","migrations":%s,"postgres":"%s","node":"%s"}\n' "$STAMP" "$(basename "$(readlink -f "$RELEASES/current")")" \
  "$(count 'select count(*) from migrations')" "$(count 'show server_version')" "$(node --version)" >"$W/about/release.json"
"${ATLAS_TAILSCALE:-tailscale}" serve status --json >"$W/about/tailscale-serve.json" 2>/dev/null || echo '{}' >"$W/about/tailscale-serve.json"
(cd "$CONFIG" && find . -maxdepth 1 -name '.env*' -type f) | sort >"$W/settings.list"
(cd "$UNITS" && find . -path './atlas-*' -type f \( -name '*.service' -o -name '*.timer' -o -name '*.conf' \)) | sort >"$W/units.list"
[ -s "$W/units.list" ] || { echo "no units of Atlas in $UNITS" >&2; false; }
c=config-$STAMP.tar
tar -cf "$W/$c" -C "$W/about" --transform 's,^\./,,' ./release.json ./tailscale-serve.json
tar -rf "$W/$c" -C "$CONFIG" --transform 's,^\./,settings/,' -T "$W/settings.list"
tar -rf "$W/$c" -C "$UNITS" --transform 's,^\./,systemd/,' -T "$W/units.list"
[ -d "$RELEASES/bin" ] && tar -rf "$W/$c" -C "$RELEASES" bin
[ -d "$REPO/reports" ] && tar -rf "$W/$c" -C "$REPO" reports
[ -f "$REPO/docker-compose.yml" ] && tar -rf "$W/$c" -C "$REPO" docker-compose.yml
model=${LLAMA_SWAP_CONFIG:-/mnt/data/llama-swap/config.yaml}
[ -f "$model" ] && tar -rf "$W/$c" -C "$(dirname "$model")" --transform 's,^,models/llama-swap-,' "$(basename "$model")"
gzip -f "$W/$c"; tar -tzf "$W/$c.gz" >"$W/contents"; grep -qx 'settings/.env' "$W/contents"
finish "$c.gz"; files+=("$c.gz")

# 3. Files. A group is written again only when a name, a size or a time in it changed.
note=""
group() { # <name> <gz|plain> <base> <path>…
  local name=$1 how=$2 base=$3 ext=tar.gz fp f d; shift 3
  local -a have=() flag=(-z)
  for d in "$@"; do if [ -e "$base/$d" ]; then have+=("$d"); fi; done
  if [ ${#have[@]} = 0 ]; then note+=" $name:absent"; return 0; fi
  if [ "$how" = plain ]; then ext=tar flag=(); fi
  fp=$(cd "$base" && find "${have[@]}" -type f -printf '%p\t%s\t%T@\n' | LC_ALL=C sort | sha256sum | cut -c1-16)
  f=$name-$fp.$ext
  if [ -e "$DEST/$f" ]; then touch "$DEST/$f"; note+=" $name:unchanged"
  else tar "${flag[@]}" -cf "$W/$f" -C "$base" "${have[@]}"; tar "${flag[@]}" -tf "$W/$f" >/dev/null; finish "$f"; note+=" $name:written"; fi
  files+=("$f")
}
DATA=$(setting DATASET_ROOT) STORE=$(setting AI_STORAGE_PATH) EDU=$(setting EDUCATION_PACKAGE_ROOT) LIB=$(setting TEXTBOOK_ROOT)
# A folder that the settings name and that is gone is a failure, not a smaller backup.
for p in "$DATA" "$STORE" "$EDU" "$LIB"; do [ -z "$p" ] || [ -d "$p" ] || { echo "$p is in the settings but not there" >&2; false; }; done
if [ -n "$DATA" ]; then group data gz "$(dirname "$DATA")" "$(basename "$DATA")" "Legacy MsG"; fi
if [ -n "$STORE" ]; then group ai gz "$STORE" recordings rubric calibration; fi
if [ -n "$EDU" ]; then e=$(dirname "$EDU"); group education gz "$(dirname "$e")" "$(basename "$e")"; fi
if [ -n "$LIB" ]; then group library plain "$(dirname "$LIB")" "$(basename "$LIB")"; fi
if [ -n "${ATLAS_BACKUP_GROUPS:-}" ]; then
  while read -r name base paths; do
    if [[ -z "$name" || "$name" = \#* ]]; then continue; fi
    [[ "$name" =~ ^[a-z][a-z0-9_]*$ && -d "$base" && -n "$paths" ]] || { echo "unusable line in ATLAS_BACKUP_GROUPS: $name" >&2; false; }
    read -ra list <<<"$paths"; group "$name" gz "$base" "${list[@]}"
  done <"$ATLAS_BACKUP_GROUPS"
fi

# 4. The repository, private branches included.
if git -C "$REPO" rev-parse --git-dir >/dev/null 2>&1; then
  h=history-$(git -C "$REPO" for-each-ref --format='%(objectname) %(refname)' | sha256sum | cut -c1-16).bundle
  if [ -e "$DEST/$h" ]; then touch "$DEST/$h"; note+=" history:unchanged"
  else git -C "$REPO" bundle create --quiet "$W/$h" --all; git -C "$REPO" bundle verify --quiet "$W/$h" >/dev/null 2>&1; finish "$h"; note+=" history:written"; fi
  files+=("$h")
fi

# 5. The manifest is last: without one it is not a set.
(cd "$DEST" && sha256sum "${files[@]}") >"$W/manifest"; sync "$W/manifest"; mv "$W/manifest" "$DEST/manifest-$STAMP.sha256"
echo "Backup $STAMP complete: ${#files[@]} files, $(cd "$DEST" && du -ch "${files[@]}" | tail -1 | cut -f1);$note"
