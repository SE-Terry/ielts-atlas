#!/usr/bin/env bash
# A slow database must stay up. Starts throwaway PostgreSQL servers from docker-compose.yml itself (own projects, own
# volumes, any free port) and looks at three things side by side, in about a minute:
#   hang     it does not answer for a while, as on a busy disk: a connection that was open must live on
#   orphan   a process left behind in the container ends with an error: nothing may happen
#   stop     docker stop ends it in order, and it comes back after being killed
#   scripts/db-restart-test.sh [compose file]
# Without an init all of the first two failed: Docker gave up on a health check, pg_isready was left behind, and
# PostgreSQL, as process 1, took its failure for the crash of a server process of its own and restarted everything.
set -Eeuo pipefail
FILE=$(readlink -f "${1:-$(dirname "$0")/../docker-compose.yml}") W=$(mktemp -d)
export POSTGRES_PASSWORD=throwaway
printf 'services:\n  postgres:\n    restart: "no"\n    ports: !override ["127.0.0.1::5432"]\n' >"$W/own.yml"
parts=(hang orphan stop)
dc() { docker compose -p "atlas-db-restart-$part" --project-directory "$W" -f "$FILE" -f "$W/own.yml" "$@"; }
clean() { for part in "${parts[@]}"; do dc down --volumes --timeout 1 >/dev/null 2>&1 & done; wait; }
trap 'clean; rm -rf "$W"' EXIT
say() { if [ "$1" = ok ]; then echo "ok    $2"; else echo "FAILS $2"; fi; }
sql() { docker exec "$id" psql -XAtq -U atlas -d atlas "$@"; }
restarts() { docker logs "$id" 2>&1 | grep -c "terminating any other active server processes" || true; }
healthy() { for _ in $(seq 100); do [ "$(docker inspect -f '{{.State.Health.Status}}' "$id")" = healthy ] && return; sleep 0.3; done; return 1; }

hang() {
  # The server process is 1 without an init and something else with one; 1 can only be stopped from outside.
  local main open; main=$(docker exec "$id" sh -c 'head -1 "$PGDATA/postmaster.pid"')
  send() { if [ "$main" = 1 ]; then docker kill --signal "$1" "$id" >/dev/null; else docker exec "$id" kill "-$1" "$main"; fi; }
  sql -c "select pg_sleep(26)" -c "select 'alive'" >"$W/open" 2>&1 & open=$!
  sleep 1; send STOP; sleep 18; send CONT; wait $open || true
  [ "$(tail -1 "$W/open")" = alive ] && say ok "a connection lives through 18 s without an answer" || say no "a connection is cut when the database does not answer for 18 s"
  [ "$(restarts)" = 0 ] && say ok "the slow database did not restart itself" || say no "the slow database restarted itself"
}
orphan() {
  docker exec -d "$id" sh -c 'sh -c "sleep 1; exit 2" & exit 0'; sleep 5
  [ "$(restarts)" = 0 ] && say ok "a process left behind that fails does no harm" || say no "a process left behind that fails restarts the database"
}
stop() {
  docker stop --time 30 "$id" >/dev/null
  docker logs "$id" 2>&1 | tail -3 | grep -q "database system is shut down" && say ok "docker stop shuts it down in order" || say no "docker stop does not shut it down in order"
  docker start "$id" >/dev/null; healthy && docker kill "$id" >/dev/null && docker start "$id" >/dev/null && healthy && say ok "it comes back after being killed" || say no "it does not come back after being killed"
}
run() { part=$1; dc up -d --wait >/dev/null 2>"$W/$1.err" || { echo "FAILS the throwaway database for \"$1\" did not start: $(tail -1 "$W/$1.err")"; return; }; id=$(dc ps -q postgres); "$1"; }
clean
for p in "${parts[@]}"; do run "$p" >"$W/$p.out" 2>&1 & done; wait
cat "$W"/{hang,orphan,stop}.out
[ "$(grep -c '^ok' "$W"/*.out | awk -F: '{n+=$2} END {print n}')" = 5 ] && ! grep -qv '^ok' "$W"/*.out
