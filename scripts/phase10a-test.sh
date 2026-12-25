#!/usr/bin/env bash
# Phase 10A companion tests: disposable clones in the isolated test container only (never production).
# The template atlas_p9_catalogue is copied, never changed. Scripted AI; no model and no paid call.
set -euo pipefail
cd "$(dirname "$0")/.."
label=$(docker inspect -f '{{index .Config.Labels "atlas.isolation"}}' atlas-phase7-test)
[ "$label" = phase7 ] || { echo "atlas-phase7-test is not the isolated container" >&2; exit 1; }
PHASE10_TEST_DATABASE_URL="postgresql://atlas_p7:$(cat "${PHASE8_DB_PASS_FILE:-$HOME/.config/ielts-atlas-phase7/db.pass}")@127.0.0.1:55491/atlas_p9_catalogue"
export PHASE10_TEST_DATABASE_URL
unset EDUCATION_PACKAGE_ROOT EDUCATION_OFFSETS_FILE EDUCATION_TEST_PIN # the operator's own package is not for tests
export AUTH_SECRET=$(openssl rand -hex 32) AUTH_BASE_URL=http://127.0.0.1:3720 ALLOWED_ORIGINS=http://127.0.0.1:3720 API_PORT=3721 DATASET_ROOT=/nonexistent ASSET_ROOT=/nonexistent
# The API module reads DATABASE_URL at import; the test replaces it with its own clone first.
export DATABASE_URL="$PHASE10_TEST_DATABASE_URL"
exec node node_modules/vitest/vitest.mjs run ${COMPANION_TESTS:-apps/api/test/companion apps/api/test/word-} --testTimeout=60000 --hookTimeout=120000 --maxWorkers=2 "$@"
