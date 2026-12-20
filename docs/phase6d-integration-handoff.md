# Phase 6D: integration handoff (for Codex)

Branch `feat/phase6d-private-admin-portal`, worktree `/home/terry/Project/ielts-atlas-admin`. All commits are local: nothing was pushed, merged or deployed, and no production database, service, Funnel or Vercel setting was touched.

## What to merge

| Area | Files | Notes |
|---|---|---|
| New app | `apps/admin/**` | A separate Next app (`@atlas/admin`). It is not in `apps/edge`, so Vercel never builds it. It is excluded from the root `tsconfig.json` (it has its own). |
| New API process | `apps/api/src/admin/**`, `apps/api/package.json` (build also emits `dist/admin.js`) | Not imported by the learner API; a test enforces this. |
| Migration | `packages/database/migrations/070_phase6d_admin.sql` | Numbered after Codex's 060–062 to avoid a clash. Additive only. |
| Test guard | `packages/database/admin-test-target.ts` | Accepts only 127.0.0.1:55481 `atlas_admin_{dev,test}`. |
| Scripts | `scripts/admin-owner.ts`, `scripts/admin-seed.ts`; root `package.json`: `dev:admin-api`, `start:admin-api`, `admin:owner`, `test:admin`, `test:admin:e2e` | |
| Deploy proposal | `deploy/systemd/atlas-admin-{api,web}.service`, `.env.admin.example` (`.gitignore` allows it) | Not installed. |
| Docs | `docs/phase6d-*.md`, `docs/phase6d-owner-guide.md` | |

## Changes to shared code (review these closely)

1. **`packages/database/index.ts`:** adds `refuseInactive(email)` and calls it in the learner before-hook for `/sign-in/email`. It reads `to_jsonb(u)->>'status'`, so it works before and after migration 070. Disabled or archived accounts can no longer sign in to the learner app.
2. **`packages/ai/queue.ts`:** adds `retryUnfinished(jobId, detail, connection)`, which returns `not_retryable`, `nothing` or `retried`. It resets only failed and skipped runs, removes the consolidation, and records a retry event.
3. **`apps/api/src/assessments.ts`:** the learner retry route now calls `retryUnfinished` inside `db.transaction`. The behaviour should be unchanged, but the learner suite has not been re-run (see below).
4. **`tsconfig.json`:** excludes `apps/admin`. **`biome.json`:** ignores the admin CSS and icon, matching `apps/web`.

## Known conflicts and caveats

- **`scripts/workbook-import.ts --publish-reviewed` overwrites `wb_books.metadata`** from `config/textbooks.json`. Textbook record edits made in the portal would be lost on the next run. Suggested fix: skip books that have a row in `admin_revisions` (kind `book`), or merge admin fields over the config.
- **Registering stored imports.** The Import Centre stores verified originals and records the owner's textbook decisions in `admin_imports.review`. Creating `wb_resources` rows from them is still the workbook-import step. A small follow-up could read `admin_imports.review` there.
- **`linkedAudio`** is rebuilt by the portal from verified `admin_audio_mappings`. If workbook-import also writes `linkedAudio`, decide which one owns it. The portal adopts existing entries on first edit.

## Verification done here

| Check | Result |
|---|---|
| `pnpm test:admin` (atlas_admin_test) | 23/23 pass, run repeatedly |
| `pnpm test:admin:e2e` (dev servers, atlas_admin_dev) | 13/13 pass: sign-in, learner refusal, CSRF, users, last owner, import upload and cancel, mobile drawer, axe WCAG 2.2 AA on 16 pages in light and dark, tour |
| `tsc` root and `apps/admin`; biome on `apps/api`, `apps/admin` and admin scripts | Clean (warnings only: env names in turbo.json and `any` in tests) |
| `next build` and `next start` for `@atlas/admin` | Builds. A 16 MB chunk passes intact. Public `X-Forwarded-For` gets 403. CSP and security headers present. |
| Impeccable `detect` (sources and the rendered login page) | 0 findings |

**Not run:** the learner API and web suites (`pnpm test`, `pnpm test:e2e`). They are guarded to Codex's container on 55472, which this work must not use. Please run them after merging; the shared-code changes above are what they would catch.

## Suggested merge order

Merge Codex's 060–062 first, then this branch. Run `pnpm db:migrate` on a rehearsal copy and the learner suites. Then follow `phase6d-tailnet-deployment.md`.
