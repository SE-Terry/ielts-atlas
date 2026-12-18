# AI activation procedure (production)

**Requires the owner's explicit approval.** Until then, learner-facing AI stays off
(`AI_ENABLED=false`) and the live database stays at migrations 001–002.

Rehearsed 2026-12-18 on a restore of that day's production dump: migrations 003–008 applied in
1.7 s in one transaction; rubric import succeeded; user, practice, submission, card, prompt and
vocabulary counts identical before and after. All Phase 5 migrations only add tables, a foreign
key from a new table, and a replacement of the immutability trigger function; no existing data
is rewritten.

## Steps

1. **Backup:** `./deploy/backup.sh` (database, config incl. `.env.ai`, AI files). Note the dump name.
2. **Build:** `pnpm build`.
3. **Migrate:** `pnpm db:migrate` (applies 003–008 in one transaction; refuses to half-apply).
4. **Rubric:** `node --env-file=.env --import tsx scripts/rubric-import.ts /mnt/data/ielts-atlas/rubric/extracted.json reports/phase5-rubric-validation.json`.
5. **Services:** copy `deploy/systemd/atlas-assessment-worker.service` and the updated
   `atlas-api.service` to `~/.config/systemd/user/`, `systemctl --user daemon-reload`,
   `systemctl --user enable --now atlas-assessment-worker`, `systemctl --user restart atlas-api atlas-web`.
   The worker re-indexes knowledge (clean descriptor chunks) and adds missing vectors at start.
6. **Check:** `curl -s 127.0.0.1:3100/api/v1/health`; `journalctl --user -u atlas-assessment-worker -n 30`
   shows `worker-started` with both providers; the public front door still answers.
7. **Owner trial:** with `AI_ENABLED=true` only for a short trial, submit one Writing answer from
   the owner's account; confirm both reviews, consolidation, notification and the results page.
8. **Enable:** keep `AI_ENABLED=true`; set `SPEAKING_AUDIO_ENABLED=true` when Speaking is approved.

## Rollback

- Fast: set `AI_ENABLED=false` in `.env.ai`, restart atlas-api and the worker. Everything else
  keeps working; queued jobs wait.
- Full: stop the worker, restore the step-1 dump (`pg_restore --clean`), restore the previous
  build, restart services.
