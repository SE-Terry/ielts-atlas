#!/usr/bin/env bash
# IELTS Atlas backup. Everything lands in $ATLAS_BACKUP_DIR (default ~/Backups/ielts-atlas,
# mode 700), never in the repository. Each run writes:
#   atlas-<stamp>.dump        PostgreSQL: accounts, learner data, published catalogue (nightly)
#   config-<stamp>.tar.gz     .env, .env.web, atlas systemd units, Tailscale Serve config,
#                             reports/ (import and validation provenance), dataset manifests (nightly)
#   data-<fingerprint>.tar.gz data/ (educational assets, exports, manifests, learner uploads)
#                             and Legacy MsG/, only when their contents changed
# and, in $ATLAS_AI_BACKUP_DIR (default /mnt/data/ielts-atlas-backups: recordings can grow and
# the root disk is nearly full):
#   ai-<fingerprint>.tar.gz   Speaking recordings, the rubric extraction and calibration
#                             transcripts from AI_STORAGE_PATH, only when they changed
# Assessments, reviews, events, transcripts, the rubric registry and AI preferences are tables:
# they are in the database dump.
# Keeps $KEEP_DAYS days of nightly files and the $KEEP_DATA newest data archives.
# Contains secrets and private study material: keep the folder private and off Git.
set -euo pipefail
cd "$(dirname "$0")/.."
DEST="${ATLAS_BACKUP_DIR:-$HOME/Backups/ielts-atlas}"
KEEP_DAYS="${ATLAS_BACKUP_KEEP_DAYS:-14}"
KEEP_DATA="${ATLAS_BACKUP_KEEP_DATA:-3}"
STAMP="$(date +%Y-%m-%d_%H%M)"
umask 077
mkdir -p "$DEST"
chmod 700 "$DEST"

# 1. Database, written to a partial file and checked before it counts.
tmp="$DEST/.atlas-$STAMP.dump.partial"
docker compose exec -T postgres pg_dump -U atlas -d atlas --format=custom --compress=6 > "$tmp"
docker compose exec -T postgres pg_restore --list < "$tmp" > /dev/null
mv "$tmp" "$DEST/atlas-$STAMP.dump"

# 2. Configuration and provenance.
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/systemd" "$work/tailscale"
cp ~/.config/systemd/user/atlas-*.service ~/.config/systemd/user/atlas-*.timer "$work/systemd/" 2>/dev/null || true
tailscale serve status --json > "$work/tailscale/serve.json" 2>/dev/null || true
# Model configuration metadata (llama-swap profiles: which models, context sizes, GPU layers).
mkdir -p "$work/models"
cp "${LLAMA_SWAP_CONFIG:-/mnt/data/llama-swap/config.yaml}" "$work/models/llama-swap-config.yaml" 2>/dev/null || true
config_items=(.env)
[ -f .env.web ] && config_items+=(.env.web)
[ -f .env.ai ] && config_items+=(.env.ai)
[ -d reports ] && config_items+=(reports)
[ -f data/sources.json ] && config_items+=(data/sources.json)
tar -czf "$DEST/config-$STAMP.tar.gz" "${config_items[@]}" -C "$work" systemd tailscale models

# 3. Educational files and learner uploads, only when something changed.
data_items=(data)
[ -d "Legacy MsG" ] && data_items+=("Legacy MsG")
fingerprint="$(find "${data_items[@]}" -type f -printf '%P\t%s\t%T@\n' | LC_ALL=C sort | sha256sum | cut -c1-16)"
if [ -e "$DEST/data-$fingerprint.tar.gz" ]; then
  touch "$DEST/data-$fingerprint.tar.gz"
  data_note="unchanged (data-$fingerprint.tar.gz)"
else
  tar -czf "$DEST/.data-$fingerprint.partial" "${data_items[@]}"
  mv "$DEST/.data-$fingerprint.partial" "$DEST/data-$fingerprint.tar.gz"
  data_note="written (data-$fingerprint.tar.gz, $(du -h "$DEST/data-$fingerprint.tar.gz" | cut -f1))"
fi

# 4. AI files (private learner recordings, licensed rubric text): only when something changed.
AI_STORE="$(grep -h '^AI_STORAGE_PATH=' .env.ai .env 2>/dev/null | tail -1 | cut -d= -f2-)"
AI_STORE="${AI_STORE:-/mnt/data/ielts-atlas}"
AI_DEST="${ATLAS_AI_BACKUP_DIR:-/mnt/data/ielts-atlas-backups}"
ai_note="nothing to back up"
ai_items=()
for d in recordings rubric calibration; do [ -d "$AI_STORE/$d" ] && ai_items+=("$d"); done
if [ ${#ai_items[@]} -gt 0 ]; then
  mkdir -p "$AI_DEST" && chmod 700 "$AI_DEST"
  ai_fp="$(cd "$AI_STORE" && find "${ai_items[@]}" -type f -printf '%P\t%s\t%T@\n' | LC_ALL=C sort | sha256sum | cut -c1-16)"
  if [ -e "$AI_DEST/ai-$ai_fp.tar.gz" ]; then
    touch "$AI_DEST/ai-$ai_fp.tar.gz"
    ai_note="unchanged (ai-$ai_fp.tar.gz)"
  else
    tar -czf "$AI_DEST/.ai-$ai_fp.partial" -C "$AI_STORE" "${ai_items[@]}"
    tar -tzf "$AI_DEST/.ai-$ai_fp.partial" > /dev/null
    mv "$AI_DEST/.ai-$ai_fp.partial" "$AI_DEST/ai-$ai_fp.tar.gz"
    ai_note="written (ai-$ai_fp.tar.gz, $(du -h "$AI_DEST/ai-$ai_fp.tar.gz" | cut -f1))"
  fi
  ls -1t "$AI_DEST"/ai-*.tar.gz 2>/dev/null | tail -n "+$((KEEP_DATA + 1))" | xargs -r rm -f
fi

# Retention.
find "$DEST" -maxdepth 1 -type f \( -name 'atlas-*.dump' -o -name 'config-*.tar.gz' -o -name 'uploads-*.tar.gz' \) -mtime "+$KEEP_DAYS" -delete
ls -1t "$DEST"/data-*.tar.gz 2>/dev/null | tail -n "+$((KEEP_DATA + 1))" | xargs -r rm -f
find "$DEST" -maxdepth 1 -name '.*partial' -mmin +120 -delete

echo "Backup $STAMP: database $(du -h "$DEST/atlas-$STAMP.dump" | cut -f1), config $(du -h "$DEST/config-$STAMP.tar.gz" | cut -f1), data $data_note, ai $ai_note"
