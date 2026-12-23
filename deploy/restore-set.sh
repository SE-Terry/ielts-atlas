#!/usr/bin/env bash
# Opens one backup set into an empty folder and checks it, on any computer with bash, tar, git and gpg.
#   restore-set.sh <folder with the set, encrypted or not> <empty folder> [stamp, default the newest]
# It writes nowhere else: no database, no service, no live file. What comes next is in docs/disaster-recovery.md.
set -Eeuo pipefail; umask 077
from=$(realpath "${1:?the folder with the backup}"); out=${2:?an empty folder}; want=${3:-}
mkdir -p "$out"; [ -z "$(ls -A "$out")" ] || { echo "$out is not empty" >&2; exit 1; }
out=$(realpath "$out"); mkdir "$out/set"
fetch() { if [ -f "$from/$1" ]; then cp "$from/$1" "$out/set/$1"; elif [ -f "$from/$1.gpg" ]; then gpg --batch --quiet --output "$out/set/$1" --decrypt "$from/$1.gpg"; else echo "missing in the backup: $1" >&2; return 1; fi; }
if [ -z "$want" ]; then want=$(find "$from" -maxdepth 1 -name 'manifest-*' -printf '%f\n' | sed -nE 's/^manifest-(.*)\.sha256(\.gpg)?$/\1/p' | sort | tail -1); fi
[ -n "$want" ] || { echo "no complete set in $from" >&2; exit 1; }
fetch "manifest-$want.sha256"
while IFS= read -r f; do
  [[ "$f" =~ ^[a-z][a-z0-9_]*-[0-9a-f_-]+\.(dump|tar|tar\.gz|bundle)$ ]] || { echo "unexpected name in the manifest" >&2; exit 1; }
  fetch "$f"
done < <(cut -c67- "$out/set/manifest-$want.sha256")
(cd "$out/set" && sha256sum --quiet -c "manifest-$want.sha256"); echo "every file matches the manifest of $want"
for f in "$out"/set/*.tar "$out"/set/*.tar.gz; do
  [ -e "$f" ] || continue
  g=$(basename "$f"); g=${g%%-*}; mkdir "$out/$g"; tar --no-same-owner -xf "$f" -C "$out/$g"; echo "  $g: $(find "$out/$g" -type f | wc -l) files"
done
for f in "$out"/set/history-*.bundle; do
  [ -e "$f" ] || continue
  git clone --quiet --mirror "$f" "$out/history.git"; echo "  history: $(git -C "$out/history.git" for-each-ref | wc -l) branches and tags"
done
cat "$out/config/release.json"
echo "Database file: $out/set/atlas-$want.dump (this script does not restore it)"
