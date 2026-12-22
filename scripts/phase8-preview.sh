#!/usr/bin/env bash
# Phase 8 preview and browser-test stack. Loopback only, ports 3670 (web), 3671 (API), 3672
# (admin portal), 3673 (admin API); isolated
# database atlas_e2e_p8 with synthetic learners, synthetic exam material and scripted AI.
#   scripts/phase8-preview.sh db      recreate the database, learners and material
#   scripts/phase8-preview.sh build   the sites and APIs, addressed to these ports
#   scripts/phase8-preview.sh serve   API, worker and the built web app (Ctrl-C stops them)
# ATLAS_PREVIEW=release uses the real catalogue instead: database atlas_e2e_p99, private files from
# ATLAS_RELEASE_WORKSPACE, synthetic learners, scripted AI, and no synthetic approvals at all.
# Credentials stay in apps/web/e2e/.auth (ignored by Git, mode 600).
set -euo pipefail; umask 077
cd "$(dirname "$0")/.."
[ "$(docker inspect -f '{{index .Config.Labels "atlas.isolation"}}' atlas-phase7-test)" = phase7 ] || { echo "atlas-phase7-test is not the isolated container" >&2; exit 1; }
DB=atlas_e2e_p8 AUTH=apps/web/e2e/.auth ASSETS="$PWD/data/preview-assets" STORAGE="$PWD/data/preview-storage"
SOURCE_ASSETS="${ATLAS_SOURCE_ASSETS:-/home/terry/Project/ielts-atlas/data/attachments}"
TEXTBOOKS=/mnt/data/ielts-atlas/phase7 SYNTHETIC=true LEARNERS=p8-learners.json
if [ "${ATLAS_PREVIEW:-}" = release ]; then
  W=${ATLAS_RELEASE_WORKSPACE:?the private release workspace}
  DB=atlas_e2e_p99 ASSETS="$W/knowledge/assets" STORAGE="$W/storage" TEXTBOOKS=/mnt/data/ielts-atlas/phase6f/library SYNTHETIC=false LEARNERS=p99-learners.json
