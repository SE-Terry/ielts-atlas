# Phase 5 progress: dual-provider AI learning, assessment and intelligence

Living document. Update after every milestone. Another coding agent should be able to resume from here.
Machine-specific facts (paths, model files, hostnames, measurements) live in the git-ignored `reports/phase5-*.md`; this file stays safe for the public repository.

## Ground rules (from the Phase 5 brief)

- Preserve Phases 1–4.1: data, learner accounts, design, deployment (Vercel front door → Funnel :8443, loopback services). Never reset production; back up before migrations; validate migrations on an isolated database first.
- Two providers review every Writing/Speaking assessment **independently and in parallel**: Google Gemini (AI Studio, paid Tier 1) and the local Qwen 4 35B-A3B via llama-swap. Neither sees the other's first review. No blind averaging; uncertainty stays visible.
- Assessment is asynchronous (PostgreSQL queue + separate worker service). Learner sees "5–15 minutes" expectation and real stages, never fake progress.
- Gemini only receives cloud-eligible content; private/restricted sources (Legacy MsG, restricted assets) never leave the machine.
- No secrets in Git, logs or reports. No paid calls in the regular test suite. Application-side budget caps.
- Local inference concurrency 1; do not disrupt Frigate or other users of llama-swap; no model downloads without approval; nothing large on the root disk.
- Do not push to GitHub without authorization. Do not update Impeccable or UI UX Pro Max.

## Plan

| Milestone | Scope | Status |
|---|---|---|
| 5A AI foundation | infrastructure verification, local model benchmark, provider abstraction (`packages/ai`), local OpenAI-compatible provider, Gemini provider, mock provider, secure config, usage and budget ledger | done in code (871d057); real Gemini call waits for the owner's key; local model chosen: qwen4-35b-a3b with schema output |
| 5B Retrieval and jobs | knowledge chunks with source eligibility, hybrid retrieval (full-text first; vectors if available), PostgreSQL job queue with leases, `apps/worker` service, progress events, recovery tests | done (871d057); retrieval report and production migration pending |
| 5C Writing intelligence | rubric-aware Writing assessment, evidence/offset validation, parallel dual review, cross-review, consolidation, calibration against examiner-marked scripts, result UI, notifications | done with scripted providers (871d057); real-model run and calibration pending |
| 5D Speaking intelligence | browser recording, private upload, local transcription, acoustic measurements, dual Speaking assessment, result UI | done (0cfa6a3) behind SPEAKING_AUDIO_ENABLED; transcription waits for the owner's STT choice |
| 5E Learning intelligence | vocabulary enrichment layer, knowledge-grounded tutor, study recommendations, learner AI preferences and consent | not started |
| 5F Production readiness | security, cost, accessibility, performance, backups, deployment, docs, reports, local commit | not started |

## Architecture decisions

| # | Decision | Why |
|---|---|---|
| D1 | One new shared package `packages/ai` (providers, schemas, prompts, assessment orchestration, retrieval) and one new app `apps/worker` (systemd `atlas-assessment-worker`). No separate packages per concern. | Brief allows adapting the layout; avoids empty package scaffolding. |
| D2 | PostgreSQL is the queue (`FOR UPDATE SKIP LOCKED`, leases, heartbeats). No broker. | Brief; one learner-scale workload. |
| D3 | Provider secrets in a git-ignored, mode-600 `.env.ai` read by the API and worker only; never by the web server or the front door. | Keeps the key off the internet-facing process and out of Git. |
| D5 | Speaking consolidation is deterministic code, not a third model call: the reviewer that heard the audio is preferred for Pronunciation and Fluency; otherwise the lower band is shown with both values; no band unless all four criteria were assessed. | No averaging; honest about what each reviewer could perceive; no extra cost. |
| D6 | Local model: qwen4-35b-a3b with JSON-schema output (3/3 valid, 8-14 min). qwen4-ielts-64k ran out of tokens while reasoning on 3 of 4 runs. | Benchmark, 2026-12-17. |
| D4 | Polling (not SSE) for assessment progress. | Works unchanged through Vercel → Funnel → Next.js; events are persisted either way. |

## Resume instructions

1. Read this file, then `reports/phase5-*.md` for machine facts.
2. `git log --oneline` for the last checkpoint; run `pnpm test`, `pnpm typecheck`, `pnpm lint`.
3. Continue with the first milestone whose status is not "done".

## Log

- 2026-12-17: Plan created. Infrastructure re-verified read-only (see reports/phase5-infrastructure-report.md).

