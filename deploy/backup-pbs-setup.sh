#!/usr/bin/env bash
# Once: gives Atlas its own place and login on a Proxmox Backup Server, makes the first copy and switches the nightly one on.
#   backup-pbs-setup.sh root@<server> [--server <address for backups>] [--datastore <name>] [--identity <ssh key>] [--ssh-port <n>] [--port <n>]
# On the server it creates what is missing and changes nothing else: the namespace "atlas"; the user atlas@pbs, which has
# no password; its token "nightly", which may add and read backups in that namespace, not delete them.
# Here it writes .env.pbs and pbs.key beside the active settings. No secret is printed.
set -Eeuo pipefail; umask 077
here=$(cd "$(dirname "$0")" && pwd); CONFIG=${ATLAS_CONFIG_DIR:-$HOME/.config/atlas-release} UNITS=${ATLAS_UNITS:-$HOME/.config/systemd/user}
no() { echo "backup-pbs-setup: $*" >&2; exit 1; }
login=${1:?root@<server>}; shift; server=${login#*@} store='' port=8007 ssh=(ssh -o ConnectTimeout=10)
while [ $# -gt 0 ]; do case "$1" in
  --server) server=$2;; --datastore) store=$2;; --identity) ssh+=(-i "$2" -o IdentitiesOnly=yes);; --ssh-port) ssh+=(-p "$2");; --port) port=$2;; *) no "unknown option $1";;
esac; shift 2; done
[[ "$store" =~ ^[A-Za-z0-9_][A-Za-z0-9._-]*$|^$ ]] || no "that is not the name of a datastore"
command -v proxmox-backup-client >/dev/null || no "proxmox-backup-client is not installed here"
[ -d "$CONFIG" ] || no "no active settings in $CONFIG"
key=$CONFIG/pbs.key
[ -e "$key" ] || [ ! -e "$CONFIG/.env.pbs" ] || no "the key $key was in use and is gone. Bring it back from where you keep it: a new key cannot open the old copies. To start anew without them, first move $CONFIG/.env.pbs away. Nothing was changed"

