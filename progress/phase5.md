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
| 5A AI foundation | infrastructure verification, local model benchmark, provider abstraction (`packages/ai`), local OpenAI-compatible provider, Gemini provider, mock provider, secure config, usage and budget ledger | in progress |
| 5B Retrieval and jobs | knowledge chunks with source eligibility, hybrid retrieval (full-text first; vectors if available), PostgreSQL job queue with leases, `apps/worker` service, progress events, recovery tests | not started |
| 5C Writing intelligence | rubric-aware Writing assessment, evidence/offset validation, parallel dual review, cross-review, consolidation, calibration against examiner-marked scripts, result UI, notifications | not started |
| 5D Speaking intelligence | browser recording, private upload, local transcription, acoustic measurements, dual Speaking assessment, result UI | not started |
| 5E Learning intelligence | vocabulary enrichment layer, knowledge-grounded tutor, study recommendations, learner AI preferences and consent | not started |
| 5F Production readiness | security, cost, accessibility, performance, backups, deployment, docs, reports, local commit | not started |

## Architecture decisions

| # | Decision | Why |
|---|---|---|
| D1 | One new shared package `packages/ai` (providers, schemas, prompts, assessment orchestration, retrieval) and one new app `apps/worker` (systemd `atlas-assessment-worker`). No separate packages per concern. | Brief allows adapting the layout; avoids empty package scaffolding. |
| D2 | PostgreSQL is the queue (`FOR UPDATE SKIP LOCKED`, leases, heartbeats). No broker. | Brief; one learner-scale workload. |
| D3 | Provider secrets in a git-ignored, mode-600 `.env.ai` read by the API and worker only; never by the web server or the front door. | Keeps the key off the internet-facing process and out of Git. |
| D4 | Polling (not SSE) for assessment progress. | Works unchanged through Vercel → Funnel → Next.js; events are persisted either way. |

## Resume instructions

1. Read this file, then `reports/phase5-*.md` for machine facts.
2. `git log --oneline` for the last checkpoint; run `pnpm test`, `pnpm typecheck`, `pnpm lint`.
3. Continue with the first milestone whose status is not "done".

## Log

- 2026-12-17: Plan created. Infrastructure re-verified read-only (see reports/phase5-infrastructure-report.md).
