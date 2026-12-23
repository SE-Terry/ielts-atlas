#!/usr/bin/env bash
# Copies the newest complete backup set to another place, encrypted. Only additions: nothing there is changed or deleted.
#   backup-copy.sh <mounted folder> [--check-all]
# ATLAS_BACKUP_RECIPIENT  fingerprint of the public key. Its private half must NOT be on this computer: whoever takes
#                         this computer over can then add backups but read none.
# It refuses a folder on this computer's own disks and anything that belongs to Frigate. ATLAS_COPY_REHEARSAL=1 allows
# the first, and a private key on this computer, for made-up data; the result says so.
# --check-all reads every file of the destination again and compares it with its recorded checksum (weekly).
set -Eeuo pipefail; umask 077
SRC=${ATLAS_BACKUP_DIR:-$HOME/Backups/ielts-atlas}; to=${1:?the mounted folder}; KEY=${ATLAS_BACKUP_RECIPIENT:?the fingerprint of the public key}
STATE=${ATLAS_STATE_DIR:-$HOME/.local/state/atlas}; rehearsal=${ATLAS_COPY_REHEARSAL:-}
no() { echo "backup-copy: $*. Nothing was copied." >&2; exit 1; }
[[ "$KEY" =~ ^[0-9A-Fa-f]{40}$ ]] || no "give the whole fingerprint of the key, 40 characters"
gpg --batch --list-keys "$KEY" >/dev/null 2>&1 || no "the public key is not here"
if [ -z "$rehearsal" ] && gpg --batch --list-secret-keys "$KEY" >/dev/null 2>&1; then no "the private key is on this computer: keep it elsewhere"; fi
[ -d "$to" ] || no "$to is not there: is it mounted?"
to=$(realpath "$to"); read -r kind source < <(findmnt -no FSTYPE,SOURCE -T "$to")
case "${source,,} ${to,,}" in *frigate*) no "that storage belongs to Frigate";; esac
label="outside this computer's own disks"
case "$kind" in
  nfs|nfs4|cifs|fuse.sshfs) ;;
  *) [ -n "$rehearsal" ] || no "$to is on a disk of this computer ($kind)"; label="REHEARSAL on this computer: not a disaster copy";;
esac
manifest=$(find "$SRC" -maxdepth 1 -name 'manifest-*.sha256' | sort | tail -1); [ -n "$manifest" ] || no "there is no complete backup set in $SRC"
(cd "$SRC" && sha256sum --quiet -c "$manifest") || no "the set on this computer does not match its manifest"
stamp=$(basename "$manifest" .sha256); stamp=${stamp#manifest-}
index=$to/SHA256SUMS new=0 kept=0
exec 9>"$to/.lock"; flock -n 9 || no "another copy is running"
touch "$index"
send() { # <file name>: encrypted, read back from the destination, only then named and recorded
  local f=$1.gpg sum back
  if [ -e "$to/$f" ] && grep -qF "  $f" "$index"; then kept=$((kept + 1)); return; fi
  sum=$(gpg --batch --trust-model always --compress-algo none --encrypt --recipient "$KEY" --output - "$SRC/$1" | tee "$to/.unfinished" | sha256sum | cut -c1-64)
  sync "$to/.unfinished"; back=$(dd if="$to/.unfinished" iflag=nocache bs=4M status=none | sha256sum | cut -c1-64)
  [ "$sum" = "$back" ] || { echo "backup-copy: $1 did not arrive as it was sent" >&2; exit 1; }
  mv "$to/.unfinished" "$to/$f"; echo "$sum  $f" >>"$index"; new=$((new + 1))
}
while IFS= read -r f; do send "$f"; done < <(cut -c67- "$manifest")
send "$(basename "$manifest")" # last: only with it is the set there complete
sync "$index"
if [ "${2:-}" = --check-all ]; then
  (cd "$to" && sha256sum --quiet -c SHA256SUMS) || { echo "backup-copy: DAMAGED files at the destination" >&2; exit 1; }
  echo "every file at the destination matches its checksum"
fi
if [ -z "$rehearsal" ]; then mkdir -p "$STATE"; printf '%s %s\n' "$stamp" "$(date -Is)" >"$STATE/last-copy"; fi
echo "Set $stamp is at the destination: $new new, $kept already there; $label"