echo "1. A place and a login on the server"
there=$(cat <<'SERVER'
set -euo pipefail; m=proxmox-backup-manager; u=atlas@pbs t=nightly; want=${1:-}
command -v $m >/dev/null || { echo "this is not a Proxmox Backup Server" >&2; exit 1; }
flat() { tr -d ' \n'; }
names=$($m datastore list --output-format json | flat | grep -oE '"name":"[^"]+"' | cut -d'"' -f4)
[ -n "$want" ] || { [ "$(echo "$names" | wc -l)" = 1 ] && want=$names; } || { echo "There are several datastores. Choose one with --datastore:" $names >&2; exit 1; }
echo "$names" | grep -qxF -- "$want" || { echo "There is no datastore $want. There are:" $names >&2; exit 1; }
path=$($m datastore show "$want" --output-format json | flat | grep -oE '"path":"[^"]+"' | cut -d'"' -f4)
echo "   datastore $want, $(df -h --output=avail "$path" 2>/dev/null | tail -1 | tr -d ' ') free" >&2
# The jobs of one kind that include Atlas's place in this datastore.
jobs_here() { { $m "$1-job" list --output-format json 2>/dev/null || true; } | flat | { grep -oE '\{[^{}]*\}' || true; } | while IFS= read -r j; do case "$j" in
  *'"disable":true'*) ;; *"\"store\":\"$want\""*) case "$j" in *'"ns":"atlas"'*) echo "$j";; *'"ns":"'[!\"]*|*'"max-depth":0'*) ;; *) echo "$j";; esac;; esac; done; }
# Seen in a rehearsal: a sync job that removes here what is missing at its source removes Atlas's copies as well.
eats=$(jobs_here sync | grep -F '"remove-vanished":true' | grep -vF '"sync-direction":"push"' | grep -oE '"id":"[^"]+"' | cut -d'"' -f4 | paste -sd' ' || true)
[ -z "$eats" ] || { echo "The sync job \"$eats\" fills the datastore $want and removes what is missing at its source. It would delete the copies of Atlas. Take another datastore (--datastore), or limit that job to its own namespace. Nothing was changed." >&2; exit 1; }
keep=$(jobs_here prune | { grep -oE '"keep-[a-z]+":[0-9]+' || true; } | sed -E 's/"keep-([a-z]+)":([0-9]+)/\1 \2/' | paste -sd, | sed 's/,/, /g')
if [ -n "$keep" ]; then echo "   old copies: a job of the server thins them out; it keeps $keep" >&2; else echo "   old copies: no job of the server removes them, so all of them stay" >&2; fi
api() { proxmox-backup-debug api "$@"; }
space() { api get "/admin/datastore/$want/namespace" --output-format json | flat | grep -q '"ns":"atlas"'; }
space || api create "/admin/datastore/$want/namespace" --name atlas --output-format json >/dev/null 2>&1 || true # seen: creates it, then fails to print the answer
space || { echo "the namespace atlas could not be created" >&2; exit 1; }
$m user list --output-format json | flat | grep -qF "\"userid\":\"$u\"" || $m user create $u --comment "IELTS Atlas backup" >/dev/null
if $m user list-tokens $u --output-format json | flat | grep -qF "\"$u!$t\""; then $m user delete-token $u $t >/dev/null; fi
secret=$($m user generate-token $u $t | grep -oE '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}' | head -1); [ -n "$secret" ]
for a in "$u" "$u!$t"; do $m acl update "/datastore/$want/atlas" DatastoreBackup --auth-id "$a" >/dev/null; done
echo "atlas-pbs $want $u!$t $secret $($m cert info | grep -ioE '([0-9a-f]{2}:){31}[0-9a-f]{2}' | head -1)"
SERVER
)
answer=$("${ssh[@]}" "$login" "bash -s -- $store" <<<"$there") || no "the server part did not finish. Nothing was changed on this computer"
read -r _ store token secret print < <(grep '^atlas-pbs ' <<<"$answer") || no "the server gave no login"
[[ "$secret" =~ ^[0-9a-f-]{36}$ && "$print" =~ ^([0-9a-fA-F]{2}:){31}[0-9a-fA-F]{2}$ ]] || no "the server's answer is incomplete"
seen=$(timeout 15 openssl s_client -connect "$server:$port" </dev/null 2>/dev/null | openssl x509 -noout -fingerprint -sha256 | cut -d= -f2) || no "no backup server answers at $server:$port"
[ "${seen,,}" = "${print,,}" ] || no "$server:$port is not the server that gave the login (other certificate)"

echo "2. Settings and key on this computer"
[ -e "$key" ] || proxmox-backup-client key create "$key" --kdf none 2>/dev/null; chmod 600 "$key"
address=$server; [ "$port" = 8007 ] || address=$server:$port
printf "PBS_REPOSITORY='%s'\nPBS_PASSWORD='%s'\nPBS_FINGERPRINT='%s'\nATLAS_PBS_NAMESPACE='atlas'\nATLAS_PBS_KEY='%s'\n" "$token@$address:$store" "$secret" "${print,,}" "$key" >"$CONFIG/.env.pbs.new"
mv "$CONFIG/.env.pbs.new" "$CONFIG/.env.pbs"

echo "3. The first copy, read back whole (this takes some minutes)"
"$here/backup-pbs.sh" --check

echo "4. Every night at 04:20"
mkdir -p "$UNITS"; install -m 644 "$here/systemd/atlas-backup-pbs.service" "$here/systemd/atlas-backup-pbs.timer" "$UNITS/"
if [ -z "${ATLAS_PBS_REHEARSAL:-}" ]; then
  systemctl --user daemon-reload; systemctl --user reset-failed atlas-backup-pbs.service 2>/dev/null || true
  systemctl --user --quiet enable --now atlas-backup-pbs.timer
  systemctl --user start atlas-backup-pbs.service || no "the copy works, but not as a nightly job: journalctl --user -u atlas-backup-pbs"; echo "   the nightly job ran once and works"; fi
echo
echo "Done. ONE THING IS LEFT FOR YOU: keep the key somewhere else, for example in your password manager."
echo "Show it with: cat $key   (keep all of it, from { to })"
echo "Without it nobody can open the copies when this computer is gone."
