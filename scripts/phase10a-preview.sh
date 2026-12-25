#!/usr/bin/env bash
# Phase 10 preview and browser-test stack: the integrated candidate with the real educational package. Loopback only: 3720 (web), 3721 (API), 3722 (portal), 3723
# (portal API). Own database atlas_e2e_d10, copied from the published catalogue template without
# accounts; synthetic learners and exam material; scripted AI. No model, no paid call, no production.
# The private inputs are named by EDUCATION_PACKAGE_ROOT, EDUCATION_OFFSETS_FILE, PHASE10_VISUALS_V1,
# PHASE10C1_PACKAGE_ROOT and PHASE10_ASSET_ROOT (the published pictures).
#   scripts/phase10a-preview.sh db      recreate the database, learners and records
#   scripts/phase10a-preview.sh build   the sites and APIs, addressed to these ports
#   scripts/phase10a-preview.sh serve   API, worker, web and portal (Ctrl-C stops them)
# Credentials stay in apps/web/e2e/.auth (ignored by Git, mode 600).
set -euo pipefail; umask 077
cd "$(dirname "$0")/.."
[ "$(docker inspect -f '{{index .Config.Labels "atlas.isolation"}}' atlas-phase7-test)" = phase7 ] || { echo "atlas-phase7-test is not the isolated container" >&2; exit 1; }
DB=atlas_e2e_d10 TEMPLATE=atlas_p9_catalogue AUTH=apps/web/e2e/.auth ASSETS="$PWD/data/p10a-assets" STORAGE="$PWD/data/p10a-storage"
sql() { docker exec atlas-phase7-test psql -XAtq -v ON_ERROR_STOP=1 -U atlas_p7 "$@"; }
PW=$(cat "${PHASE8_DB_PASS_FILE:-$HOME/.config/ielts-atlas-phase7/db.pass}")
export DATABASE_URL="postgresql://atlas_p7:$PW@127.0.0.1:55491/$DB" ASSET_ROOT="$ASSETS" DATASET_ROOT=/nonexistent TEXTBOOK_ROOT="${TEXTBOOK_ROOT:-/mnt/data/ielts-atlas/phase6f/library}" EXAM_SYNTHETIC=true
export API_PORT=3721 AUTH_BASE_URL=http://127.0.0.1:3720 ALLOWED_ORIGINS=http://127.0.0.1:3720 ALLOW_SIGNUP=false AI_STORAGE_PATH="$STORAGE" EDUCATION_PACKAGE_ROOT="${EDUCATION_PACKAGE_ROOT:?the private package}" EDUCATION_OFFSETS_FILE="${EDUCATION_OFFSETS_FILE:?the corrected positions}"
unset EDUCATION_TEST_PIN # the real package only
mkdir -p "$AUTH" "$ASSETS" "$STORAGE" data/p10a-staging
[ -f "$AUTH/p10a-secret" ] || openssl rand -hex 32 >"$AUTH/p10a-secret"
AUTH_SECRET=$(cat "$AUTH/p10a-secret"); export AUTH_SECRET
case "${1:-}" in
  db)
    # The template holds no person. Check it first: the old copy is dropped next.
    [ "$(sql -d "$TEMPLATE" -c 'select count(*) from "user"')" = 0 ] || { echo "$TEMPLATE is missing or holds accounts" >&2; exit 1; }
    sql -d postgres -c "drop database if exists $DB with (force)" -c "create database $DB template $TEMPLATE"
    # Published files are read through hard links; synthetic files are new files beside them.
    cp -aln "${ATLAS_SOURCE_ASSETS:-/home/terry/Project/ielts-atlas/data/attachments}/." "$ASSETS/" 2>/dev/null || true
    node --import tsx packages/database/migrate.ts >/dev/null
    # The dictionaries for the word look-up, if their files are named.
    [ -z "${SIMPLE_DICTIONARY:-}" ] || node --import tsx scripts/import-simple-dictionary.ts "$SIMPLE_DICTIONARY" >/dev/null
    [ -z "${WORDNET:-}" ] || node --import tsx scripts/import-wordnet.ts "$WORDNET" >/dev/null
    ASSET_ROOT="${PHASE10_ASSET_ROOT:?the published pictures}" node --import tsx scripts/phase10d-publish.ts --database "$DB" >/dev/null
    : >"$AUTH/p10a-learners.json"
    for who in learner fresh sitter speaker mobile owner; do
      P=$(openssl rand -hex 24)
      printf '%s' "$P" | node --import tsx packages/database/provision.ts "p10a-$who@atlas.invalid" "Synthetic ${who^}" >/dev/null
      printf '{"who":"%s","email":"p10a-%s@atlas.invalid","password":"%s"}\n' "$who" "$who" "$P" >>"$AUTH/p10a-learners.json"
    done
    node --import tsx scripts/exam-preview-seed.ts
    node --import tsx scripts/phase10a-preview-seed.ts
    node --import tsx scripts/admin-owner.ts p10a-owner@atlas.invalid >/dev/null
    ;;
  build)
    # The API addresses are fixed when each site is built; these are the preview's own.
    API_INTERNAL_URL=http://127.0.0.1:3721 node_modules/.bin/turbo run build --filter=@atlas/web --filter=@atlas/api --concurrency=2 --force
    ADMIN_API_INTERNAL_URL=http://127.0.0.1:3723 node_modules/.bin/turbo run build --filter=@atlas/admin --force
    ;;
  serve)
    AI=(AI_ENABLED=true AI_TEST_PROVIDERS=scripted AI_TUTOR_ENABLED=true COMPANION_ENABLED="${COMPANION_ENABLED:-true}" COMPANION_USERS="*" SPEAKING_AUDIO_ENABLED=true AI_WRITING_ENABLED=true AI_SPEAKING_ENABLED=true GEMINI_AUDIO_ENABLED=true AI_BETA_USERS='*' AI_USER_DAILY_TUTOR_MESSAGES=500 COMPANION_SCRIPT_MS="${COMPANION_SCRIPT_MS:-2500}")
    trap 'kill $(jobs -p) 2>/dev/null' EXIT
    env "${AI[@]}" node apps/api/dist/main.js &
    env "${AI[@]}" AI_JOB_LEASE_SECONDS=30 LOCAL_AI_CONTEXT_TOKENS=65536 node --import tsx apps/worker/src/main.ts &
    (cd apps/web && exec env API_INTERNAL_URL=http://127.0.0.1:3721 ATLAS_PUBLIC_URL= ATLAS_EDGE_SECRET= node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3720) &
    if grep -qs 'http://127.0.0.1:3723' apps/admin/.next/routes-manifest.json; then
      [ -f "$AUTH/p10a-admin-secret" ] || openssl rand -hex 32 >"$AUTH/p10a-admin-secret"
      env "${AI[@]}" ADMIN_AUTH_SECRET="$(cat "$AUTH/p10a-admin-secret")" ADMIN_API_PORT=3723 ADMIN_ORIGIN=http://127.0.0.1:3722 ADMIN_STAGING_ROOT="$PWD/data/p10a-staging" LEARNER_WEB_URL=http://127.0.0.1:3720 LEARNER_API_URL=http://127.0.0.1:3721 node apps/api/dist/admin.js &
      (cd apps/admin && exec env ADMIN_API_INTERNAL_URL=http://127.0.0.1:3723 node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3722) &
    fi
    wait -n
    ;;
  *) echo "usage: $0 db|build|serve" >&2; exit 2 ;;
esac