fi
PW=$(cat "${PHASE8_DB_PASS_FILE:-$HOME/.config/ielts-atlas-phase7/db.pass}")
export DATABASE_URL="postgresql://atlas_p7:$PW@127.0.0.1:55491/$DB" ASSET_ROOT="$ASSETS" DATASET_ROOT=/nonexistent TEXTBOOK_ROOT="$TEXTBOOKS" EXAM_SYNTHETIC="$SYNTHETIC"
export API_PORT=3671 AUTH_BASE_URL=http://127.0.0.1:3670 ALLOWED_ORIGINS=http://127.0.0.1:3670 ALLOW_SIGNUP=false AI_STORAGE_PATH="$STORAGE"
mkdir -p "$AUTH" "$ASSETS" "$STORAGE" data/preview-staging
[ -f "$AUTH/p8-secret" ] || openssl rand -hex 32 >"$AUTH/p8-secret"
AUTH_SECRET=$(cat "$AUTH/p8-secret"); export AUTH_SECRET
case "${1:-}" in
  db)
    if [ "$DB" = atlas_e2e_p99 ]; then
      # The rehearsed catalogue, without a single row that belongs to a person.
      # The template holds the published catalogue and no person. Check it first: the old copy is dropped next.
      TEMPLATE=${ATLAS_RELEASE_TEMPLATE:-atlas_p9_catalogue}
      [ "$(docker exec atlas-phase7-test psql -XAtq -U atlas_p7 -d "$TEMPLATE" -c 'select count(*) from "user"')" = 0 ] || { echo "$TEMPLATE is missing or holds accounts" >&2; exit 1; }
      docker exec atlas-phase7-test psql -XAtq -U atlas_p7 -d postgres -c "drop database if exists $DB with (force)" -c "create database $DB template $TEMPLATE"
      docker exec atlas-phase7-test psql -XAtq -v ON_ERROR_STOP=1 -U atlas_p7 -d "$DB" -c 'truncate "user", verification, ai_usage, ai_structured_attempts, admin_audit cascade' -c "do \$\$ begin if exists(select 1 from practices) or exists(select 1 from submission_revisions) or exists(select 1 from exam_certifications) or (select count(*) from wb_courses)=0 or (select count(*) from exam_evidence)=0 then raise 'unexpected rows after the purge'; end if; end \$\$"
    else
      docker exec atlas-phase7-test psql -XAtq -U atlas_p7 -d postgres -c "drop database if exists $DB with (force)" -c "create database $DB template atlas_p8_fixture"
      # Read-only sources become hard links; synthetic files are new files beside them.
      cp -aln "$SOURCE_ASSETS/." "$ASSETS/" 2>/dev/null || true
    fi
    : >"$AUTH/$LEARNERS"
    for who in learner mobile general other finisher owner; do
      P=$(openssl rand -hex 24)
      printf '%s' "$P" | node --import tsx packages/database/provision.ts "p8-$who@atlas.invalid" "Synthetic ${who^}" >/dev/null
      printf '{"who":"%s","email":"p8-%s@atlas.invalid","password":"%s"}\n' "$who" "$who" "$P" >>"$AUTH/$LEARNERS"
    done
    node --import tsx packages/database/migrate.ts >/dev/null
    if [ "$SYNTHETIC" = true ]; then node --import tsx scripts/exam-preview-seed.ts; fi
    # Descriptors for the scripted assessments: the private extract stays outside Git.
    RUBRIC="${ATLAS_RUBRIC_EXTRACT:-/mnt/data/ielts-atlas/rubric/extracted.json}" REPORT="${ATLAS_RUBRIC_REPORT:-/home/terry/Project/ielts-atlas/reports/phase5-rubric-validation.json}"
    if [ -f "$RUBRIC" ] && [ -f "$REPORT" ]; then node --import tsx scripts/rubric-import.ts "$RUBRIC" "$REPORT" | tail -1; else echo "No rubric extract: AI estimates will stay pending" >&2; fi
    node --import tsx scripts/admin-owner.ts p8-owner@atlas.invalid >/dev/null
    ;;
  build)
    # The API addresses are fixed when each site is built; these are the preview's own.
    API_INTERNAL_URL=http://127.0.0.1:3671 node_modules/.bin/turbo run build --filter=@atlas/web --filter=@atlas/api --concurrency=2 --force
    ADMIN_API_INTERNAL_URL=http://127.0.0.1:3673 node_modules/.bin/turbo run build --filter=@atlas/admin --force
    ;;
  serve)
    AI=(AI_ENABLED=true AI_TEST_PROVIDERS=scripted SPEAKING_AUDIO_ENABLED=true AI_WRITING_ENABLED=true AI_SPEAKING_ENABLED=true GEMINI_AUDIO_ENABLED=true AI_BETA_USERS='*')
    trap 'kill $(jobs -p) 2>/dev/null' EXIT
    env "${AI[@]}" node apps/api/dist/main.js &
    env "${AI[@]}" AI_JOB_LEASE_SECONDS=30 LOCAL_AI_CONTEXT_TOKENS=65536 node --import tsx apps/worker/src/main.ts &
    (cd apps/web && exec env API_INTERNAL_URL=http://127.0.0.1:3671 ATLAS_PUBLIC_URL= ATLAS_EDGE_SECRET= node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3670) &
    # The portal is served only when it was built for this preview's own admin API.
    if grep -qs 'http://127.0.0.1:3673' apps/admin/.next/routes-manifest.json; then
      [ -f "$AUTH/p8-admin-secret" ] || openssl rand -hex 32 >"$AUTH/p8-admin-secret"
      env ADMIN_AUTH_SECRET="$(cat "$AUTH/p8-admin-secret")" ADMIN_API_PORT=3673 ADMIN_ORIGIN=http://127.0.0.1:3672 ADMIN_STAGING_ROOT="$PWD/data/preview-staging" LEARNER_WEB_URL=http://127.0.0.1:3670 LEARNER_API_URL=http://127.0.0.1:3671 AI_ENABLED=false node apps/api/dist/admin.js &
      (cd apps/admin && exec env ADMIN_API_INTERNAL_URL=http://127.0.0.1:3673 node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3672) &
    fi
    wait -n
    ;;
  *) echo "usage: $0 db|build|serve" >&2; exit 2 ;;
esac
