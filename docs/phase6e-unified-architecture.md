# One release with separate entry points

The learner Next.js application and its API retain the Passport routes, reader, course player, personal notes, FSRS, practice and assessment history. The private admin Next.js app connects to a separate owner API. Only apps/edge is deployed to Vercel. The edge, proxies, Tailscale and origin checks remain independent of authentication.

Both APIs use Better Auth over the same user identities. Admin sessions have a distinct signing secret, cookie prefix and admin_sessions registration. Admin requests check current owner status. Learner requests verify an unexpired, active, non-admin session including media and Speaking. Migration 071 serializes session insertion against status changes, revokes sessions on suspension, restoration or role change, and protects the final active owner. Changes do not erase attempts or submissions. Previously delivered bytes cannot be recalled. New Range requests must authenticate again. No public asset tokens are issued.

## Publishing and importing

- Question edits create a version and switch publication. Old practice retains its version. Course edits create unpublished immutable versions. Keep previous versions published for learners to finish.
- Workbook resources share wb_books, wb_resources, assets and wb_pages. Withdrawal hides resources, media, search, current position references and linked audio from the shelf while preserving saved state. Shared content is stored once. Progress stays keyed by owner.
- The Import Centre stages only inside ADMIN_STAGING_ROOT. Each job gets a separate manifests/admin-<uuid without hyphens>.json. Dry review inspects members in private scratch space. Storage rechecks content. Exclude unwanted archives at the top level. A volume decision is not a usage grant.
- Use a protected operator copy of manifest.json, preserving existing entries. Add the approved hash, volume, edition evidence, title, category, extraction and family grants, precise page selections, evidence and reviewer. Set volumeAudio for unmapped recordings. Set intakeAudio false for new admin audio so the decoder verifies it independently. Keep external AI off. Never authorize a teacher resource or answer key by renaming it. An instructionReviews entry is a private page-to-SHA-256 list for individual exercise blocks starting with the word answers, scoped to the verified source hash. Any other restricted block still rejects the page.
- Use the following commands with the correct private env and current release. Compare the staged manifest before registration. The selected book must already exist. Only stored, validated job items with positive matching decisions and independently reviewed grants can be registered. A scoped job excludes unrelated resources. Check counts and audit the job ID and grant revision. Repeating registration preserves an administrative withdrawal. Re-enable through the private portal only after review.

```bash
uv run ielts-kb textbooks rebuild --root "$TEXTBOOK_ROOT"
uv run ielts-kb textbooks validate --root "$TEXTBOOK_ROOT"
node --env-file="$ENV_FILE" --import tsx scripts/workbook-import.ts --publish-reviewed --admin-import="$JOB_ID" --dry-run
node --env-file="$ENV_FILE" --import tsx scripts/workbook-import.ts --publish-reviewed --admin-import="$JOB_ID"
```

The unrestricted-by-job form is for a complete approved manifest only. It blocks missing assets and can retire page references. Review the complete diff and take a backup first. Preserve edited metadata and verified mappings. Keep the conflicting Complete 6.5–7.5 ZIP withheld. A corrected collection needs edition and listening evidence before mapping.

Ordinary objective scoring is local. Writing and Speaking link to existing learner practice jobs and disclosures. Reopening a result does not enqueue another job. The portal exposes operational metadata and redacted errors. Provider policy and budgets remain shared. Do not put commercial material or private notes into reviewer context.
