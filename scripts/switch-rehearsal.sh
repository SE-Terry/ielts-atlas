#!/usr/bin/env bash
# deploy/switch.sh between two real builds, on loopback ports and a database of synthetic people. Never production:
# its own releases folder, services (a small stand-in for systemctl), settings and database.
#   scripts/switch-rehearsal.sh <folder> <live build> <candidate>
# <folder>/releases holds copies of both builds; the portal of both must have been addressed to 127.0.0.1:3733.
# Needs atlas_e2e_d10 (scripts/phase10a-preview.sh db). Every run works in a new folder beside them and removes no files.
set -euo pipefail; umask 077
R=$(realpath "${1:?folder}") OLD=$(realpath "$1/releases/${2:?live build}") NEW=$(realpath "$1/releases/${3:?candidate}"); cd "$(dirname "$0")/.."
[ "$(docker inspect -f '{{index .Config.Labels "atlas.isolation"}}' atlas-phase7-test)" = phase7 ] || { echo "not the isolated container" >&2; exit 1; }
case "$R/" in "$HOME/atlas/"*) echo "not the real releases" >&2; exit 1 ;; esac
for r in "$OLD" "$NEW"; do grep -qs '127\.0\.0\.1:3733' "$r/apps/admin/.next/routes-manifest.json" || { echo "$r would call another portal API" >&2; exit 1; }; done
DB=atlas_e2e_d10_switch W=$(mktemp -d "$R/run.XXXXXX")
sql() { docker exec -i atlas-phase7-test psql -XAtq -v ON_ERROR_STOP=1 -U atlas_p7 "$@"; }
[ "$(sql -d atlas_e2e_d10 -c "select count(*) from \"user\" where email not like '%@atlas.invalid'")" = 0 ] || { echo "not only synthetic people" >&2; exit 1; }
export ATLAS_HOME=$W/home ATLAS_ENV=$W/env ATLAS_UNITS=$W/units ATLAS_DATABASE=$DB ATLAS_SYSTEMCTL=$W/systemctl ATLAS_BACKUP=$W/backup
export ATLAS_HEALTH="http://127.0.0.1:3731/api/v1/health http://127.0.0.1:3730/login http://127.0.0.1:3733/api/admin/health http://127.0.0.1:3732/login"
for p in 3730 3731 3732 3733; do ! (exec 3<>"/dev/tcp/127.0.0.1/$p") 2>/dev/null || { echo "port $p is in use" >&2; exit 1; }; done
mkdir -p "$W"/{home/bin,units,run,copies,storage,staging}
cp deploy/privacy-gate.mjs "$W/home/bin/"
for s in atlas-api atlas-admin-api atlas-assessment-worker; do mkdir "$W/units/$s.service.d"; cp deploy/systemd/privacy-gate.conf "$W/units/$s.service.d/"; done
sql -d postgres -c "drop database if exists $DB with (force)" -c "create database $DB"
docker exec atlas-phase7-test sh -c "pg_dump -U atlas_p7 -Fc atlas_e2e_d10 | pg_restore -U atlas_p7 -d $DB --no-owner --exit-on-error"
cat >"$W/env" <<S
DATABASE_URL=postgresql://atlas_p7:$(cat "${PHASE8_DB_PASS_FILE:-$HOME/.config/ielts-atlas-phase7/db.pass}")@127.0.0.1:55491/$DB
AUTH_SECRET=$(openssl rand -hex 32)
AUTH_BASE_URL=http://127.0.0.1:3730
ALLOWED_ORIGINS=http://127.0.0.1:3730
ALLOW_SIGNUP=false
API_PORT=3731
API_INTERNAL_URL=http://127.0.0.1:3731
DATASET_ROOT=/nonexistent
ASSET_ROOT=$PWD/data/p10a-assets
TEXTBOOK_ROOT=$W/staging
EDUCATION_PACKAGE_ROOT=${EDUCATION_PACKAGE_ROOT:?}
EDUCATION_OFFSETS_FILE=${EDUCATION_OFFSETS_FILE:?}
AI_STORAGE_PATH=$W/storage
AI_ENABLED=true
AI_TEST_PROVIDERS=scripted
AI_TUTOR_ENABLED=true
COMPANION_ENABLED=true
COMPANION_USERS=*
AI_BETA_USERS=*
ADMIN_API_PORT=3733
ADMIN_ORIGIN=http://127.0.0.1:3732
ADMIN_API_INTERNAL_URL=http://127.0.0.1:3733
ADMIN_AUTH_SECRET=$(openssl rand -hex 32)
ADMIN_STAGING_ROOT=$W/staging
LEARNER_WEB_URL=http://127.0.0.1:3730
LEARNER_API_URL=http://127.0.0.1:3731
S
cat >"$W/backup" <<S
#!/bin/sh
docker exec atlas-phase7-test pg_dump -U atlas_p7 -Fc $DB > "$W/copies/\$(date +%s%N).dump"
S
cat >"$W/systemctl" <<S
#!/usr/bin/env bash
# start and stop as the units do it: the gate first, in the directory that is current then.
act=\$1; shift; echo "\$act \$*" >>"$W/run/log"
for u in "\$@"; do p="$W/run/\$u.pid"
  if [ "\$act" = stop ]; then [ ! -f "\$p" ] || { g=\$(cat "\$p"); kill -- -"\$g" 2>/dev/null; while kill -0 -- -"\$g" 2>/dev/null; do sleep 0.1; done; rm -f "\$p"; }
  else
    [ -f "\$p" ] && kill -0 -- -"\$(cat "\$p")" 2>/dev/null && continue
    cd "$W/home/current" || exit 1
    case \$u in *web) ;; *) node --env-file="$W/env" "$W/home/bin/privacy-gate.mjs" >>"$W/run/gate.log" 2>&1 || exit 1 ;; esac
    case \$u in
      atlas-api) c="apps/api/dist/main.js" ;; atlas-admin-api) c="apps/api/dist/admin.js" ;; atlas-assessment-worker) c="apps/worker/dist/main.js" ;;
      atlas-web) cd apps/web || exit 1; c="node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3730" ;;
      atlas-admin-web) cd apps/admin || exit 1; c="node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3732" ;;
    esac
    NODE_ENV=production setsid node --env-file="$W/env" \$c >>"$W/run/\$u.log" 2>&1 </dev/null & echo \$! >"\$p"
  fi
