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
| `pnpm test` | Backend and web unit tests (see Tests). |
| `pnpm test:e2e` | Playwright end-to-end tests on an isolated stack (see Tests). |
| `pnpm typecheck` | TypeScript for the workspace and the web app. |
| `pnpm lint` | Biome. |

The web app forwards `/api/v1` and `/api/auth` to `API_INTERNAL_URL` (default `http://127.0.0.1:3100`), read at runtime by `apps/web/proxy.ts`.

## Environment

The web app needs no secrets. The API reads `.env` (see `.env.example`). For local-only use keep `AUTH_BASE_URL=http://127.0.0.1:3000`. For tailnet use, set it to the tailnet HTTPS origin and add that origin to `ALLOWED_ORIGINS`: see [tailnet access](tailnet-access.md). Restart the API after changing either.

## Accounts

There is no public sign-up. Create each learner from a shell:

```bash
read -rs -p 'Password ' pw; printf '%s' "$pw" | pnpm user:create someone@example.com "Display name"; unset pw
```

## Tests

| Command | What it runs |
|---|---|
| `pnpm test` | Backend tests (Vitest, temporary `atlas_test_*` databases: API contracts, scoring, drafts, lockout, learner isolation, sign-in required on every route) and web unit tests (front-door signature, client classification, throttle, proxy header handling). |
| `pnpm test:e2e` | Rebuilds the isolated `atlas_e2e` database, then Playwright against its own API (127.0.0.1:3110) and web server (127.0.0.1:3010). Never touches the live learning database. Needs `pnpm build` first. |
| `ATLAS_E2E_BASE_URL=<url> pnpm test:smoke` | Read-only checks against a running deployment (redirect to sign-in, 401s, origin check, security headers). Never signs in or writes. |

### The isolated end-to-end stack

`scripts/e2e-db.sh` drops and recreates `atlas_e2e` from the live database with `pg_dump --exclude-table-data` for every learner table (`user`, `session`, `account`, `verification`, `profiles`, `bookmarks`, `practices`, `selections`, `submissions`, `cards`, `reviews`), checks that each of those tables is empty in the copy, and provisions one test learner with a random password. Credentials and the stack's random auth secret go to `apps/web/e2e/.auth/` (git-ignored, mode 600). Playwright's `webServer` starts the API with `DATABASE_URL` pointing at `atlas_e2e` and the web server with `API_INTERNAL_URL` pointing at that API (the web server reads it at runtime), then stops both.

Projects: `smoke`, `setup` (signs in once), `desktop` (1440×900) and `mobile` (390×844). Specs cover sign-in and CSRF origin checks, catalogue counts against the API, Writing draft save, reload, offline recovery and submit, Reading scoring, Listening byte-range seeking, Speaking cue-card timers, FSRS review, bookmarks, settings, axe WCAG 2.2 A/AA checks in light and dark themes, 200% text, reduced motion, and layouts at 375, 390, 667 landscape and 768.

Install the browser once: `pnpm --filter @atlas/web exec playwright install chromium`. Reports go to `apps/web/playwright-report/` and `apps/web/test-results/` (git-ignored).
