#!/usr/bin/env bash
# Rebuild the isolated end-to-end database `atlas_e2e`: the published catalogue copied from
# the live database, with every learner table empty, plus one fresh test learner whose
# random credentials go to apps/web/e2e/.auth (git-ignored). Never touches learner data in
# the live database: it only reads it with pg_dump, excluding learner rows.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
# Another checkout can run its own stack side by side: ATLAS_E2E_DB names its database.
TEST_DB="${ATLAS_E2E_DB:-atlas_e2e}"
case "$TEST_DB" in atlas_e2e|atlas_e2e_*) ;; *) echo "Refusing test database name $TEST_DB" >&2; exit 1;; esac
LEARNER_TABLES=(user session account verification profiles bookmarks practices selections submissions cards reviews
  submission_revisions assessment_jobs assessment_runs assessment_events notifications learner_ai_preferences ai_usage
  speech_recordings speech_transcripts speech_measurements tutor_conversations tutor_messages)
exclude=()
for t in "${LEARNER_TABLES[@]}"; do exclude+=("--exclude-table-data=public.\"$t\""); done

dc() { docker compose exec -T postgres "$@"; }
dc dropdb -U atlas --if-exists "$TEST_DB"
dc createdb -U atlas "$TEST_DB"
dc pg_dump -U atlas -d atlas --format=custom "${exclude[@]}" | dc pg_restore -U atlas -d "$TEST_DB" --no-owner --exit-on-error

TEST_URL="${DATABASE_URL%/*}/$TEST_DB"
# Bring the copy up to the current schema (the live database may be behind during development).
DATABASE_URL="$TEST_URL" node --env-file=.env --import tsx packages/database/migrate.ts
# Official band descriptors (licensed text, kept outside Git): import the validated extraction.
RUBRIC_DIR="${ATLAS_RUBRIC_DIR:-/mnt/data/ielts-atlas/rubric}"
if [ -f "$RUBRIC_DIR/extracted.json" ]; then
  DATABASE_URL="$TEST_URL" node --env-file=.env --import tsx scripts/rubric-import.ts "$RUBRIC_DIR/extracted.json" reports/phase5-rubric-validation.json | { grep -v '"level"' || true; }
else
  echo "No rubric extraction at $RUBRIC_DIR: AI assessment e2e tests will fail (run python -m ielts_kb.rubric)." >&2
fi

# Prove the copy carries no learner rows.
for t in "${LEARNER_TABLES[@]}"; do
  n=$(dc psql -U atlas -d "$TEST_DB" -Atc "select count(*) from \"$t\"")
  [ "$n" = "0" ] || { echo "Learner table $t is not empty in $TEST_DB" >&2; exit 1; }
done

umask 077
mkdir -p apps/web/e2e/.auth
password="$(openssl rand -base64 30 | tr -d '/+=' | cut -c1-28)"
email="e2e-learner@atlas.invalid"
printf '%s' "$password" | DATABASE_URL="$TEST_URL" node --env-file=.env --import tsx packages/database/provision.ts "$email" "E2E Learner" >/dev/null
printf '{"email":"%s","password":"%s"}\n' "$email" "$password" > apps/web/e2e/.auth/credentials.json
printf '{"databaseUrl":"%s","authSecret":"%s","storage":"%s"}\n' "$TEST_URL" "$(openssl rand -hex 32)" "${ATLAS_E2E_STORAGE:-/mnt/data/ielts-atlas/e2e-storage}" > apps/web/e2e/.auth/stack.json
rm -f apps/web/e2e/.auth/state.json
# Private storage for test recordings (never the live storage folder).
E2E_STORAGE="${ATLAS_E2E_STORAGE:-/mnt/data/ielts-atlas/e2e-storage}"
rm -rf "$E2E_STORAGE" && mkdir -p "$E2E_STORAGE" && chmod 700 "$E2E_STORAGE"
echo "Isolated test database $TEST_DB is ready."
