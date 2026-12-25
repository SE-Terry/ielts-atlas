# AI operations

| Service | Unit (user) | Check |
|---|---|---|
| assessment worker | `atlas-assessment-worker.service` (installed and enabled 2026-12-19) | `journalctl --user -u atlas-assessment-worker` |
| speech recognition | `atlas-stt.service` | `curl 127.0.0.1:11437/health` |
| embeddings | `atlas-embeddings.service` | `curl 127.0.0.1:11436/health` |
| local model | llama-swap (system service) | `curl 127.0.0.1:11434/running` |

- **Monitor during heavy work:** `node scripts/ai-monitor.mjs <out.jsonl>` (GPU, Frigate, RAM).
- **Rubric:** `python -m ielts_kb.rubric <asset-root> <out.json> --report reports/phase5-rubric-validation.json`,
  then `scripts/rubric-import.ts` (refuses unvalidated or changed content).
- **Re-index knowledge / vectors:** the worker re-indexes at start when the catalogue changed
  and adds missing vectors in the background.
- **Real smoke tests (isolated DB, small spend):** `scripts/ai-real-assessment.ts`,
  `scripts/ai-real-speaking.ts`, `scripts/ai-gemini-smoke.mts`.
- **Backups:** nightly `deploy/backup.sh` (database incl. all AI tables; `.env.ai` in the config
  archive; recordings, rubric extraction and calibration transcripts to
  `/mnt/data/ielts-atlas-backups`). Restore verified 2026-12-18.
- **GPU sharing:** one local model at a time (llama-swap); local concurrency 1; tutor and
  enrichment yield to assessments.

## Controls (Phase 5.1)

- **Who can use AI:** every active learner (`AI_BETA_USERS=*`, `COMPANION_USERS=*`; new accounts
  need nothing), plus one switch per feature (`AI_WRITING_ENABLED`, `AI_SPEAKING_ENABLED`,
  `AI_TUTOR_ENABLED`, `AI_VOCABULARY_ENRICHMENT_ENABLED`, `AI_DUAL_REVIEW_ENABLED`).
  `AI_ENABLED=false` is the kill switch. The API enforces all of them: 403 = not on
  the list, which cannot happen with `*`; 503 = switched off. Restart `atlas-api`, `atlas-admin-api`
  and `atlas-assessment-worker` after editing.
- **Queue:** `node --env-file=.env --env-file-if-exists=.env.ai --import tsx scripts/ai-control.ts status|pause|resume|cancel-open --yes`.
  Pausing stops new runs from being claimed; running ones finish.
- **Spend:** `AI_DAILY_BUDGET_USD` / `AI_MONTHLY_BUDGET_USD` are reserved atomically before
  each Gemini call. When a cap would be exceeded, that Gemini run is marked skipped (never
  retried, so no unbounded paid retries) and the report comes from the local review alone. Learners see until
  when Gemini rests (`geminiPause` in `packages/ai/budget.ts`), and tutor questions go to the local model.
- **Structured-output reliability (Phase 5.2):** every model attempt writes one content-free
  row to `ai_structured_attempts` (outcome, failure category such as `truncated`,
  `field_too_long`, `missing_field`, `invalid_json`, output tokens vs. cap). Report:
  `scripts/ai-control.ts reliability [days]` (first-pass valid, valid after repair, failed, per
  provider and purpose). Repaired output never counts as first-pass.
- **Speaking pipeline:** worker providers `gemini`, `local` and `stt` (CPU transcription, one at a
  time). The local Speaking review waits for transcription; Gemini does not.
- **Watch:** `journalctl --user -u atlas-assessment-worker | grep -E 'ai-repair|run-failed'`.
  Repairs add 2–3 minutes each on the local model. If they are common, raise
  `LOCAL_AI_REVIEW_MAX_OUTPUT_TOKENS` (default 3,000) before changing the learner estimate.
- **Procedures:** activation, emergency stop and rollback are in `docs/ai-activation.md`.
- **Network:** who uses llama-swap and the (not applied) access proposal:
  `reports/phase5.2-network-client-inventory.md`, `reports/phase5.2-network-security.md`.
  llama-swap listens on all interfaces without keys; <lan-client> is an active client.
- **Local model:** routine and long-context entries, and how to switch, are in
  `reports/phase5.1-context-optimization.md` (git-ignored; copy kept on the host).
