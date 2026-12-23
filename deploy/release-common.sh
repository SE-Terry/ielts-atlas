# Shared by switch.sh and rollback.sh; sourced, not run.
HOME_DIR=${ATLAS_HOME:-$HOME/atlas}; ENV=${ATLAS_ENV:-$HOME/.config/atlas-release/.env}; CTL=${ATLAS_SYSTEMCTL:-systemctl --user}
UNITS=${ATLAS_UNITS:-$HOME/.config/systemd/user}; DATABASE=${ATLAS_DATABASE:-atlas}
HEALTH=${ATLAS_HEALTH:-http://127.0.0.1:3100/api/v1/health http://127.0.0.1:3000/login http://127.0.0.1:3201/api/admin/health http://127.0.0.1:3200/login}
refuse() { echo "$*. Nothing was stopped or changed." >&2; exit 1; }
privacy() { node --env-file="$ENV" --import tsx scripts/release-privacy.ts "$@"; }
open_work() { privacy status --database "$DATABASE" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const o=JSON.parse(s).open;console.log(process.argv[1]==="all"?o.assessments+o.answers:o.assessments)})' "${1:-}"; }
# Everything a release needs to serve, found before anything is stopped.
missing_from() {
  local f; for f in apps/api/dist/main.js apps/api/dist/admin.js apps/worker/dist/main.js apps/web/.next/BUILD_ID apps/admin/.next/BUILD_ID apps/web/node_modules/next/package.json apps/admin/node_modules/next/package.json packages/database/migrations; do
    [ -e "$1/$f" ] || { echo "$f"; return; }; done; }
knows_privacy() { [ -f "$1/packages/database/migrations/130_shared_ai.sql" ]; }
migrations() { (cd "$1/packages/database/migrations" && sha256sum -- *.sql); }
gated() { local s; for s in atlas-api atlas-admin-api atlas-assessment-worker; do grep -qs privacy-gate.mjs "$UNITS/$s.service.d/"*.conf || { echo "$s"; return; }; done; }
point() { ln -sfn "$1" "$HOME_DIR/current.new"; mv -T "$HOME_DIR/current.new" "$HOME_DIR/current"; }
stop_sites() { $CTL stop atlas-web atlas-admin-web atlas-api atlas-admin-api; }
start_all() { $CTL start atlas-api atlas-admin-api && $CTL start atlas-web atlas-admin-web && $CTL start atlas-assessment-worker; }
# "started" is not "answers": a service that dies after a second counts as started for systemd.
healthy() { local u ok _; for u in $HEALTH; do ok=
  for _ in $(seq "${ATLAS_HEALTH_CHECKS:-180}"); do curl -sf -m 5 -o /dev/null "$u" && { ok=1; break; }; sleep 0.5; done
  [ -n "$ok" ] || { echo "no answer from $u" >&2; return 1; }; done; }
