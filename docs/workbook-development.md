# Isolated local Workbook environment

Use the dedicated checkout at /home/terry/Project/ielts-atlas-workbooks. Never source the primary checkout's .env. The running local PostgreSQL 17 container is atlas-workbook-db with volume atlas-workbook-pg and loopback port 55461. Keep separate credentials and auth secrets. Check port availability and docker ps before starting a new stack.

| Environment file | Database | Web | Nest |
|---|---|---:|---:|
| .env | atlas_workbook_dev | 3610 | 3611 |
| .env.e2e | atlas_workbook_e2e | 3612 | 3613 |

For a new installation create two empty databases owned by the isolated atlas role. Start from .env.example in the new checkout. Set DATABASE_URL to the corresponding database at 127.0.0.1 port 55461. Set AUTH_BASE_URL and ALLOWED_ORIGINS to the corresponding http://127.0.0.1 web origin, API_PORT to the Nest port and API_INTERNAL_URL to its loopback URL. Use a different random AUTH_SECRET of at least 32 characters in each file. Set ALLOW_SIGNUP=false and AI_ENABLED=false. Omit AI credentials. Use DATASET_ROOT=data and ASSET_ROOT=data/attachments with only authorized educational snapshots, their source inventory and validation reports. No learner exports are required. Set TEXTBOOK_ROOT=/mnt/data/ielts-atlas/textbooks with a private mode 700 directory. Protect both ignored environment files with mode 600.

Use Node 24, pnpm 10.34.10, uv, Python 3.12+, Poppler tools, FFmpeg, eSpeak NG, Chromium and the repo lockfiles. The PDF guide uses ReportLab as an isolated build tool. No new application dependency or AI worker is required.

```sh
pnpm install --frozen-lockfile
uv sync
pnpm --filter @atlas/web exec playwright install chromium
node --env-file=.env --import tsx packages/database/migrate.ts
node --env-file=.env --import tsx packages/dataset-importer/cli.ts
node --env-file=.env.e2e --import tsx packages/database/migrate.ts
node --env-file=.env.e2e --import tsx packages/dataset-importer/cli.ts
export TEXTBOOK_ROOT=/mnt/data/ielts-atlas/textbooks
install -d -m 700 "$TEXTBOOK_ROOT" "$TEXTBOOK_ROOT/original" "$TEXTBOOK_ROOT/staging"
uv run --with reportlab python scripts/workbook-guide.py
python3 scripts/workbook-media.py --output "$TEXTBOOK_ROOT/original"
uv run ielts-kb textbooks rebuild
uv run ielts-kb textbooks validate
node --env-file=.env --import tsx scripts/workbook-import.ts --dry-run
node --env-file=.env --import tsx scripts/workbook-import.ts
node --env-file=.env.e2e --import tsx scripts/workbook-import.ts
pnpm build
```

Rebuilding audio with different encoder versions can change its hash. Preserve the exact original files for a previously imported version. The supplied local setup already has them. In a fresh database use pnpm user:create with email and display name arguments and a private password on stdin. These credentials belong only to the local stack.

Run each command below in a separate shell in this checkout. Do not start a second copy on occupied ports.

```sh
node --env-file=.env apps/api/dist/main.js
(cd apps/web && API_INTERNAL_URL=http://127.0.0.1:3611 pnpm exec next start --hostname 127.0.0.1 --port 3610)
node --env-file=.env.e2e apps/api/dist/main.js
(cd apps/web && API_INTERNAL_URL=http://127.0.0.1:3613 pnpm exec next start --hostname 127.0.0.1 --port 3612)
```

## Verification

Run from the root after checking the two database URLs. The existing generic test:e2e command uses the live catalogue clone workflow. Skip it in this isolated checkout. The dedicated checks use new random local accounts. The database role for pnpm test needs permission to create and remove temporary test databases on the isolated instance.

```sh
uv run --offline pytest -ra
uv run --offline ruff check src/ielts_kb/acquisition/textbook*.py tests/test_{curriculum,textbooks}.py scripts/workbook*.py
pnpm lint
pnpm typecheck
pnpm exec tsc --noEmit --skipLibCheck --moduleResolution bundler --module ESNext --target es2023 --strict --types node scripts/workbook-import.ts
pnpm test
pnpm build
uv run --offline python scripts/workbook-staging-check.py
node --env-file=.env.e2e --import tsx scripts/workbook-check.mjs
node --env-file=.env.e2e --import tsx scripts/workbook-version-check.mjs
node --env-file=.env.e2e --import tsx apps/web/workbook-audit.mjs
```

The staging check uses a temporary copy of original media under the default private staging directory, with no publication. The API check expects the reference educational fixture and four original programmes. Run it before the transactional version check. The browser audit creates new synthetic learners, screenshots under reports/screens-6a1 and reports/workbook-axe-6a1.json. Keep outputs private. The web app needs only the loopback API URL. The API needs TEXTBOOK_ROOT for published family assets. Do not forward DB or acquisition secrets into the browser build.

Run workbook-check.mjs and workbook-audit.mjs sequentially. The API test temporarily withdraws the field guide in the E2E database to prove that a known URL, search, page text, metadata and the original media all become inaccessible even for signed-in users. The finally block restores the original publication flags. In case of a hard interruption, repeat the original-only E2E import before browser testing.

## Unified integration checkout

See [Phase 6B](phase6b-integration-handoff.md) for isolated ports, database guards and test commands. Keep the original Workbook services separate. Never load an environment file from a different checkout. The synthetic preview account is local to this installation.
