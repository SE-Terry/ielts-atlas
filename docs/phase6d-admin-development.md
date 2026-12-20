# Private Administration Portal development

Ports 3200 and 3201 belong to live services on the HPE host. Do not use these ports for local tests. The unified suite uses PostgreSQL 17 on 127.0.0.1 port 55472 with the isolated atlas-phase6b2-test container described in [development](development.md). The legacy 55481 target remains accepted by the standalone seed guard.

Use two separate user-free copies of atlas_fixture named atlas_6e_dev and atlas_6e_test, role atlas_test. Supply the corresponding private .env.admin-dev and .env.admin-test using the base and admin examples. Set unique AUTH_SECRET and ADMIN_AUTH_SECRET, AI_ENABLED=false, ALLOW_SIGNUP=false, ADMIN_ORIGIN and AUTH_BASE_URL to http://127.0.0.1:3662, ADMIN_API_PORT to 3663 and dedicated data locations for each test database. Use a local Python with the locked intake dependencies. Only synthetic credentials belong here.

For each fixture run packages/database/migrate.ts and scripts/admin-seed.ts via node --env-file=.env.admin-test --import tsx, substituting .env.admin-dev for the browser stack. Credentials go to ~/.config/ielts-atlas-admin/<database>-credentials.json. Run pnpm test:admin. The combined pnpm test also calls this suite. Never run a test seed against the paired review preview.

Use pnpm dev:admin-api and pnpm --filter @atlas/admin dev when the preview is stopped. Build with ADMIN_API_INTERNAL_URL=http://127.0.0.1:3663 for production-mode local review. The admin rewrite is compiled into the build. Verify the synthetic API is active before browser tests.

```bash
ADMIN_TOUR_DIR="$PWD/reports/admin-tour" ADMIN_E2E_DB=atlas_6e_dev ADMIN_E2E_BASE_URL=http://127.0.0.1:3662 pnpm test:admin:e2e
```

## Conventions

- Every route goes through `handle(router, method, path, paramsSchema, inputSchema, run)`. Never read `req.body` directly. Schemas are `strictObject`.
- Drizzle expands JS arrays into tuples, so use `textArray()` for `= any(...)`.
- Audit through the `audit` helper passed to `run`. Never put request bodies, passwords or learner text in `summary`.
- The import router is the only one that sees raw bodies (chunk uploads). Every other request is parsed as JSON at most 2 MB.
- UI primitives live in `apps/admin/components/ui.tsx`. Use `ConfirmButton` for actions that cannot be undone, and give visible feedback on success.
