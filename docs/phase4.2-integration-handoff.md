# Phase 4.2 integration handoff (for Codex)

Branch: `feat/phase4.2-immersive-frontend`, worktree `/home/terry/Project/ielts-atlas-redesign`, based on
`main` at `ff7e22f`. Frontend only: no API, contract, database, migration, worker or provider change.

## Commits

1. `test:` side-by-side e2e stacks (`ATLAS_E2E_DB`, `ATLAS_E2E_WEB_PORT`, `ATLAS_E2E_API_PORT`), the design
   screenshot tour, `scripts/preview-stack.sh`.
2. `feat(web):` practice screens follow the computer-delivered IELTS test (exam frame, Practice mode and
   Test conditions).
3. `feat(web):` Passport design system, new shell and Overview, AI report presentation.
4. `feat(web):` remaining pages, presentational textbook/reader/course/Workbook components, illustrations,
   motion, docs.

## How to merge

1. Merge `main` (or the integration branch) into a copy of this branch, or the reverse; the conflict list
   is in [phase4.2-design-integration-contract.md](phase4.2-design-integration-contract.md#files-both-branches-are-likely-to-touch).
   For `shell.tsx`, `globals.css`, `ui.tsx` and `overview.tsx`, keep the redesign version and re-apply
   Phase 6 additions on top.
2. Add the textbook link to the `resources` array in `components/shell.tsx`.
3. Map the textbook API onto `components/resources/types.ts` and render the components from real routes.
4. Run `pnpm --filter @atlas/web build`, `pnpm --filter @atlas/web test`, `npx biome lint apps/web` and the
   Playwright suite (`--project=desktop`). The suite expects these selectors from the redesign:
   - Sign-out sits in the account menu on desktop: open `button` named `/^Account:/` first.
   - The phone drawer is the `dialog` named "Menu"; its links are in the `nav` named "All pages".
   - Bottom tabs: `nav` named "Quick" (Overview, Writing, Speaking, Reading, Vocabulary).
5. Delete `app/design-preview/` and `components/resources/fixtures.ts` when the real routes exist, or leave
   them: the page returns 404 unless `ATLAS_DESIGN_PREVIEW=1`.

## Running the redesign beside other stacks

```sh
COMPOSE_PROJECT_NAME=ielts-atlas ATLAS_E2E_DB=atlas_e2e_redesign \
  ATLAS_E2E_STORAGE=/mnt/data/ielts-atlas/redesign-e2e-storage ./scripts/e2e-db.sh
ATLAS_E2E_WEB_PORT=3721 ATLAS_E2E_API_PORT=3821 npx playwright test --project=desktop   # from apps/web
./scripts/preview-stack.sh      # dev preview on 3720/3820; PREVIEW_BUILD=1 for next start
```

`COMPOSE_PROJECT_NAME` is needed in a worktree, because docker compose otherwise names the project
after the folder and cannot find the shared Postgres service. `e2e-db.sh` copies the catalogue from the live
database with `pg_dump` (learner rows excluded) into the named test database. During one reset in
Phase 4.2 a Postgres backend crashed and the shared server restarted to recover (about 25 seconds). A
retry completed cleanly; the cause was not identified. Avoid running resets while production is busy.

## Behaviour that changed on purpose

- Detail pages offer **Start under test conditions** next to the normal start button; such sessions are
  timed with the existing `seconds` field and hand in automatically.
- Listening under test conditions plays the recording once (no pause or seek).
- Progress shows no band estimates (unchanged rule; a test enforces it).

## Known gaps

- The 1024–1055px desktop width uses the menu drawer rather than the full top bar.
- Physical iPhone Safari recording remains unverified (unchanged; the experimental notice stays).
- Per-route transferred bytes were not measured against production; build totals are in
  `reports/phase4.2-performance-report.md` (git-ignored folder, copied into the PR description if needed).
