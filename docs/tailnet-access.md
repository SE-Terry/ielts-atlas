# Deployment: public front door, Funnel and tailnet

**Decision (2026-12-17, supersedes the earlier tailnet-only requirement):** IELTS Atlas is an internet-accessible, invitation-only learning platform. Its primary public entry point is the Vercel front door (`<project>.vercel.app`, project `ielts-atlas`, folder `apps/edge`). Tailscale Funnel stays on for port 8443 because the front door reaches the server through it. Tailnet devices may also use `https://<machine>.<tailnet>.ts.net:8443` directly. Everything stays on the owner's machine; Next.js, NestJS and PostgreSQL listen on loopback only. Accounts are created by the operator (`pnpm user:create`); public registration stays disabled (`ALLOW_SIGNUP=false`).

## How it is set up

| Piece | Setting |
|---|---|
| Front door | Vercel project, Root Directory `apps/edge`, builds only when that folder changes. Production env: `ATLAS_ORIGIN` (the Funnel URL), `ATLAS_EDGE_SECRET` (sensitive), `ATLAS_CANONICAL_HOST` (the one public host; any other host of the project redirects to it) |
| Funnel | `https://<machine>.<tailnet>.ts.net:8443` → `http://127.0.0.1:3000`, Funnel on. Only this port; other Serve and Funnel routes on the machine are separate and must not be changed |
| Web app | user service `atlas-web`, `next start` on 127.0.0.1:3000; reads `.env.web` (git-ignored): `ATLAS_EDGE_SECRET`, `ATLAS_PUBLIC_URL` (the front-door URL) |
| API | user service `atlas-api`, 127.0.0.1:3100, reached only through the web app |
| Database | Docker, 127.0.0.1:55437, `restart: unless-stopped` |
| `.env` | `AUTH_BASE_URL=https://<machine>.<tailnet>.ts.net:8443`; `ALLOWED_ORIGINS` = the front-door origin, the ts.net origin, `http://127.0.0.1:3000`, `http://localhost:3000`; `ALLOW_SIGNUP=false` |

## Install or reinstall

```bash
pnpm build
cp deploy/systemd/atlas-api.service deploy/systemd/atlas-web.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now atlas-api atlas-web
tailscale serve status                                      # look first: keep existing routes
tailscale funnel --bg --https=8443 http://127.0.0.1:3000
tailscale serve status                                      # :8443 must show "(Funnel on)"
```

Use `tailscale funnel` for this port, never `tailscale serve` on :8443: a `serve` command on the port (even one adding a single path) switches Funnel off for it, which takes the front door offline. Funnel needs the `funnel` attribute for this node in the tailnet policy and only allows ports 443, 8443 and 10000.

## How traffic is told apart

Tailscale writes the connecting address into `X-Forwarded-For` and discards any value the client sent (verified with a forged header over a real public Funnel connection). It passes `X-Real-IP` through untouched, so that header is never trusted. `apps/web/lib/guard.ts` classifies each request by that address:

| `X-Forwarded-For` | Kind | Treatment |
|---|---|---|
| absent | local (loopback) | no redirect, high limits |
| this machine's own tailnet address | local (this machine through its ts.net name) | no redirect, high limits |
| 100.64.0.0/10 or fd7a:115c:a1e0::/48 | tailnet device | served directly; per-device limits |
| any other address, with a valid `x-atlas-edge` signature | front-door visitor | served; the signed visitor address is used for limits |
| any other address, without a valid signature | direct public Funnel request | throttled, then **308 to the front door** (method kept), before any page, API route, file or sign-in is reached |

The front door signs `v1.<unix seconds>.<visitor ip>.<host>` with HMAC-SHA256 (`ATLAS_EDGE_SECRET`). The web server accepts it only from internet traffic, only when valid and under 5 minutes old, and strips it before forwarding. It then passes the client address to the API as `x-atlas-client-ip`, overwriting any value the browser sent. The API accepts that header only from loopback.

## Can the Funnel hostname bypass the front door?

No, as tested over a genuine public path: requests sent from outside the tailnet to Tailscale's public Funnel ingress for the ts.net name.

| Attempt on the Funnel hostname | Result |
|---|---|
| `GET /api/v1/me`, `/history`, `/login`, a file URL | 308 to the front door |
| `POST /api/auth/sign-in/email` | 308 to the front door (nothing processed) |
| forged `x-atlas-edge`, forged `X-Forwarded-For`, `X-Real-IP` | ignored; still 308 |
| a valid signature copied by a tailnet device | ignored for tailnet traffic |
| other ports (`:11434` llama-swap, `:8080` Open WebUI, `:55437` PostgreSQL, `:3000`, `:3100`) | no connection through Funnel |

The same checks are automated in `apps/web/test/guard.test.ts`. Even when `ATLAS_PUBLIC_URL` is unset, direct requests are not privileged: they get per-address limits, and every protected route still needs a session.

What stays public by design: the sign-in page, static build files (`/_next/…`, fonts, icon), `robots.txt`, and `/api/v1/health` (returns `{"ok":true}`).

## Protection

- **Authentication:** every page except sign-in, and every API route except health, requires a session; learner data is filtered by account and other accounts' ids return 404 (`apps/api/test/http.test.ts`). Files are served only through the authenticated asset route; restricted ones return 404.
- **Request throttle** (web server): 600 requests a minute per front-door visitor or direct public address, 1,500 per tailnet device. Over the limit: HTTP 429 with `Retry-After`.
- **Sign-in throttle:** 10 attempts per 10 minutes per visitor or public address, 20 per tailnet device, plus Better Auth's limit of 10 a minute per address.
- **Account lockout** (API): 5 wrong passwords for one email within 15 minutes lock that email for 15 minutes, from anywhere. Failures and lockouts are logged with the client address (`journalctl --user -u atlas-api | grep -E 'sign-in-failed|account-locked'`). Restarting `atlas-api` clears lockouts and limits.
- **Sessions and CSRF:** `__Secure-` HttpOnly SameSite=Lax cookies; Better Auth origin checks against `ALLOWED_ORIGINS` (a foreign origin gets 403).
- **Headers:** HSTS, a same-origin Content Security Policy, `X-Frame-Options: DENY`, nosniff, `robots.txt` disallowing all crawlers.
- **Not exposed:** llama-swap, Open WebUI, any assessment worker, model management endpoints and the database are not routed by Funnel or Vercel. The web server forwards only `/api/*`, and only to `API_INTERNAL_URL`. Paths that try to reach other services land on Atlas's sign-in page.

Rotate the front-door secret: generate a new value, `vercel env rm ATLAS_EDGE_SECRET production`, `vercel env add ATLAS_EDGE_SECRET production --sensitive`, update `.env.web`, redeploy (push a change under `apps/edge`, or `vercel deploy --prod`), then `systemctl --user restart atlas-web`. Each request through the front door costs about 0.2 s extra.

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

Anyone on the internet sees the sign-in page through the front door. Only accounts the operator provisioned get in. Give a family member access by sharing the machine with them in Tailscale (or adding their device), then create their account with `pnpm user:create`. Tailnet policy changes are made by the tailnet admin in the Tailscale console, not by this project.

## Check

```bash
tailscale serve status         # :8443 (tailnet only) → 127.0.0.1:3000
tailscale funnel status        # :8443 must be listed under "Funnel on"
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
