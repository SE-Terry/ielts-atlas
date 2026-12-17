# Tailscale access (tailnet and public)

IELTS Atlas is served from this machine through Tailscale on a dedicated HTTPS port. With **Serve** it is reachable only from the owner's tailnet; with **Funnel** on the same port it is also reachable from the public internet. Either way only provisioned accounts can sign in, and the API and database stay on loopback.

## How it is set up

| Piece | Setting |
|---|---|
| Serve / Funnel | `https://<machine>.<tailnet>.ts.net:8443` → `http://127.0.0.1:3000` (Funnel on = public) |
| Web app | user service `atlas-web`, `next start` on 127.0.0.1:3000 |
| API | user service `atlas-api`, 127.0.0.1:3100, not exposed by Serve |
| Database | Docker, 127.0.0.1:55437, `restart: unless-stopped` |
| `.env` | `AUTH_BASE_URL=https://<machine>.<tailnet>.ts.net:8443`; `ALLOWED_ORIGINS` = that origin plus `http://127.0.0.1:3000,http://localhost:3000` |

A separate port keeps any other Serve routes on the machine untouched.

## Install or reinstall

```bash
pnpm build
cp deploy/systemd/atlas-api.service deploy/systemd/atlas-web.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now atlas-api atlas-web
tailscale serve status                       # look first: keep existing routes
tailscale serve --bg --https=8443 http://127.0.0.1:3000    # tailnet only
# or, to make it public as well:
tailscale funnel --bg --https=8443 http://127.0.0.1:3000
tailscale serve status                       # shows "(tailnet only)" or "(Funnel on)"
```

Funnel needs the `funnel` attribute for this node in the tailnet policy and only allows ports 443, 8443 and 10000.

## Public domain: the Vercel front door

The public address is a Vercel project (`apps/edge`, production domain `<project>.vercel.app`). It holds no data: its Routing Middleware forwards every request to the Funnel URL and adds `x-atlas-edge`, which carries the visitor's IP and the host they used, signed with HMAC-SHA256 using `ATLAS_EDGE_SECRET`. The web server (`apps/web/lib/guard.ts`) accepts that address only when the signature is valid and under 5 minutes old, so throttles and Better Auth's limits apply per visitor. With `ATLAS_PUBLIC_URL` set, public requests that come straight to the Funnel URL are redirected to the front door. Tailnet devices still use the ts.net URL directly.

| Where | Setting |
|---|---|
| Vercel project | Root Directory `apps/edge`; builds only when that folder changes; production env `ATLAS_ORIGIN` (the Funnel URL) and `ATLAS_EDGE_SECRET` (sensitive) |
| `.env.web` (git-ignored, read by `atlas-web` through `EnvironmentFile`) | `ATLAS_EDGE_SECRET` (same value), `ATLAS_PUBLIC_URL` (the front-door URL) |
| `.env` | add the front-door origin to `ALLOWED_ORIGINS` |

Rotate the secret: generate a new value, `vercel env rm ATLAS_EDGE_SECRET production`, `vercel env add ATLAS_EDGE_SECRET production --sensitive`, update `.env.web`, redeploy (`vercel deploy --prod` from a checkout, or push a change under `apps/edge`), then `systemctl --user restart atlas-web`. Each request through the front door costs about 0.2 s extra.

## Protection when public

Funnel itself does not tell the app the visitor's IP address: every public request arrives with this machine's own tailnet address (the front door above fixes this). Tailnet devices arrive with their own addresses. Limits:

- **Request throttle** (web server, `apps/web/lib/guard.ts`): 600 requests a minute per front-door visitor, 1,500 per tailnet device, and 1,500 for unidentified public traffic together. Over the limit: HTTP 429 with `Retry-After`.
- **Sign-in throttle**: 10 sign-in attempts per 10 minutes per front-door visitor (20 per tailnet device; 20 shared by unidentified public traffic), plus Better Auth's own limit of 10 a minute per address.
- **Account lockout** (API): 5 wrong passwords for one email within 15 minutes lock that email for 15 minutes, from anywhere. Failures and lockouts are logged (`journalctl --user -u atlas-api | grep -E 'sign-in-failed|account-locked'`). Restarting `atlas-api` clears lockouts and limits.
- No public sign-up; origin checks, `__Secure-` HttpOnly cookies, HSTS, a same-origin Content Security Policy, `X-Frame-Options: DENY`, and `robots.txt` disallowing all crawlers.
- `X-Real-IP` from the internet is discarded; only the web server's own `x-atlas-client-ip` is trusted by the API, and only from loopback.

