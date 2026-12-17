#!/usr/bin/env bash
# Nightly backup of IELTS Atlas learner data: a compressed PostgreSQL dump (accounts,
# sessions, answers, cards, bookmarks and the catalogue) plus any learner uploads.
# Keeps the last $KEEP_DAYS days. Backups are private: they contain learner data.
set -euo pipefail
cd "$(dirname "$0")/.."
DEST="${ATLAS_BACKUP_DIR:-$HOME/Backups/ielts-atlas}"
KEEP_DAYS="${ATLAS_BACKUP_KEEP_DAYS:-14}"
STAMP="$(date +%Y-%m-%d_%H%M)"
umask 077
mkdir -p "$DEST"
chmod 700 "$DEST"

tmp="$DEST/.atlas-$STAMP.dump.partial"
docker compose exec -T postgres pg_dump -U atlas -d atlas --format=custom --compress=6 > "$tmp"
# A dump that pg_restore cannot list is not a backup.
docker compose exec -T postgres pg_restore --list < "$tmp" > /dev/null
mv "$tmp" "$DEST/atlas-$STAMP.dump"

# Learner uploads (future feature). The imported catalogue files are not copied:
# they can be rebuilt from the dataset export.
if [ -d data/uploads ]; then
  tar -C data -czf "$DEST/uploads-$STAMP.tar.gz" uploads
fi

find "$DEST" -maxdepth 1 -type f \( -name 'atlas-*.dump' -o -name 'uploads-*.tar.gz' \) -mtime "+$KEEP_DAYS" -delete
find "$DEST" -maxdepth 1 -name '.atlas-*.partial' -mmin +60 -delete
echo "Backup written: $DEST/atlas-$STAMP.dump ($(du -h "$DEST/atlas-$STAMP.dump" | cut -f1))"
