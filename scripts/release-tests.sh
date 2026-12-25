#!/usr/bin/env bash
# Every site, API, worker, admin, planner, exam and Python suite for a release candidate, in parallel lanes,
# on disposable databases inside the isolated test container. Production is never a possible target:
# the container is checked by its label and each suite refuses any other database.
#   scripts/release-tests.sh [lane…]      lanes: web api ai admin learning exams companion python (default: all)
# Logs and a summary go to $RELEASE_TEST_LOGS (default: reports/release-tests, not in Git).
set -euo pipefail; umask 077
cd "$(dirname "$0")/.."
label=$(docker inspect -f '{{index .Config.Labels "atlas.isolation"}}' atlas-phase7-test)
[ "$label" = phase7 ] || { echo "atlas-phase7-test is not the isolated container" >&2; exit 1; }
logs=${RELEASE_TEST_LOGS:-$PWD/reports/release-tests}; mkdir -p "$logs"
data=${RELEASE_DATASET_ROOT:?the dataset folder}; assets=${RELEASE_ASSET_ROOT:?the asset folder}
base="postgresql://atlas_p7:$(cat "${PHASE8_DB_PASS_FILE:-$HOME/.config/ielts-atlas-phase7/db.pass}")@127.0.0.1:55491"
psql() { docker exec atlas-phase7-test psql -XAtq -v ON_ERROR_STOP=1 -U atlas_p7 -d postgres "$@"; }
fresh() { psql -c "drop database if exists $1 with (force)" -c "create database $1 ${2:+template $2}"; }
tmp=$(mktemp -d "${RELEASE_TEST_TMP:?a private folder outside any repository, with 2 GB free}/run.XXXXXX"); trap 'rm -rf "$tmp"' EXIT
common=(AUTH_SECRET="$(openssl rand -hex 32)" AUTH_BASE_URL=http://127.0.0.1:3790 ALLOWED_ORIGINS=http://127.0.0.1:3790 API_PORT=3791 DATASET_ROOT="$data" ASSET_ROOT="$assets")

api() {
  fresh atlas_test_rel_api
  env "${common[@]}" DATABASE_URL="$base/atlas_test_rel_api" AI_ENABLED=false node node_modules/vitest/vitest.mjs run --testTimeout=60000 --hookTimeout=120000 --maxWorkers=2 \
    apps/api/test/{http,academic,lockout,scoring,textbook-intelligence,unready,workbook}.test.ts
}
ai() {
  fresh atlas_test_rel_ai
  env "${common[@]}" DATABASE_URL="$base/atlas_test_rel_ai" AI_ENABLED=false node node_modules/vitest/vitest.mjs run --testTimeout=60000 --hookTimeout=120000 --maxWorkers=1 packages/ai/test
}
admin() {
  fresh atlas_test_rel_admin atlas_p8_fixture
  local e=("${common[@]}" DATABASE_URL="$base/atlas_test_rel_admin" AI_ENABLED=false TEXTBOOK_ROOT="$tmp/textbooks" ADMIN_API_PORT=3793 ADMIN_ORIGIN=http://127.0.0.1:3792 ADMIN_AUTH_SECRET="$(openssl rand -hex 32)" ADMIN_STAGING_ROOT="$tmp/staging")
  mkdir -p "$tmp/textbooks" "$tmp/staging"
  env "${e[@]}" node --import tsx packages/database/migrate.ts
  env "${e[@]}" node --import tsx scripts/admin-seed.ts
  env "${e[@]}" env ALLOWED_ORIGINS=http://127.0.0.1:3790,http://127.0.0.1:3792 node node_modules/vitest/vitest.mjs run --testTimeout=60000 --hookTimeout=120000 --maxWorkers=1 --no-file-parallelism apps/api/test/{admin,sign-up}.test.ts
}
learning() {
  env "${common[@]}" DATABASE_URL="$base/atlas_p7_fixture" PHASE7_TEST_DATABASE_URL="$base/atlas_p7_fixture" AI_ENABLED=false \
    node node_modules/vitest/vitest.mjs run --testTimeout=60000 --hookTimeout=120000 --maxWorkers=1 apps/api/test/learning-*.test.ts
}
web() { (cd apps/web && node node_modules/vitest/vitest.mjs run); }
exams() { ./scripts/phase8-test.sh; }
companion() { ./scripts/phase10a-test.sh; }
python() { env PYTHONDONTWRITEBYTECODE=1 PYTHONPATH="$PWD/src${RELEASE_PYTHONPATH:+:$RELEASE_PYTHONPATH}" ASSET_ROOT="$assets" "${RELEASE_PYTHON:-python3}" -m pytest -q -p no:cacheprovider tests; }

lanes=("$@"); [ $# -gt 0 ] || lanes=(web api ai admin learning exams companion python)
declare -A pid
for l in "${lanes[@]}"; do ("$l") >"$logs/$l.log" 2>&1 & pid[$l]=$!; done
code=0
for l in "${lanes[@]}"; do if wait "${pid[$l]}"; then r=passed; else r=FAILED code=1; fi; printf '%-9s %-7s %s\n' "$l" "$r" "$(grep -aE '^ +Tests |passed|failed' "$logs/$l.log" | tail -1 | sed 's/\x1b\[[0-9;]*m//g')"; done
exit $code
