#!/usr/bin/env bash
# Local design preview against the isolated e2e database (synthetic learner, scripted AI, no
# Google or local-model calls). Run scripts/e2e-db.sh first. Ports default to 3720 (web) and
# 3820 (API) so the preview never collides with production (3000/3100) or another checkout's
# test stack (3010/3110). Stop with Ctrl-C.
#   ATLAS_E2E_DB=atlas_e2e_redesign ATLAS_E2E_STORAGE=... ./scripts/e2e-db.sh
#   ./scripts/preview-stack.sh            # next dev (hot reload)
#   PREVIEW_BUILD=1 ./scripts/preview-stack.sh   # next start on the last build
set -euo pipefail
cd "$(dirname "$0")/.."
STACK=apps/web/e2e/.auth/stack.json
[ -f "$STACK" ] || { echo "Run scripts/e2e-db.sh first" >&2; exit 1; }
WEB_PORT="${ATLAS_E2E_WEB_PORT:-3720}"
API_PORT="${ATLAS_E2E_API_PORT:-3820}"
DB=$(node -e 'console.log(require(process.argv[1]).databaseUrl)' "$PWD/$STACK")
SECRET=$(node -e 'console.log(require(process.argv[1]).authSecret)' "$PWD/$STACK")
STORAGE=$(node -e 'console.log(require(process.argv[1]).storage)' "$PWD/$STACK")
case "$(basename "$DB")" in atlas_e2e*) ;; *) echo "Refusing a non-test database" >&2; exit 1;; esac
WEB="http://127.0.0.1:$WEB_PORT"
AI_ENV=(AI_ENABLED=true AI_TEST_PROVIDERS=scripted SPEAKING_AUDIO_ENABLED=true AI_WRITING_ENABLED=true AI_SPEAKING_ENABLED=true
  GEMINI_AUDIO_ENABLED=true AI_TUTOR_ENABLED=true AI_VOCABULARY_ENRICHMENT_ENABLED=true AI_BETA_USERS='*' AI_STORAGE_PATH="$STORAGE")
trap 'kill 0' EXIT
env DATABASE_URL="$DB" API_PORT="$API_PORT" AUTH_SECRET="$SECRET" AUTH_BASE_URL="$WEB" ALLOWED_ORIGINS="$WEB" ALLOW_SIGNUP=false \
  "${AI_ENV[@]}" node --env-file=.env apps/api/dist/main.js &
env DATABASE_URL="$DB" "${AI_ENV[@]}" AI_JOB_LEASE_SECONDS=30 LOCAL_AI_CONTEXT_TOKENS=65536 \
  node --env-file=.env --import tsx apps/worker/src/main.ts &
cd apps/web
if [ -n "${PREVIEW_BUILD:-}" ]; then
  API_INTERNAL_URL="http://127.0.0.1:$API_PORT" ATLAS_PUBLIC_URL="" ATLAS_EDGE_SECRET="" ATLAS_DESIGN_PREVIEW=1 node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port "$WEB_PORT" &
else
  API_INTERNAL_URL="http://127.0.0.1:$API_PORT" ATLAS_PUBLIC_URL="" ATLAS_EDGE_SECRET="" ATLAS_DESIGN_PREVIEW=1 node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port "$WEB_PORT" &
fi
echo "Preview: $WEB (synthetic learner credentials in $STACK's folder, credentials.json)"
wait
