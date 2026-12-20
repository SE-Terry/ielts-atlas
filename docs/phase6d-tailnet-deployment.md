# Phase 6D: tailnet deployment proposal (not applied)

**Status: proposal only.** Nothing here has been run on the production host. Applying it is the owner's decision. Each step says what it touches.

## Target

| Item | Value |
|---|---|
| Admin web | `atlas-admin-web` user service, `next start` on 127.0.0.1:3200 |
| Admin API | `atlas-admin-api` user service, 127.0.0.1:3201 |
| Tailnet URL | `https://<machine>.<tailnet>.ts.net:9443`, **tailnet only (Serve, never Funnel)** |
| Existing routes left alone | :443 (tailnet → 127.0.0.1:18789), :8443 (Funnel → learner web :3000), :10000 (Funnel) |

Port 9443 is not one of Funnel's ports (443, 8443, 10000), so the admin URL cannot be made public by a stray `funnel` command.

## Steps

1. **Back up first.** Run `deploy/backup.sh` and confirm that `atlas-backup.service` last reported Result=success.
2. **Merge and build** (after review, by the integrator):
   ```bash
   cd ~/Project/ielts-atlas && git pull && pnpm install --frozen-lockfile && pnpm build && pnpm --filter @atlas/admin build
   ```
3. **Migrate.** `pnpm db:migrate` applies `070_phase6d_admin.sql`. It is additive: new columns have defaults (`role='learner'`, `status='active'`) and new tables start empty. Learners keep signing in throughout.
4. **Admin settings.** `cp .env.admin.example .env.admin && chmod 600 .env.admin`, then fill in `ADMIN_ORIGIN` with the 9443 URL and a fresh `ADMIN_AUTH_SECRET` (`openssl rand -base64 48`, different from `AUTH_SECRET`).
5. **First owner.** `pnpm admin:owner <your learner email>` promotes your existing account once and refuses if an owner already exists. There is no default admin account.
6. **Services.**
   ```bash
   cp deploy/systemd/atlas-admin-api.service deploy/systemd/atlas-admin-web.service ~/.config/systemd/user/
   systemctl --user daemon-reload
   systemctl --user enable --now atlas-admin-api atlas-admin-web
   curl -s http://127.0.0.1:3201/api/admin/health       # {"ok":true}
   ```
7. **Tailnet route.** Look first, add one route, then look again:
   ```bash
   tailscale serve status                                  # note :443, :8443 (Funnel on), :10000
   tailscale serve --bg --https=9443 http://127.0.0.1:3200
   tailscale serve status                                  # :9443 tailnet only; :8443 still "(Funnel on)"
   ```
   Never run `tailscale serve reset`, `tailscale funnel` for 9443, or any `serve` command on :8443 (that switches the learner Funnel off).
8. **Verify.**
   - From a tailnet device, open the 9443 URL and sign in as the owner.
   - Check that a learner account is refused.
   - From off the tailnet (phone on mobile data), confirm the URL does not resolve or connect.
   - Confirm `https://<front door>/api/admin/health` returns the learner app's 404, not the admin API.

## Rollback

```bash
tailscale serve --https=9443 off                 # removes only the admin route
systemctl --user disable --now atlas-admin-web atlas-admin-api
```

Migration 070 can stay in place: the learner app ignores the new tables, and the defaults keep every account active. To fully revert, restore the backup taken in step 1. The `role` and `status` columns are read by `refuseInactive` only through `to_jsonb(u)->>'status'`, so the learner app runs with or without them.

## Resource notes

The admin API is idle unless used. The textbook intake is the only heavy job. It runs one at a time at nice 10, and the API checks for a 20 GB free-space reserve on the staging disk. The portal never loads a model; the provider status probes llama-swap `/running`, which lists loaded models without loading one.
