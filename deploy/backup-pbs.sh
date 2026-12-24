#!/usr/bin/env bash
# Sends the newest complete backup set to a Proxmox Backup Server, encrypted on this computer, and reads it back.
#   backup-pbs.sh              nightly: the set, then its manifest and database read back; once a week everything
#   backup-pbs.sh --check      read everything back now
# If the copy of the night before is gone from the server, something there deletes copies. Every night then ends as
# failed, so that the monitor reports it, until somebody has looked and run --check.
# Settings: .env.pbs beside the active settings, written by backup-pbs-setup.sh. Its login may add and read, not
# delete: how long copies are kept is decided on the server.
# The key in ATLAS_PBS_KEY opens the copies. It lies on this computer, so it must ALSO be kept somewhere else:
# without it nobody can open them once this computer is gone.
set -Eeuo pipefail; umask 077
CONFIG=${ATLAS_CONFIG_DIR:-$HOME/.config/atlas-release} SRC=${ATLAS_BACKUP_DIR:-$HOME/Backups/ielts-atlas} STATE=${ATLAS_STATE_DIR:-$HOME/.local/state/atlas}
no() { echo "backup-pbs: $*" >&2; exit 1; }
say() { [ ! -t 1 ] || echo "   $(date +%H:%M) $*"; } # only for somebody who is watching
[ $# = 0 ] || [ "$*" = --check ] || no "usage: backup-pbs.sh [--check]"
settings=$CONFIG/.env.pbs; [ -f "$settings" ] || no "not set up yet: run deploy/backup-pbs-setup.sh"
[ "$(stat -c %a "$settings")" = 600 ] || no "$settings must be readable by its owner only (chmod 600)"
set -a; . "$settings"; set +a
: "${PBS_REPOSITORY:?}" "${PBS_PASSWORD:?}" "${PBS_FINGERPRINT:?}" "${ATLAS_PBS_KEY:?}"
NS=${ATLAS_PBS_NAMESPACE:-atlas} ID=${ATLAS_PBS_ID:-ielts-atlas}
[ -f "$ATLAS_PBS_KEY" ] || no "the key $ATLAS_PBS_KEY is not there. Bring it back from where you keep it; a new key cannot open the old copies"

manifest=$(find "$SRC" -maxdepth 1 -name 'manifest-*.sha256' -printf '%f\n' | sort | tail -1); [ -n "$manifest" ] || no "there is no complete backup set in $SRC"
stamp=${manifest#manifest-}; stamp=${stamp%.sha256}; dump=atlas-$stamp.dump
say "checking the set of $stamp on this computer"
(cd "$SRC" && sha256sum --quiet -c "$manifest") || no "the set on this computer does not match its manifest. Nothing was sent"
exec 9>"$SRC/.pbs.lock"; flock -n 9 || no "another copy is running"
find "$SRC" -maxdepth 1 -type d -name '.pbs.??????' -exec rm -rf -- {} + # left by a run that was killed
W=$(mktemp -d "$SRC/.pbs.XXXXXX"); trap 'rm -rf -- "${W:?}"' EXIT; mkdir "$W/set" "$W/back"
# The time of the set is the time of its copy there, so the same set is never sent twice.
seconds() { date -d "${1:0:10} ${1:11:2}:${1:13:2}:${1:15:2}" +%s; }
when=$(seconds "$stamp")
snapshot=host/$ID/$(date -u -d "@$when" +%Y-%m-%dT%H:%M:%SZ)
client() { proxmox-backup-client "$@" --ns "$NS" 9>&-; }

client snapshot list --output-format json >"$W/list" 2>"$W/log" || {
  tail -3 "$W/log" >&2
  ! grep -q ENOENT "$W/log" || no "the place of Atlas on the server is GONE, with all its copies. Find out what deleted it, then run backup-pbs-setup.sh again"
  no "the server did not answer or refused the login. Nothing was sent"
}
there() { tr -d ' \n' <"$W/list" | tr '{' '\n' | grep -F "\"backup-id\":\"$ID\"" | grep -qE "\"backup-time\":$(seconds "$1")([,}]|$)"; }
last=$(cut -d' ' -f1 "$STATE/last-pbs-copy" 2>/dev/null || true) gone=''
[ -z "$last" ] || there "$last" || gone=$last
if there "$stamp"; then sent="was there already"
else
  # Hard links: the files of this one set together, without a second copy of 4 GB.
  while IFS= read -r f; do ln "$SRC/$f" "$W/set/$f"; done < <(cut -c67- "$SRC/$manifest"; echo "$manifest")
  say "sending it, encrypted"
  client backup "set.pxar:$W/set" --backup-type host --backup-id "$ID" --backup-time "$when" --keyfile "$ATLAS_PBS_KEY" --crypt-mode encrypt >"$W/log" 2>&1 || { tail -5 "$W/log" >&2; no "the server did not take the set"; }
  sent=$(sed -nE 's/^set\.pxar: had to (backup|upload) ([0-9.]+ [KMGT]?i?B) of ([0-9.]+ [KMGT]?i?B).*/\2 of \3 sent/p' "$W/log" | tail -1)
fi

back() { client restore "$snapshot" set.pxar "$W/back" --keyfile "$ATLAS_PBS_KEY" --allow-existing-dirs true --ignore-ownership true "$@" >"$W/log" 2>&1 || { tail -5 "$W/log" >&2; no "the copy of $stamp could not be read back"; }; }
full=$STATE/last-pbs-check
if [ "${1:-}" = --check ] || [ -z "$(find "$full" -mtime -7 2>/dev/null)" ]; then
  need=$(cd "$SRC" && cut -c67- "$manifest" | tr '\n' '\0' | du -ck --files0-from=- | tail -1 | cut -f1)
  [ "$(df --output=avail -k "$W" | tail -1)" -gt $((need + 5 * 1024 * 1024)) ] || no "not enough room here to read the whole set back"
  say "reading everything back"
  back; read=everything
else back --pattern "$manifest" --pattern "$dump"; read="manifest and database"; fi
cmp -s "$SRC/$manifest" "$W/back/$manifest" || no "the copy of $stamp has another manifest"
(cd "$W/back" && if [ "$read" = everything ]; then cat "$manifest"; else grep -F "  $dump" "$manifest"; fi | sha256sum --quiet -c -) || no "the copy of $stamp is DAMAGED"
[ -z "$gone" ] || [ "${1:-}" = --check ] || no "the copy of $gone is GONE from the server: something there deletes them. The set of $stamp was sent and can be read, but may go the same way. Look at the prune and sync jobs there, then run backup-pbs.sh --check"
mkdir -p "$STATE"; printf '%s %s\n' "$stamp" "$(date -Is)" | tee "$STATE/last-pbs-copy" >"$STATE/last-copy"
[ "$read" != everything ] || cp "$STATE/last-copy" "$full"
echo "Set $stamp is on the backup server (${sent:-sent}); $read read back and right"
