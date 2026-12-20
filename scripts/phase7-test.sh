#!/usr/bin/env bash
# Phase 7 integration tests against the isolated Phase 7 container only (never production).
# Requires the container labelled atlas.isolation=phase7 on 127.0.0.1:55491 and its password file.
set -euo pipefail
cd "$(dirname "$0")/.."
label=$(docker inspect -f '{{index .Config.Labels "atlas.isolation"}}' atlas-phase7-test)
[ "$label" = phase7 ] || { echo "atlas-phase7-test is not the Phase 7 container" >&2; exit 1; }
pass_file="${PHASE7_DB_PASS_FILE:-$HOME/.config/ielts-atlas-phase7/db.pass}"
PHASE7_TEST_DATABASE_URL="postgresql://atlas_p7:$(cat "$pass_file")@127.0.0.1:55491/atlas_p7_fixture"
export PHASE7_TEST_DATABASE_URL
exec node --env-file=.env.phase7-test node_modules/vitest/vitest.mjs run apps/api/test/learning-*.test.ts --testTimeout=60000 --maxWorkers=1 "$@"
