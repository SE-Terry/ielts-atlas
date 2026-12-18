# AI activation, beta access and emergency procedures (production)

Phase 5.1 activates AI as a **controlled beta**: each feature has its own switch, and only
accounts on an allowlist can use any of them. Everything is enforced by the API; the web app
only hides entry points.

## Switches (`.env.ai`, read by the API and the worker at start)

| Variable | Effect when `false` / empty |
|---|---|
| `AI_ENABLED` | **Kill switch.** No new assessment, recording, tutor message or enrichment for anyone (503). Results, conversations and submissions stay readable. The worker loads no providers, so queued jobs wait. |
| `AI_WRITING_ENABLED` | No new Writing assessments (503). |
| `AI_SPEAKING_ENABLED` (and `SPEAKING_AUDIO_ENABLED`) | No recording uploads or Speaking assessments (503). |
| `AI_TUTOR_ENABLED` | No new tutor messages (503); the Tutor link is hidden. |
| `AI_VOCABULARY_ENRICHMENT_ENABLED` | AI study notes hidden; `scripts/ai-enrich-vocabulary.ts` refuses to run. |
| `AI_DUAL_REVIEW_ENABLED` | New assessments use one reviewer (local when available) instead of two. |
| `AI_BETA_USERS` | Comma-separated user ids allowed to use AI; `*` = everyone; empty = nobody. Others get 403 and see the app exactly as before (Phase 4). |
| `GEMINI_ENABLED` | No cloud processing: new jobs get the local reviewer only. Gemini runs queued before the change wait until Gemini is back (or cancel those jobs). |
| `LOCAL_AI_ENABLED` | No local model: Gemini only (for learners with consent). |
| `LOCAL_AI_MODEL`, `LOCAL_AI_CONTEXT_TOKENS` | Which llama-swap model the worker uses and its context window (see `reports/phase5.1-context-optimization.md`). |
| `LOCAL_AI_OUTPUT_STYLE` | `standard` or `concise` local Writing review format. |

Changing `.env.ai` takes effect after `systemctl --user restart atlas-api atlas-assessment-worker`
(seconds; the worker hands running jobs back to the queue on SIGTERM and they resume).

Find a learner's id without printing personal data:
`docker exec ielts-atlas-postgres-1 psql -U atlas -d atlas -Atc "select id from \"user\" where email = '<email>'"`.

## Queue controls (no restart): `scripts/ai-control.ts`

Run as `node --env-file=.env --env-file-if-exists=.env.ai --import tsx scripts/ai-control.ts <cmd>`:

- `status` — job and run counts by state, pause state, switches (no learner content).
- `pause` — the worker stops claiming new provider runs within ~2 s; runs in progress finish.
- `resume` — claim again; paused jobs continue where they stopped.
- `cancel-open --yes` — cancel every unfinished job. Finished provider reviews and all
  submissions stay in the database; learners see "cancelled" and can request again later.

## Emergency and recovery procedures

| Situation | Do this | What is kept |
|---|---|---|
| Disable Writing AI | `AI_WRITING_ENABLED=false`, restart API | everything; queued Writing jobs still finish (pause the worker to hold them) |
| Disable Speaking AI | `AI_SPEAKING_ENABLED=false`, restart API | recordings and results stay private and playable by their owner |
| Disable Tutor | `AI_TUTOR_ENABLED=false`, restart API | conversations stay readable |
| Disable cloud processing | `GEMINI_ENABLED=false`, restart API and worker | local reviews continue; reports say "one reviewer" |
| Disable all AI immediately | `AI_ENABLED=false`, restart API and worker | all data; non-AI study unaffected |
| Pause the worker | `ai-control.ts pause` | jobs wait in the queue |
| Drain the queue | `AI_ENABLED=false` on the **API only** (no new jobs), leave the worker running until `status` shows no open jobs | all finished results |
| Resume | `ai-control.ts resume` (and/or switch back on, restart) | — |
| Interrupted jobs (crash, restart, power) | nothing: leases expire after `AI_JOB_LEASE_SECONDS` and runs return to the queue, up to `AI_JOB_MAX_ATTEMPTS` | finished runs are never redone |
| Provider failure (Gemini error, quota, outage) | nothing: bounded retries, then the run is "unavailable" and the job finishes as partial with the other review | the other provider's review |
| Local model out of GPU memory / llama-swap down | `ai-control.ts pause`; check `nvidia-smi`, `journalctl -u llama-swap`; Frigate keeps its memory (it was loaded first). If it repeats, set `GEMINI_ENABLED`-only mode (`LOCAL_AI_ENABLED=false`) | queued jobs; Gemini reviews already done |
| Bad web/API release | `git checkout <previous revision>`, `pnpm build`, restart atlas-api, atlas-web, worker (the schema only adds tables, so the Phase 4 build runs on it) | database untouched |
| Incompatible versions (API newer than schema) | run `pnpm db:migrate` (forward only; never downgrade the schema); the AI routes fail until the tables exist | — |
| Migration failure | migrations run in one transaction: a failure changes nothing. Keep the error output, do not retry blindly, fix forward on an isolated restore first | database as before |
| Restore from backup | **only** if data is corrupted: stop API/worker, `pg_restore --clean` the newest dump, restart. Restoring after learners have written new data loses that data | — |

## Production activation record

The procedure actually followed, with measured results, is in
`reports/phase5.1-activation-report.md` (machine-specific, not in Git). Summary of the order:
backup and verified restore → migrations 003–008 → rubric import → build → service units
(worker installed) → restart API/web → non-AI checks → llama-swap profile → Writing beta for
the allowlist → production smoke test → monitoring.