### 2026-12-17 (evening)
- Model benchmark finished: qwen4-35b-a3b schema runs all valid (cold 869 s, warm 593 s / 482 s); free-form output invalid for both models; qwen4-ielts-64k valid on 1 of 4.
- 5D: recordings API, recorder UI, speech measurements, Speaking review and report, migration 005 (validated on atlas_migcheck). Permissions-Policy now allows the microphone for this site only.
- Checks: unit 56 + web 12 pass; typecheck, lint, build pass; e2e 56 pass (including Speaking with a fake microphone and scripted providers).
- Running: pipeline benchmark of the real Writing review with thinking on vs off.
- Waiting on the owner: Gemini key in .env.ai; STT option; embedding option.
- Real Gemini request succeeded (2026-12-17): gemini-3.5-flash-lite through the Interactions API, structured JSON output valid, 23 in / 43 out tokens, $0.000114, 1.3 s. First attempts returned 402 payment_required (no prepaid credit) and were classified as `payment` (not retried), as designed.
- Real Gemini Writing review (gemini-4-hydrogen, sample essay): valid on first try, 17.8 s, 8,807 in / 1,667 out / 2,286 thinking tokens, $0.043; caught both planted errors and the under-length essay; 5/5 quotes verified.
- Owner chose whisper.cpp small.en (STT) and local bge-small (embeddings). Both installed as CPU-only loopback user services (atlas-stt :11437, atlas-embeddings :11436); 22,446 chunks embedded in 7 min. STT: 30 s clip in 25 s, 120 s in 67 s.
- Retrieval eval: hybrid hit@5 0.83 vs keyword 0.78; precision@5 0.52 vs 0.60 (reports/phase5-retrieval-evaluation.md).
- Bugs found by the real local runs and fixed: fetch's 300 s header timeout (now node:http streaming); prompts over the 8k context (now fitted, clear error).
- BLOCKER for the real local reviewer: official band descriptors are a garbled, column-interleaved PDF extraction (~16k chars for Task 2) — too big for 8k context and poor input for both models. Next: re-extract them faithfully as per-band, per-criterion text.

### 2026-12-18 (continuation brief)
- A: rubric registry (layout-aware extraction, 26/26 checks, migration 006).
- B: llama-swap qwen4-35b-a3b 8k -> 65,536 (owner), n-cpu-moe 20; exact token counting, 40k budget, stream deadlines; thinking off.
- C: first real dual Writing job via the worker: 275 s, band 7, $0.065; graded disagreement policy.
- D: calibration on 16 held-out scripts: MAE 0.94 (Gemini) / 0.73 (local); about -2 bands at published 8-8.5; notice added.
- E: Speaking real smoke test: 445 s, pronunciation only from audio.
- F: tutor (async), vocabulary enrichment (3/3 trial; schema bug fixed).
- G: Impeccable audit 15/20, fixes; UI UX Pro Max live-region fixes.
- H: backups extended and restore verified; migration rehearsal on today's dump; activation procedure; reports.
- Waiting on the owner: production activation, DESIGN.md band-estimate rule, context/speed trade-off, llama-swap binding.

### 2026-12-18/19 (Phase 5.1 brief: optimisation, activation, controlled beta)
- Baseline re-verified; rubric accounting reconciled (120 descriptors = 108 exact cells x1 + 3 merged band-0 cells x4; 117 exact, 3 reviewed clipping) → reports/phase5.1-rubric-accounting.json.
- Per-feature switches (AI_WRITING/SPEAKING/TUTOR/VOCABULARY_ENRICHMENT/DUAL_REVIEW_ENABLED) and an allowlist (AI_BETA_USERS), all checked by the API (403 = not in the beta, 503 = switched off); worker pause file; `scripts/ai-control.ts`; atomic tutor quota; budget caps under concurrency tested.
- Disclosures: the exact estimate sentence and the calibration notice on every report (no ≥6.5 condition), methodology page with bias by band and by task, provider bands labelled. DESIGN.md/PRODUCT.md amended (labelled AI band estimates).
- Routine/long-context model fallback (LOCAL_AI_LONG_CONTEXT_MODEL), concise output style and grammar switch for the local reviewer.
- Production: backup 2026-12-19_0024 restored into a scratch DB with identical counts; migrations 003–008 applied (existing counts unchanged; rubric 120 descriptors seeded).
- Network inventory written; firewall proposal NOT applied (awaits owner) → reports/phase5.1-network-security.md.
- Context sweep: 16k raw+full done 2026-12-18; the session ended mid-sweep; resumed 2026-12-19 08:12 UTC; owner cut 8k/12k/24k at 08:25 (64k raw, 64k full, grammar cost, 16k with 18 expert layers, concise output).
- Context sweep result: routine 16k / 18 expert layers recommended (≥ 1.9 GB GPU free, 10–15% faster), 64k kept as the long-context fallback; Speaking local output cap 2,500 → 4,000; standard output and grammar kept. The 16k entry awaits the owner's `sudo` restart → reports/phase5.1-context-optimization.md.
- Rendered-page audit (Impeccable + UI UX Pro Max, 55 screenshots, 4 sizes, dark, 200% text, reduced motion): clipped mobile criterion and bias tables, contradictory failed-state card and copy, "0 words" on Speaking, recorder interruption → fixed → reports/phase5.1-design-audit.md.
- 2026-12-19 10:09 UTC, deployed and activated: `.env.ai` Writing + dual review for the allowlist (owner + synthetic smoke account); worker service enabled; Speaking, audio, tutor and enrichment off; $2/day, $20/month. Smoke tests through the Vercel URL passed (403/503 gates, report privacy, waiting estimate).
- First production assessment (synthetic): the local review failed validation, so the job was `partially_completed` (Gemini only). Cause: schema length limits never shown to the model; 8 of 15 benchmark reviews had needed repairs. Fixed (limits in field descriptions; 3 re-runs with 0 repairs, same bands) and deployed; the retry re-ran only the unfinished stages, giving `completed_with_uncertainty` in 11.5 min; `ai-repair` reasons now logged. Total spend $0.108; Frigate 0 skipped frames; GPU ≥ 1.3 GB free.
- Full e2e 59 passed (3 visual-audit tests skipped, run separately 4/4). Post-activation backup 2026-12-19_1933.
- Waiting on the owner: 16k llama-swap entry, firewall proposal, budget confirmation, iPhone Speaking test, real beta learners.
