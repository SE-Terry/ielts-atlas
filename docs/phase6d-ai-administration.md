# Phase 6D: AI administration

The AI screen shows operations and spending. It never shows learner essays, transcripts or recordings, and it never calls a model.

| Area | Source | Notes |
|---|---|---|
| Jobs | `assessment_jobs`, `assessment_runs`, `assessment_events` | Metadata only: skill, mode, status, learner name, wait time and duration, retries, and each review's provider, status and error category. Error text passes through `redact()`, which removes API keys, URLs and IP addresses. |
| Job detail | plus `ai_usage` | Reviews with tokens and timing, paid calls with cost and latency, and the event timeline. |
| Retry | `retryUnfinished()` in `packages/ai/queue.ts` (shared with the learner retry) | Allowed only for `failed` or `partially_completed` jobs. Only failed or skipped reviews restart; completed (paid) reviews are kept, so nothing is paid twice. The consolidation is rebuilt. |
| Cancel | `cancelJob()` | Only for unfinished jobs. Asks for confirmation. |
| Budget | `spending()` and `aiConfig()` | Today and this month against `AI_DAILY_BUDGET_USD` and `AI_MONTHLY_BUDGET_USD`. **Read-only** (`editable: false`): budgets stay in `.env.ai`, as they are now. |
| Usage | `ai_usage` (30 days) | Calls, failures, tokens and provider timing (average and 90th percentile). |
| Services | server-side probes, 1.5 s timeout | Gemini (configured or not; the key is never returned), the local model server through llama-swap `/running` (reports loaded models without loading one), Whisper and embeddings `/health`. |
| Worker | `AI_STORAGE_PATH/control/worker-paused` | Pause and resume, the same flag file as `scripts/ai-control.ts`. Running work finishes. |

## Development

The admin environments set `AI_ENABLED=false`. Tests use synthetic jobs created by the seed or inside the test. No Gemini budget is used and Qwen is never loaded.
