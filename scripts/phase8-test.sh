#!/usr/bin/env bash
# Phase 8 exam tests against the isolated test container only (never production).
set -euo pipefail
cd "$(dirname "$0")/.."
label=$(docker inspect -f '{{index .Config.Labels "atlas.isolation"}}' atlas-phase7-test)
[ "$label" = phase7 ] || { echo "atlas-phase7-test is not the isolated container" >&2; exit 1; }
PHASE8_TEST_DATABASE_URL="postgresql://atlas_p7:$(cat "${PHASE8_DB_PASS_FILE:-$HOME/.config/ielts-atlas-phase7/db.pass}")@127.0.0.1:55491/atlas_p8_fixture"
export PHASE8_TEST_DATABASE_URL
export AUTH_SECRET=$(openssl rand -hex 32) AUTH_BASE_URL=http://127.0.0.1:3670 ALLOWED_ORIGINS=http://127.0.0.1:3670 API_PORT=3671 DATASET_ROOT=/nonexistent ASSET_ROOT=/nonexistent
# The API module reads DATABASE_URL at import; the test replaces it with its own clone first.
export DATABASE_URL="$PHASE8_TEST_DATABASE_URL"
exec node node_modules/vitest/vitest.mjs run apps/api/test/exams-*.test.ts --testTimeout=60000 --hookTimeout=120000 --maxWorkers=2 "$@"
