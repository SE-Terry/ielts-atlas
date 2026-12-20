# Private Admin Portal integration boundaries

An independent feat/phase6d-private-admin-portal checkout already exists at /home/terry/Project/ielts-atlas-admin. Coordinate against its latest committed contracts. Phase 6B.2 adds no admin listener, endpoint or migration.

Keep apps/admin and its API private behind Tailscale Serve only. Require an independent owner session and server-side owner authorization on every operation. Keep secrets, cookies, origins and route registrations separate from learner services. No public Funnel or Vercel routing. Never enable public registration.

| Responsibility | Reuse and constraints |
|---|---|
| Accounts | packages/database/index.ts pool and Better Auth, packages/database/provision.ts for process-scoped signUpEmail. Reuse user, profile and session data. Revoke disabled sessions. |
| Resource intake | src/ielts_kb/acquisition/textbook*.py, private checksum objects and reviewed grants. Use scripts/workbook-import.ts dry run before reviewed publication. Keep source and learner data out of logs. |
| Delivery | packages/database/assets.ts checkedAsset and apps/api/src materials and textbooks services. Recheck withdrawal on metadata, search and stream requests. |
| Curriculum | Existing course-package and workbooks modules, versioned wb_* records and immutable attempts. Preserve practice and page foreign keys. |
| AI operations | Existing assessments, practice and recordings modules, packages/ai/queue.ts and assessment_runs. Reuse supported cancellation, retry, job events and shared budget enforcement. Never duplicate dispatch or expose provider secrets. |

Share service code, PostgreSQL and private storage under least privilege. Keep operator audit records separate from learner history. Report backup status from verified restore evidence. Coordinate migration numbering before combining branches.
