# Phase 6D: developing the Admin Portal

All development and tests use a dedicated container and synthetic data. They never use the production database (55437) or Codex's test containers (55461, 55472).

## One-time setup

```bash
# PostgreSQL 17 for admin work only (127.0.0.1:55481, 768 MB). The password is in ~/.config/ielts-atlas-admin/test-db.pass.
docker run -d --name atlas-admin-test --restart unless-stopped -p 127.0.0.1:55481:5432 -m 768m \
  -e POSTGRES_USER=atlas_admin_test -e POSTGRES_PASSWORD="$(cat ~/.config/ielts-atlas-admin/test-db.pass)" \
  -e POSTGRES_DB=atlas_admin_test -v atlas-admin-test-data:/var/lib/postgresql/data postgres:17
docker exec atlas-admin-test createdb -U atlas_admin_test atlas_admin_dev
```

`.env.admin-dev` and `.env.admin-test` are git-ignored and written with umask 077. Each holds:
- `DATABASE_URL` pointing at `atlas_admin_dev` or `atlas_admin_test`.
- Random `AUTH_SECRET` and `ADMIN_AUTH_SECRET`, plus `AI_ENABLED=false` and `ALLOW_SIGNUP=false`.
- Ports: dev uses 3201 for the API and 3200 for the web; test uses 3241 and 3240.
- `TEXTBOOK_ROOT`, `ADMIN_STAGING_ROOT` and `AI_STORAGE_PATH` under `/mnt/data/ielts-atlas/admin-{dev,test}/`.
- `ADMIN_INTAKE_PYTHON`, pointing at this checkout's `.venv/bin/python`.

`packages/database/admin-test-target.ts` refuses anything except `127.0.0.1:55481`, user `atlas_admin_test`, and database `atlas_admin_dev` or `atlas_admin_test`. The seed script and the integration tests call it first.

```bash
# Schema, public catalogue, synthetic data (repeat for .env.admin-test)
node --env-file=.env.admin-dev --import tsx packages/database/migrate.ts
node --env-file=.env.admin-dev --import tsx packages/dataset-importer/cli.ts
node --env-file=.env.admin-dev --import tsx scripts/admin-seed.ts
# Python environment for the textbook intake (runtime dependencies only)
uv sync --no-dev --no-install-package playwright
```

The seed creates three synthetic accounts: an owner, a learner and a second learner, all `admin-*@atlas.test`. Their random passwords go to `~/.config/ielts-atlas-admin/<db>-credentials.json` (mode 600) and are never printed. It also creates:
- two synthetic textbooks, a generated three-page PDF, three generated tone MP3s and a teacher-notes PDF;
- `synthetic-course` v1;
- two synthetic assessment jobs. Their error text holds a fake key and URL for the redaction tests.

## Run

```bash
pnpm dev:admin-api                                     # 127.0.0.1:3201 (.env.admin-dev)
cd apps/admin && ADMIN_API_INTERNAL_URL=http://127.0.0.1:3201 pnpm dev   # 127.0.0.1:3200
```

Sign in at http://127.0.0.1:3200 with the owner account from the credentials file.

## Test

| Command | What | Database |
|---|---|---|
| `pnpm test:admin` | 22 backend integration tests: authorization, network rule, CSRF, users, last owner, catalogue revision, mappings, courses, uploads, the real textbook intake, AI retry and cancel, audit, public boundary | atlas_admin_test |
| `pnpm test:admin:e2e` | 13 Playwright tests: sign-in, learner refusal, user lifecycle, import upload and cancel, mobile drawer, axe WCAG 2.2 AA on 16 pages in light and dark, design-tour screenshots | atlas_admin_dev (through the dev servers) |

The browser suite signs in once (`e2e/auth.setup.ts`) because admin sign-in allows 5 attempts per minute. Tour screenshots go to `/mnt/data/ielts-atlas/admin-dev/tour` (`ADMIN_TOUR_DIR`).

## Conventions

- Every route goes through `handle(router, method, path, paramsSchema, inputSchema, run)`. Never read `req.body` directly. Schemas are `strictObject`.
- Drizzle expands JS arrays into tuples, so use `textArray()` for `= any(...)`.
- Audit through the `audit` helper passed to `run`. Never put request bodies, passwords or learner text in `summary`.
- The import router is the only one that sees raw bodies (chunk uploads). Every other request is parsed as JSON at most 2 MB.
- UI primitives live in `apps/admin/components/ui.tsx`. Use `ConfirmButton` for actions that cannot be undone, and give visible feedback on success.
