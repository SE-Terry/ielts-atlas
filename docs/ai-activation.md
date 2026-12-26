# AI switches and emergency procedures (production)

Since 2026-12-23 every active learner has every switched-on feature: see [AI features](ai-capabilities.md).
Each feature has a switch for the whole server. Everything is enforced by the API; the web app only
hides entry points. The controlled beta of Phase 5.1 is over.

## Switches (`.env.ai`, read by the API and the worker at start)

| Variable | Effect when `false` / empty |
|---|---|
| `AI_ENABLED` | **Kill switch.** No new assessment, recording, tutor message or enrichment for anyone (503). Results, conversations and submissions stay readable. The worker loads no providers, so queued jobs wait. |
| `AI_WRITING_ENABLED` | No new Writing assessments (503). |
| `AI_SPEAKING_ENABLED` | **Speaking kill switch.** No new recordings or Speaking assessments (503). Writing is unaffected; recordings, transcripts and reports stay playable/readable by their owner; text-only Speaking practice keeps working. |
| `SPEAKING_AUDIO_ENABLED` | Recording availability: no uploads (503); recorder hidden. |
| `GEMINI_AUDIO_ENABLED` | No recording is sent to Google: Speaking becomes local-only for everyone (default off). Queued jobs that had consent get the local review only. |
| `AI_SPEAKING_LOCAL_ENABLED` | No local-only Speaking (default on); learners without audio consent cannot request Speaking feedback. |
| `AI_SPEAKING_EXPECTED_MINUTES_MIN/MAX` | Waiting estimate shown for Speaking (default 5–15). |
| `AI_TUTOR_ENABLED` | No new tutor messages (503); the Tutor link is hidden. |
| `AI_VOCABULARY_ENRICHMENT_ENABLED` | AI study notes hidden; `scripts/ai-enrich-vocabulary.ts` refuses to run. |
| `AI_DUAL_REVIEW_ENABLED` | New assessments use one reviewer (local when available) instead of two. |
| `AI_BETA_USERS` | **`*` in production: everyone, later accounts too.** Empty = nobody. Account ids would limit AI to those accounts and leave out every new one. |
| `COMPANION_ENABLED`, `COMPANION_USERS` (`.env`) | Tutor workspace, coaching, examiner and guided Speaking. `true` and `*` in production. |
| `AI_PRACTICE_VISUAL_LOCAL_ENABLED` | The local reviewer no longer gets Task 1 pictures (except the six official samples) or descriptions of Atlas maps and processes. |
| `AI_ATLAS_VISUAL_CLOUD_ENABLED` | Pictures Atlas drew no longer go to Google; the six official samples still do. |
| `LOCAL_AI_IMAGE_MODELS` | Empty: the local model is sent no pictures at all. Do this first if the picture reader of the model server is taken away, or its Task 1 reviews fail. |
| `GEMINI_ENABLED` | No cloud processing: new jobs get the local reviewer only. Gemini runs queued before the change wait until Gemini is back (or cancel those jobs). |
| `LOCAL_AI_ENABLED` | No local model: Gemini only (for learners with consent). |
| `LOCAL_AI_MODEL`, `LOCAL_AI_CONTEXT_TOKENS` | Which llama-swap model the worker uses and its context window (see `reports/phase5.1-context-optimization.md`). |
| `LOCAL_AI_OUTPUT_STYLE` | `standard` or `concise` local Writing review format. |

Changing `.env.ai` takes effect after `systemctl --user restart atlas-api atlas-admin-api atlas-assessment-worker`
(seconds; the worker hands running jobs back to the queue on SIGTERM and they resume).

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

## Speaking (Phase 5.2)

Activate: `AI_SPEAKING_ENABLED=true`, `SPEAKING_AUDIO_ENABLED=true`, `GEMINI_AUDIO_ENABLED=true`
restart `atlas-api atlas-assessment-worker`. Learners still choose,
per account, whether recordings may go to Google (separate consent), and can keep any recording
local. Phones and tablets show an "experimental" notice until a physical iPhone test passes
(`reports/phase5.2-mobile-compatibility.md`).

Disable Speaking only: `AI_SPEAKING_ENABLED=false`, restart `atlas-api` (queued Speaking jobs
still finish unless the worker is paused; nothing is deleted). Stop sending audio to Google but
keep local Speaking: `GEMINI_AUDIO_ENABLED=false`, restart API and worker.

## Local model profiles (Phase 5.2)

`/mnt/data/llama-swap/config.yaml` has `qwen4-35b-a3b-16k` (routine, 16k context, 18 expert
layers on CPU), `qwen4-35b-a3b` (64k, 20 layers, long-context fallback), `qwen4-ielts-64k` and
`gemma4-12b`. llama-swap reads its config only at start, so a new entry needs
`sudo systemctl restart llama-swap` (it unloads any loaded model; Open WebUI reconnects). Then in
`.env.ai`:

```
LOCAL_AI_MODEL=qwen4-35b-a3b-16k
LOCAL_AI_CONTEXT_TOKENS=16384
LOCAL_AI_PROMPT_BUDGET_TOKENS=12000
LOCAL_AI_LONG_CONTEXT_MODEL=qwen4-35b-a3b
LOCAL_AI_LONG_CONTEXT_TOKENS=65536
```

and restart `atlas-api atlas-assessment-worker`. Rollback: restore the previous `.env.ai` values
(`LOCAL_AI_MODEL=qwen4-35b-a3b`, no long-context entries) and restart the same two services; to
remove the entry, copy back `config.yaml.bak-phase52-20261219-221157` and restart llama-swap.
Prompts that cannot fit 16k move to the 64k entry automatically (a model reload, minutes).

## Production activation record

The procedure actually followed, with measured results, is in
`reports/phase5.1-activation-report.md` (machine-specific, not in Git). Summary of the order:
backup and verified restore → migrations 003–008 → rubric import → build → service units
(worker installed) → restart API/web → non-AI checks → llama-swap profile → Writing for chosen
accounts → production smoke test → monitoring. The limit to chosen accounts ended on 2026-12-23.
