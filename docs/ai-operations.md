# AI operations

| Service | Unit (user) | Check |
|---|---|---|
| assessment worker | `atlas-assessment-worker.service` (prepared, not yet installed) | `journalctl --user -u atlas-assessment-worker` |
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
