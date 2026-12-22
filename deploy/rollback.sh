#!/usr/bin/env bash
# Back to an earlier release, in the only safe order. Run from the release that is live now:
#   deploy/rollback.sh <directory of the earlier release> <authorization file>
# It stops at the first failure with every service stopped. The services cannot be started by hand past that point
# either: deploy/privacy-gate.mjs refuses the earlier release until the privacy step has succeeded.
set -euo pipefail; umask 077
cd "$(dirname "$0")/.."
target=$(readlink -f "${1:?the earlier release}"); authorization=${2:?the authorization}
HOME_DIR=${ATLAS_HOME:-$HOME/atlas}; ENV=${ATLAS_ENV:-$HOME/.config/atlas-release/.env}; CTL=${ATLAS_SYSTEMCTL:-systemctl --user}
UNITS=${ATLAS_UNITS:-$HOME/.config/systemd/user}; DATABASE=${ATLAS_DATABASE:-atlas}
[ -f "$target/apps/api/dist/main.js" ] || { echo "$target is not a built release" >&2; exit 1; }
[ -f "$HOME_DIR/bin/privacy-gate.mjs" ] || { echo "the privacy gate is not installed" >&2; exit 1; }
for s in atlas-api atlas-admin-api atlas-assessment-worker; do
  grep -qs privacy-gate.mjs "$UNITS/$s.service.d/"*.conf || { echo "$s has no privacy gate: nothing was stopped" >&2; exit 1; }
done
privacy() { node --env-file="$ENV" --import tsx scripts/release-privacy.ts "$@"; }

echo "1. No new work: the sites and both APIs stop; the worker finishes what it has begun"
$CTL stop atlas-web atlas-admin-web atlas-api atlas-admin-api
for _ in $(seq "${ATLAS_DRAIN_CHECKS:-120}"); do
  open=$(privacy status --database "$DATABASE" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).open.assessments))')
  [ "$open" = 0 ] && break; echo "   $open assessments left"; sleep "${ATLAS_DRAIN_SECONDS:-30}"
done
$CTL stop atlas-assessment-worker
echo "2. Privacy step (fails closed: nothing is written unless everything holds)"
privacy rollback --database "$DATABASE" --authorization "$authorization"
echo "3. Switch and start"
ln -sfn "$target" "$HOME_DIR/current.new"; mv -T "$HOME_DIR/current.new" "$HOME_DIR/current"
$CTL start atlas-api atlas-admin-api atlas-web atlas-admin-web atlas-assessment-worker
echo "Now serving $(basename "$target")"
