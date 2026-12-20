#!/usr/bin/env bash
# Only the dedicated disposable container can be reset. Never use Compose or a live DB.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
: "${DATABASE_URL:=$(sed -n 's/^DATABASE_URL=//p' .env.browser)}"
export DATABASE_URL
[[ "${ATLAS_E2E_DB:-atlas_e2e_integration}" == atlas_e2e_integration ]]
node -e 'const u=new URL(process.env.DATABASE_URL); if(u.protocol!=="postgresql:"||u.host!=="127.0.0.1:55472"||u.username!=="atlas_test"||u.pathname!=="/atlas_e2e_integration"||u.search||u.hash||!u.password)throw Error("Refusing unexpected E2E connection")'
id=$(docker inspect -f '{{.Id}}' atlas-phase6b2-test)
[[ "$(docker inspect -f '{{index .Config.Labels "atlas.isolation"}}' "$id")" == phase6b2 ]]
[[ "$(docker port "$id" 5432/tcp)" == 127.0.0.1:55472 ]]
[[ "$(docker inspect -f '{{range .Mounts}}{{.Name}}{{end}}' "$id")" == atlas-phase6b2-test-data ]]
dc(){ docker exec "$id" "$@" -U atlas_test; }
[[ "$(dc psql -d atlas_fixture -Atc 'select count(*) from "user"')" == 0 ]]
dc dropdb --if-exists atlas_e2e_integration
dc createdb -T atlas_fixture atlas_e2e_integration
node --env-file=.env --import tsx packages/database/migrate.ts
auth=apps/web/e2e/.auth
mkdir -p "$auth"
storage=$(mktemp -d "$PWD/$auth/recordings.XXXXXXXX")
password=$(openssl rand -hex 24)
email=e2e-learner@atlas.invalid
printf '%s' "$password" | node --env-file=.env --import tsx packages/database/provision.ts "$email" "E2E Learner" >/dev/null
printf '{"email":"%s","password":"%s"}\n' "$email" "$password" >"$auth/credentials.json"
node -e 'console.log(JSON.stringify({databaseUrl:process.env.DATABASE_URL,authSecret:require("crypto").randomBytes(32).toString("hex"),storage:process.argv[1]}))' "$storage" >"$auth/stack.json"
rm -f "$auth/state.json"