done
exit 0
S
chmod 700 "$W/systemctl" "$W/backup"
ALL=(atlas-web atlas-admin-web atlas-api atlas-admin-api atlas-assessment-worker)
# A start that was cut off can leave a second copy of a service without a record: everything of this run is named by its settings file.
trap '"$W/systemctl" stop "${ALL[@]}"; pkill -f -- "--env-file=$W/env" || true; sql -d postgres -c "drop database if exists $DB with (force)"' EXIT
# Every table except those a running site writes by itself.
digest() { sql -d $DB -c "select string_agg(format('select %L||count(*)||coalesce(md5(string_agg(md5(t::text),'''' order by md5(t::text))),'''') from %I t', table_name||':', table_name), ' union all ' order by table_name) from information_schema.tables where table_schema='public' and table_type='BASE TABLE' and table_name not in ('session','worker_heartbeats','rateLimit')" | sql -d $DB | LC_ALL=C sort; }
live() { basename "$(readlink -f "$ATLAS_HOME/current")"; }
answers() { local u; for u in $ATLAS_HEALTH; do curl -sf -m 5 -o /dev/null "$u" || return 1; done; }
wait_for() { for _ in $(seq 60); do answers && return 0; sleep 0.5; done; return 1; }
pids() { cat "$W"/run/*.pid 2>/dev/null | sort | tr '\n' ' '; }
failed=0; ok() { echo "ok    $1"; }; bad() { echo "FAIL  $1"; failed=1; }
is() { if [ "$1" = "$2" ]; then ok "$3"; else bad "$3 (got $1, expected $2)"; fi; }
serves() { if answers; then ok "  all four addresses answer"; else bad "  all four addresses answer"; fi; }
O=$(basename "$OLD") N=$(basename "$NEW") S=$NEW/deploy/switch.sh c=0
"$S" seal "$OLD"; "$S" seal "$NEW"
# As in production: the database already has everything the live build brought.
(cd "$OLD" && node --env-file="$W/env" --import tsx packages/database/migrate.ts)
ln -s "$OLD" "$ATLAS_HOME/current"; "$ATLAS_SYSTEMCTL" start "${ALL[@]}"; wait_for || true; echo "the live build:"; serves
before=$(digest)
new=; diff -q "$OLD/packages/database/migrations" "$NEW/packages/database/migrations" >/dev/null || new="migrations "
one() { local t0; t0=$(date +%s); c=0; "$S" "$1" >"$W/run/out" 2>&1 || c=$?; echo "      $(tail -1 "$W/run/out") [$(($(date +%s) - t0)) s]"; }
refused() { local p; p=$(pids); one "$1"; is "$c $(live)" "1 $O" "refused: $2"; is "$(pids)" "$p" "  nothing was stopped"; }
cut_off() { # <signal>: as soon as the new release is current
  local p; "$S" "$NEW" >"$W/run/out" 2>&1 & p=$!
  for _ in $(seq 1200); do [ "$(live)" = "$N" ] && break; sleep 0.05; done; kill "-$1" $p; c=0; wait $p 2>/dev/null || c=$?; }

# Somebody who asked for an account (migration 140) and waits: neither release may let them in.
who='"email":"waits@atlas.invalid","password":"a made-up password"'
send() { curl -s -m 20 -o "$W/run/answer" -w '%{http_code}' -H 'Origin: http://127.0.0.1:3730' -H 'Content-Type: application/json' -d "$2" "http://127.0.0.1:3730/api/auth/$1"; }
one "$NEW"; is "$c $(live)" "0 $N" "forward to the candidate"; serves
is "$(send sign-up/request "{\"name\":\"Waits\",$who}")" 200 "  somebody asks for an account"
is "$(send sign-in/email "{$who}") $(grep -o ACCOUNT_PENDING "$W/run/answer")" "403 ACCOUNT_PENDING" "  and is told to wait"
one "$OLD"; is "$c $(live)" "0 $O" "back to the live build"; serves
is "$(send sign-in/email "{$who}") $(sql -d $DB -c "select status, (select count(*) from session where \"userId\"=u.id) from \"user\" u where email='waits@atlas.invalid'")" "403 pending|0" "  it does not let them in either"
sql -d $DB -c "delete from \"user\" where email='waits@atlas.invalid'"
refused "$R/releases/none" "a release that is not there"
B=$R/releases/broken-$(basename "$W"); cp -al "$NEW" "$B"; rm "$B/release.sha256" "$B/apps/api/dist/main.js"
echo 'process.exit(1)' >"$B/apps/api/dist/main.js"
refused "$B" "a release that was not sealed"
"$S" seal "$B" >/dev/null; export ATLAS_HEALTH_CHECKS=20
one "$B"; is "$c $(live)" "1 $O" "its API dies at once: the release before is back"; serves
unset ATLAS_HEALTH_CHECKS
cut_off HUP; is "$c $(live)" "1 $O" "the terminal closes half way: the release before is back"; serves
cut_off KILL; "$ATLAS_SYSTEMCTL" start "${ALL[@]}"; wait_for || true; is "$(live)" "$N" "killed outright after the switch: starting the services is enough"; serves
one "$OLD"; is "$c $(live)" "0 $O" "and back again"; serves
after=$(digest)
# A migration may bring new tables. They are named here, and nothing else may differ.
came=$(LC_ALL=C comm -13 <(cut -d: -f1 <<<"$before" | LC_ALL=C sort) <(cut -d: -f1 <<<"$after" | LC_ALL=C sort) | tr '\n' ' ')
is "$(diff <(echo "$before") <(echo "$after") | grep '^>' | cut -d: -f1 | tr -d '> ' | LC_ALL=C sort | tr '\n' ' ')" "$(printf '%s\n' $new $came | sed '/^$/d' | LC_ALL=C sort | tr '\n' ' ')" "no table changed in all of this${new:+, except the list of migrations}${came:+ and the new tables: $came}"
echo "records: $W"; exit $failed
