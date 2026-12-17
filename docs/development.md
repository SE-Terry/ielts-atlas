# Development

Node 24, pnpm 10.34, Docker Compose and Poppler (`pdftoppm`) on Linux. Install and import the dataset first with the [backend guide](backend.md).

## Commands

| Command | What it does |
|---|---|
| `docker compose up -d --wait postgres` | Start PostgreSQL on loopback port 55437 (restarts with Docker unless stopped). |
| `pnpm dev` | API (port 3100) and web app (port 3000) in watch mode, both on 127.0.0.1. |
| `pnpm dev:api` / `pnpm dev:web` | One of them. |
| `pnpm build` | Production builds of the API (`apps/api/dist`) and web app (`apps/web/.next`). |
| `pnpm start:api` / `pnpm start:web` | Run the production builds in the foreground. Persistent services: [tailnet access](tailnet-access.md). |
| `pnpm test` | Backend tests (Vitest). They create and drop temporary `atlas_test_*` databases. |
| `pnpm test:e2e` | Playwright end-to-end tests against a running web app (see below). |
| `pnpm typecheck` | TypeScript for the workspace and the web app. |
| `pnpm lint` | Biome. |

The web app reads `API_INTERNAL_URL` at build time for its same-origin forwarding (default `http://127.0.0.1:3100`). Rebuild after changing it.

## Environment

The web app needs no secrets. The API reads `.env` (see `.env.example`). For local-only use keep `AUTH_BASE_URL=http://127.0.0.1:3000`. For tailnet use, set it to the tailnet HTTPS origin and add that origin to `ALLOWED_ORIGINS`: see [tailnet access](tailnet-access.md). Restart the API after changing either.

## Accounts

There is no public sign-up. Create each learner from a shell:

```bash
read -rs -p 'Password ' pw; printf '%s' "$pw" | pnpm user:create someone@example.com "Display name"; unset pw
```

## End-to-end tests

The suite signs in as a designated test learner and runs against a real server, so it exercises the same proxy, cookies and asset delivery a learner uses. It writes practice sessions, bookmarks, review cards and preferences for that account only.

1. Create the account once (any address you control or a reserved one such as `e2e-learner@atlas.invalid`) with `pnpm user:create`.
2. Store its credentials in `apps/web/e2e/.auth/credentials.json` as `{"email": "...", "password": "..."}`, or export `ATLAS_E2E_EMAIL` and `ATLAS_E2E_PASSWORD`. The `.auth` folder is git-ignored; keep it mode 700.
3. Install the browser once: `pnpm --filter @atlas/web exec playwright install chromium`.
4. Run against the loopback server, or the tailnet URL:

```bash
pnpm test:e2e
ATLAS_E2E_BASE_URL=https://<project>.vercel.app pnpm test:e2e   # through the public front door
# From the server itself, the ts.net URL counts as public and redirects to the front door.
```

Projects: `setup` (sign in once), `desktop` (1440×900) and `mobile` (390×844). Specs cover sign-in and CSRF origin checks, catalogue counts against the API, Writing draft save, reload, offline recovery and submit, Reading scoring, Listening byte-range seeking, Speaking cue-card timers, FSRS review, bookmarks, settings, axe WCAG 2.2 A/AA checks in light and dark themes, 200% text, reduced motion, and layouts at 375, 390, 667 landscape and 768.

Reports go to `apps/web/playwright-report/` and `apps/web/test-results/` (git-ignored; they can contain screenshots of the test account).
