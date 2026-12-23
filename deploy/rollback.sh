#!/usr/bin/env bash
# Back to a release from before Phase 10, in the only safe order. Run from the release that is live now:
#   deploy/rollback.sh <directory of the earlier release> <authorization file>
# Between two releases of Phase 10 or later use deploy/switch.sh: the privacy step below would take the study notes out
# and then neither of them could start.
# Whatever can be checked is checked while the site still runs. After that it stops at the first failure with every
# service stopped. The services cannot be started by hand past that point either: deploy/privacy-gate.mjs refuses the
# earlier release until the privacy step has succeeded.
set -euo pipefail; umask 077
cd "$(dirname "$0")/.."
. deploy/release-common.sh
target=$(readlink -f "${1:?the earlier release}"); authorization=${2:?the authorization}
[ "$target" != "$(readlink -f "$HOME_DIR/current")" ] || refuse "$target is the release that is running"
lacks=$(missing_from "$target"); [ -z "$lacks" ] || refuse "$target is not a complete release: $lacks is missing"
knows_privacy "$target" && refuse "$(basename "$target") knows the privacy rules of Phase 10: use deploy/switch.sh"
[ -f "$HOME_DIR/bin/privacy-gate.mjs" ] || refuse "the privacy gate is not installed"
open=$(gated); [ -z "$open" ] || refuse "$open has no privacy gate"
privacy check-rollback --database "$DATABASE" --authorization "$authorization" >/dev/null || refuse "the authorization does not hold"

echo "1. No new work: the sites and both APIs stop; the worker finishes what it has begun"
stop_sites
for _ in $(seq "${ATLAS_DRAIN_CHECKS:-120}"); do
  open=$(open_work)
  [ "$open" = 0 ] && break; echo "   $open assessments left"; sleep "${ATLAS_DRAIN_SECONDS:-30}"
done
$CTL stop atlas-assessment-worker
echo "2. A copy of the database as it is now"
${ATLAS_BACKUP:-deploy/backup.sh} database
echo "3. Privacy step (fails closed: nothing is written unless everything holds)"
privacy rollback --database "$DATABASE" --authorization "$authorization"
echo "4. Switch and start"
point "$target"
start_all
healthy || { echo "Switched to $(basename "$target"), but it does not answer. The privacy step has been done: the release before can start again only after release-privacy.ts forward." >&2; exit 1; }
echo "Now serving $(basename "$target")"
