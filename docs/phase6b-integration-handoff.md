# Unified Atlas handoff

Local review only. Branch integration/phase6b-unified-atlas lives at /home/terry/Project/ielts-atlas-integration. The local final report records the handoff hash. Run `git log --first-parent --oneline ff7e22f..HEAD` and `git diff --name-status ff7e22f HEAD` for the exact revision list and file inventory.

The application baseline ff7e22f and Workbook snapshot 7cd9e79 merged at c1ea8f6. Commit 95ff9b0 adds the private folder importer and libarchive-c. 08667ed handles edition review, OCR and staging. b221e1e adds migration 062, shared types and owned page references. 7b391d0 connects the dashboard, reader, practice links and browser tests. Passport e7d6070 was merged at 45fc21a after checkpoint 78114b9. The reviewed code ends at 2b1739f. See [Passport adapters](phase6b-frontend-integration-contract.md) and the private reports/phase6b.2-final-report.md for the handoff revision. No change to the source branches or production is required for review.

## Local environments

Use the [test isolation instructions](development.md). PostgreSQL 17 on loopback port 55472 is independent of both production and the previous development instance on 55461. Do not reset the old instance.

| Purpose | Loopback web / API | Database on 55472 |
|---|---|---|
| Scripted preview | 3630 / 3631 | atlas_e2e_preview |
| Family checks .env.e2e | 3632 / 3633 | atlas_integration_e2e |
| Scripted Playwright stack | 3010 / 3110 | atlas_e2e_integration |

The review host has a private launcher reports/b2/preview.sh and credentials reports/b2/preview.json. The preview is an independent clone with its own synthetic recordings. Never run two launchers. Use independent authentication secrets, disabled registration, loopback origins and mock-only assessment tests. TEXTBOOK_ROOT points to the private integration subdirectory on the data disk. Never use the production database or shared checkout environment. Run from the integration root.

```bash
set -eu
umask 077
node --env-file=.env.e2e -e 'const u=new URL(process.env.DATABASE_URL); if(u.host!=="127.0.0.1:55472"||u.pathname!=="/atlas_integration_e2e"||process.env.AUTH_BASE_URL!=="http://127.0.0.1:3632") process.exit(1)'
node --env-file=.env.e2e --import tsx packages/database/migrate.ts
node --env-file=.env.e2e --import tsx scripts/workbook-import.ts --dry-run --publish-reviewed
node --env-file=.env.e2e --import tsx scripts/workbook-import.ts --publish-reviewed
node --env-file=.env.e2e --import tsx scripts/workbook-check.mjs
node --env-file=.env.e2e --import tsx scripts/workbook-version-check.mjs
node --env-file=.env.e2e --import tsx apps/web/workbook-audit.mjs
```

Prepare [private intake](textbook-acquisition.md) and originals before seeding. Run family checks only on the disposable stack with both servers running. They create learners and temporarily withdraw a test guide. The separate scripted Playwright stack needs its own ignored stack.json and credentials.json. Use the existing scripted provider configuration and a synthetic catalogue copy. The optional workbook-links.spec.ts takes LINK_CASES as a JSON array of two synthetic records with practiceId, skill and assessmentId for completed Writing and Speaking jobs after seeding reviewed student resources. It does not request assessments.

## Validation and release boundary

Run uv run --offline pytest -ra with ASSET_ROOT for the descriptor fixtures, pnpm lint, pnpm typecheck, pnpm build, API and AI Vitest with one worker and a 30 second timeout, pnpm --filter @atlas/web test and pnpm --filter @atlas/web exec playwright test on the prepared stack. The isolated run passed 50 Python, 115 backend and AI, 17 web and 60 standard browser tests with eight optional cases run separately. The reader and Workbook report test passed separately. The family audit and commercial browser checks covered 42 states. Review the ignored reports/phase6b.2-* evidence locally.

All seven books have selected readable student pages. Only Complete 4–5 includes a distinct learner workbook. Keep conflicting audio, restricted supplements, keys and teacher resources private. No commercial exercise was automatically scored. Existing courses and the assessment pipeline remain independent. See [practice semantics](workbook-architecture.md), [migration rehearsal](phase6b-migration-rehearsal.md) and the [deployment proposal](phase6b-deployment-proposal.md). No production rollout or provider configuration change was attempted.