Trade-off: because public visitors share one budget, a flood or a password-guessing run from the internet can make public sign-in wait for a few minutes for everyone. Learners on the tailnet are unaffected. Use long passwords (the minimum is 10 characters).

## Backups

`deploy/backup.sh` runs nightly at 03:30 from the user timer `atlas-backup.timer` (missed runs happen at next boot) and writes to `~/Backups/ielts-atlas` (mode 700; set `ATLAS_BACKUP_DIR` to move it):

| File | Contents | Kept |
|---|---|---|
| `atlas-<stamp>.dump` | `pg_dump` of the whole database: accounts, learner data, the published catalogue. Checked with `pg_restore --list` before it counts | 14 days |
| `config-<stamp>.tar.gz` | `.env`, `.env.web`, the atlas systemd units, the Tailscale Serve config, `reports/` (import and validation provenance), `data/sources.json` | 14 days |
| `data-<fingerprint>.tar.gz` | `data/` (educational assets, exports, manifests, future learner uploads) and `Legacy MsG/`. Written only when their contents change | newest 3 |

The archives hold secrets and private study material: keep the folder private, off Git, and copy it to another disk or machine from time to time.

`deploy/restore-check.sh` proves the newest backup restores without touching anything live: it restores the dump into a scratch database (`atlas_restore_check`) and compares every table's row count with the live database, extracts the archives into a scratch folder and compares every educational file's SHA-256 with the live copy, then removes both.

```bash
cp deploy/systemd/atlas-backup.service deploy/systemd/atlas-backup.timer ~/.config/systemd/user/
systemctl --user daemon-reload && systemctl --user enable --now atlas-backup.timer
systemctl --user start atlas-backup.service          # run one now
./deploy/restore-check.sh                            # verify the newest backup
```

Real restore (after stopping the services): restore the dump into a new database and point `DATABASE_URL` at it (or rename it into place), and extract `data-*.tar.gz` and `config-*.tar.gz` at the repository root. Never restore over the live database while the API is running.

## Who can open it

With Funnel on, anyone on the internet sees the sign-in page; with Serve only, devices on the tailnet do. Only provisioned accounts get in. Give a family member access by sharing the machine with them in Tailscale (or adding their device), then create their account with `pnpm user:create`. Tailnet policy changes are made by the tailnet admin in the Tailscale console, not by this project.

## Check

```bash
tailscale serve status         # :8443 (tailnet only) → 127.0.0.1:3000
tailscale funnel status        # lists :8443 under "Funnel on" only when public access is intended
ss -ltn | grep -E ':(3000|3100|55437) '   # all 127.0.0.1
curl -sI https://<machine>.<tailnet>.ts.net:8443/ | head -1   # 307 to /login
systemctl --user status atlas-api atlas-web
journalctl --user -u atlas-web -u atlas-api -n 50
```

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| "The study server is not responding" | The API is down: `systemctl --user restart atlas-api`, check the database with `docker compose ps`. |
| Sign-in returns 403 | The page's origin is not in `ALLOWED_ORIGINS`. Add the exact origin (scheme, host, port), restart `atlas-api`. |
| Signed in, but every page returns to sign-in | `AUTH_BASE_URL` is `https` while you are using plain `http` from another host; use the tailnet URL. |
| Browser certificate warning | Enable HTTPS certificates for the tailnet in the Tailscale admin console, then reopen the URL. |
| Site unreachable from a device | The device is not on the tailnet, or access controls block it. |
| Audio does not seek | Asset responses must keep `Accept-Ranges`; check with `curl -I -H 'Range: bytes=0-1'` and a session cookie. |

## Remove

```bash
tailscale funnel --https=8443 off              # back to tailnet only: then re-run the serve command
tailscale serve --https=8443 off
systemctl --user disable --now atlas-web atlas-api
```
