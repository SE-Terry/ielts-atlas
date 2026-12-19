# Phase 6A integration handoff

This branch is for local review only. No production migration, deployment, push or merge was performed.

| Item | Value |
|---|---|
| Branch | feat/phase6a-textbook-workbooks |
| Worktree | /home/terry/Project/ielts-atlas-workbooks |
| Base on main | 5f6341dc59c542d2cc647cf55beb174989bc9659 |
| Final implementation | 80698e0 |
| Final documentation commit | Resolve the branch tip with git rev-parse feat/phase6a-textbook-workbooks. The private final report records the exact hash including this file. |
| Local preview | http://127.0.0.1:3610/textbooks and http://127.0.0.1:3610/courses |
| Local credentials | first@workbook.test with password in ignored reports/first.env.pass. Local invitation only. Never transfer these accounts. |

## Scope and review order

1. Review the [source decisions](textbook-source-policy.md) and [ingestion gates](textbook-ingestion.md). The seven Cambridge references are metadata with companion study. No commercial files were acquired. The Atlas guide, three approved demonstration pages, seven original synthetic MP3s and four independent courses are available in the isolated databases.
2. Inspect [architecture and routes](workbook-architecture.md), [curriculum](workbook-curriculum.md) and [interface](workbook-interface.md). The Next routes are /courses, /courses/[id], /workbook/[sessionId], /workbook/history, /workbook/review, /textbooks, /textbooks/[id] and /textbooks/[id]/reader. Unit and lesson selection live inside the course page. The book detail is also the companion.
3. Compare shared files with Phase 5.2 before integrating. Retain Claude's route registrations, provider eligibility, AI privacy, worker and deployment changes. Add the two side-effect imports in apps/api/src/app.ts. Reconcile the additional approved asset lookup in apps/api/src/materials.ts with any storage changes. Preserve the current exam publication, Range support and page allowlist. The shared contracts index exports learn.ts. No existing submission shape changes.
4. In apps/web/components/shell.tsx preserve Phase 5.2 visibility rules and add Learn after Overview. Keep the existing dashboard columns and add CourseShortcut and BookReviews in the aside. Progress adds CourseProgress and history. The shared practice/audio.tsx flex wrap fix protects narrow reader controls. Check existing Listening screens on integration. The new scripts/e2e-db.sh exclusions prevent copying workbook learner records. The generic clone script was never used in this checkout.
5. Verify apps/api/src/workbooks.ts against practices, submission_revisions and assessment_jobs after Claude's final schema lands. It expects owned practice ids, matching skill, revision session_id and owner, job revision_id, owner, created and status. Links open /practice/[sessionId] and /assessments/[id]. The existing practice submission workflow owns assessment opt-in and notifications. Recheck mock assessment completion against the merged application. This branch sends no provider requests. The mock queue suite showed an intermittent ordering failure in the existing Speaking concurrency test followed by a claim failure. A separate test-only commit in packages/ai/test/queue.test.ts waits for both mocks while transcription remains gated and guarantees cleanup even on failure. Review this hunk independently if Claude has updated the test. No worker or queue implementation changed.

## Migration and release

Use an isolated snapshot with equivalent schema and synthetic learners. Back up data and publication pointer. Run existing migrations through 009 plus the final Phase 5.2 dependencies before 060_phase6a_workbooks.sql and then 061_workbook_immutability.sql. The SQL runner sorts by filename and records applied filenames. Resolve numbering collisions before first shared application. Do not rename already applied files. 060 creates only wb_* tables, links and triggers. 061 replaces the two trigger bindings with a local function because the assessment trigger reads audio_id. Apply both before starting the API. Neither migration changes a Phase 5 table or trigger. Repeat migration to verify the ledger. Compare owner, session and attempt counts. Run the transactional version and immutability test after the API smoke test.

No new application packages or lockfile changes. Add operator-only TEXTBOOK_ROOT pointing to /mnt/data/ielts-atlas/textbooks and retain ASSET_ROOT for authenticated content. The isolated root uses data/attachments for a small private serving copy. Plan capacity on the data volume before loading large files. Preserve the existing academic content exports and runtime source permissions. Generate the guide with ReportLab and the original clips with eSpeak NG and FFmpeg or transfer reviewed matching hashes privately. Poppler and ffprobe must be available. Protect private files and operator commands. Never deploy course sources or raw media as public static files.

Follow [environment and test commands](workbook-development.md) and [authoring](workbook-content-authoring.md). Start with the isolated configuration only.

```sh
node --env-file=.env.e2e --import tsx packages/database/migrate.ts
node --env-file=.env.e2e --import tsx scripts/workbook-import.ts --dry-run
node --env-file=.env.e2e --import tsx scripts/workbook-import.ts
node --env-file=.env.e2e --import tsx scripts/workbook-check.mjs
node --env-file=.env.e2e --import tsx scripts/workbook-version-check.mjs
node --env-file=.env.e2e --import tsx apps/web/workbook-audit.mjs
```

Use [authorized acquisition](textbook-acquisition.md) before any --publish-reviewed reconciliation. A zero-entry reconciliation withdraws existing third-party publication. Only publish all-learner grants. For an emergency withdrawal disable the corresponding wb_resources publication and verify asset, page and search denial. Previously served media may remain in private browser caches for up to five minutes. Reconcile manifests before another import. For rollback restore the prior web and API builds together and leave additive tables and content intact. Preserve backups and historical attempts. Use a forward migration for schema correction. No automatic down migration or service restart.

## Review boundaries

The guide and curriculum are short original demonstrations. Commercial courses, private per-person digital licenses, OCR automation, automatic reconstruction of answer keys, AI grading in the Workbook, time credit, automatic word attribution to courses and multi-document bookmark history are outside the verified release. Instructor material remains excluded. The browser audit used Chromium and synthetic users. Check mobile Safari, assistive technologies, concurrent editing and large-asset behavior before deployment. The owner or Claude decides integration and rollout.

## Local changes

Run git log --reverse --oneline 5f6341d..feat/phase6a-textbook-workbooks for the complete list including this documentation commit. The following implementation history and file inventory were recorded before the final handoff commit.

```text
346cca6 Catalog seven Cambridge IELTS reference editions and discovery sources
5dbc847 docs: record isolated Phase 6A baseline and delivery checks
89ffc72 Gate textbook staging on reviewed rights, media verification and explicit display scope
a301743 Document Cambridge source evidence and private resource review
8c5572e Add four original Atlas courses with local listening media generation and editorial checks
b3d0fc5 Add learner course catalogue, workbook practice, notes and review
9c0c332 Persist versioned workbooks and private study records with server scoring and gated media
d05de94 Disambiguate learning assets and exercise learner isolation and practice links over HTTP
87620a8 Cache layout extraction independently of permissions and verify each publication from source
b3adbf4 Integrate the textbook companion, authenticated reader and course progress in Atlas
80698e0 Enforce workbook immutability independently and verify historical versions and revoked grants
1d96240 Document local setup, course publishing and learner ownership
0227c5e test: wait for both independent Speaking mocks and always release the transcription gate

apps/api/src/app.ts
apps/api/src/course-package.ts
apps/api/src/materials.ts
apps/api/src/textbooks.ts
apps/api/src/workbooks.ts
apps/api/test/workbook.test.ts
apps/web/app/(learning)/courses/[id]/page.tsx
apps/web/app/(learning)/courses/page.tsx
apps/web/app/(learning)/overview.tsx
apps/web/app/(learning)/progress/view.tsx
apps/web/app/(learning)/textbooks/[id]/page.tsx
apps/web/app/(learning)/textbooks/[id]/reader/page.tsx
apps/web/app/(learning)/textbooks/page.tsx
apps/web/app/(learning)/workbook/[sessionId]/page.tsx
apps/web/app/(learning)/workbook/history/page.tsx
apps/web/app/(learning)/workbook/review/page.tsx
apps/web/components/learn/courses.tsx
apps/web/components/learn/exercise.tsx
apps/web/components/learn/history.tsx
apps/web/components/learn/notes.tsx
apps/web/components/learn/practice.tsx
apps/web/components/learn/shared.tsx
apps/web/components/learn/workbook.tsx
apps/web/components/practice/audio.tsx
apps/web/components/shell.tsx
apps/web/components/textbooks.tsx
apps/web/lib/learn.ts
apps/web/test/learn.test.ts
apps/web/workbook-audit.mjs
config/textbooks.json
courses/advanced.json
courses/developing.json
courses/foundation.json
courses/intermediate.json
docs/textbook-acquisition.md
docs/textbook-ingestion.md
docs/textbook-source-policy.md
docs/workbook-architecture.md
docs/workbook-content-authoring.md
docs/workbook-curriculum.md
docs/workbook-development.md
docs/workbook-interface.md
packages/ai/test/queue.test.ts
packages/contracts/index.ts
packages/contracts/learn.ts
packages/database/migrations/060_phase6a_workbooks.sql
packages/database/migrations/061_workbook_immutability.sql
progress/phase6a-workbooks.md
scripts/e2e-db.sh
scripts/workbook-check.mjs
scripts/workbook-guide.py
scripts/workbook-import.ts
scripts/workbook-media.py
scripts/workbook-staging-check.py
scripts/workbook-version-check.mjs
src/ielts_kb/acquisition/textbook_media.py
src/ielts_kb/acquisition/textbooks.py
src/ielts_kb/cli.py
tests/test_curriculum.py
tests/test_textbooks.py
docs/phase6a-integration-handoff.md
```
