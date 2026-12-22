# Phase 5.2 progress: stabilization, 16k local inference, Speaking beta

Living document; update after every milestone. Machine-specific facts live in the git-ignored
`reports/phase5.2-*.md`. Read `progress/phase5.md` first for Phases 5 and 5.1.

## Ground rules (owner, Phase 5.2 brief)

- Writing AI stays on for the beta allowlist; Speaking AI is activated for the same allowlist after
  real-provider, privacy, security and cost checks. Tutor, bulk enrichment, registration stay off.
- Gemini (AI Studio Tier 1) and local Qwen 4 35B-A3B review independently; no averaging.
- $2/day, $20/month shared by Writing and Speaking. One local inference at a time. Frigate first.
- 16k llama-swap profile approved; 64k kept as the long-context fallback. Thinking off.
- No firewall changes, no Tailscale changes, no host reboot, no large downloads, no GitHub push.

## Milestones

| | Scope | Status |
|---|---|---|
| A | Baseline; 16k llama-swap profile | **done**: active since 23:56 after the owner-approved restart |
| B | Structured-output reliability, repair classification, output budgets | **done**: per-attempt records + categories + `reliability` report; local Speaking cap 4,000 kept (max use 66 %) |
| C | Speaking integration (consent, concurrent transcription, evidence policy, real test) | **done**: real Part 1 + Part 2 dual runs pass after 3 fixes (cold-load token count, quote matching, length limits) |
| D | Speaking frontend (consent, stages, transcript/timestamps, report) | **done**: Impeccable + UI UX Pro Max rendered audit, 7 findings fixed or justified |
| E | Controlled Speaking activation | **done 2026-12-19 ~23:00** for the allowlist; production run via Vercel 5.2 min, dual |
| F | Network client investigation | **done** (reports; nothing applied) |
| G | Hardening (cancellation, recovery, backups, Frigate, regressions) | **done**: Speaking cancel/failed-STT tests; no Frigate degradation; WebM duration fix; test-isolation leak fixed |
| H | Reports, commits | **done**; outstanding: owner sudo restart (16k), physical iPhone, network policy decision |

## Decisions

| # | Decision | Why |
|---|---|---|
| P1 | Recording-specific consent (`audio-2026-12-19`, migration 009 columns) separate from the Writing consent; Speaking jobs record it and the worker re-checks it before Gemini. Writing consent never implies it. | Brief §26: voice is personal data; the existing consent said "Writing answers". |
| P2 | Transcription is its own run (`transcribe:stt`, provider `stt`, concurrency 1). The Gemini audio review starts at once; the local review is claimable only after transcription ends (claim-time dependency). | Brief §12: no avoidable sequential steps; the local GPU slot is no longer held during CPU transcription. |
| P3 | Gemini hears the audio and does not wait for the Whisper transcript. | Keeps it concurrent and independent of recognition errors. |
| P4 | Pronunciation: only from audio. Local reviewer's pronunciation band *and* observations are removed; one audio-aware reviewer is labelled "no independent confirmation"; none → not assessed, no overall band. | Brief §22. |
| P5 | Local-only Speaking by choice finishes `completed` (labelled single reviewer, not consensus); a dual job missing one review stays `partially_completed`. | Distinguish choice from failure. |
| P6 | New switches `GEMINI_AUDIO_ENABLED` (default off) and `AI_SPEAKING_LOCAL_ENABLED` (default on); Speaking wait estimate `AI_SPEAKING_EXPECTED_MINUTES_MIN/MAX`. | Brief §41: independent control. |
| P7 | Queue stays FIFO by job creation per provider; tested that a running Speaking review never lets later work jump ahead or block forever. | Brief §33 fairness without a new broker. |
| P8 | Transcript evidence: quoted spans must match the transcript ignoring case, punctuation and shown times; unquoted measured observations are kept; prompt `speaking-review-2` states quoting and length limits. | Real run: 9/9 valid quotes were discarded by the verbatim matcher. |
| P9 | Browser WebM uploads are remuxed on the server (`ffmpeg -c copy`); the upload hash is kept for deduplication. | Players showed 0:00 and the client-side workaround raced with learner seeks. |
| P10 | Structured-attempt bookkeeping is skipped under Vitest unless the database is `atlas_test_*`. | Provider tests had written mock rows to production. |
| P11 | Consent buttons stay enabled and explain a missing tick beside the box. | UI UX Pro Max: disabled submit hides what is missing. |

## Resume

1. `git log --oneline`, `git status` (other sessions may have unrelated edits: Task 1 practice files, `config/sources.yaml`, `catalog.py` — not part of this phase).
2. `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm test:e2e`.
3. Continue with the first milestone not done.

## Log

- 2026-12-19 22:00 UTC+7: audit of the existing Speaking implementation (reports/phase5.2-speaking-activation.md). Gaps: consent scope, sequential transcription inside the local run, no single-provider pronunciation label, no timestamps in the report, rubric version recorded as a constant.
- Implemented P1–P7, migration 009, tests (speaking 15, queue +2, API +1). Unit/API 105 pass; typecheck, lint pass.
- llama-swap 16k entry written to `/mnt/data/llama-swap/config.yaml` (backup `config.yaml.bak-phase52-20261219-221157`). Not active until `sudo systemctl restart llama-swap`.
- Network: <lan-client> (allowed in the 5.1 proposal as the Blackbox exporter) also sends chat completions: 101 in 7 days (python-httpx), which the 5.1 proposal did not account for; tailnet <tailnet-client> (a MacBook Air) was also missing. .94 is a Proxmox VM (5 requests, Dec 17); 172.22.0.3 was a since-removed Docker bridge (Dec 5–17).
- 22:20–22:41: real Part 1 (isolated DB): Gemini valid 16.5 s; local failed at 302 s ("fetch failed": token count during a cold load) → fixed (node:http), retried only the local run: valid, consensus dual. All 9 local quotes dropped → evidence matching fixed (P8).
- 22:43–22:57: real Part 2 (69.5 s): dual, completed with uncertainty, 14.3 min; one local `field_too_long` repair → length limits in the prompt. Host swapping (6.8 GB) while another checkout's build/tests ran; local 3–5 tok/s.
- 22:58: e2e 59 pass. ~23:00: Speaking activated for the allowlist (`.env.ai` backed up). Production smoke through Vercel with the synthetic beta account: 5.2 min, dual, 19 checks (4 script-timing re-checks).
- Found and cleaned 12 mock attempt rows written to production by provider unit tests (P10). WebM duration fixed server-side (P9). Speaking cancel / failed-transcription queue tests added (16/16).
- Commits: 2e0c87e, 0dc2dd5, 5d5a134, b508266 (local only, not pushed).
- Owner decisions (2026-12-19, late): (1) the physical iPhone test is skipped; phones keep the "experimental recording" notice, since recording there remains unverified. (2) llama-swap access: anyone with the right to use the app may use llama-swap; no host firewall restriction is applied (the Phase 5.2 proposal is withdrawn). (3) Permission granted to restart llama-swap; sudo still needs the owner's password, so the owner runs the restart command.
- 23:56: llama-swap restarted (owner approved; polkit dialog). 16k entry active; `.env.ai` switched (backup env.ai.pre-16k-*); API + worker restarted; worker uses qwen4-35b-a3b-16k. Warm benchmark 16k 9.2 tok/s, first token 1.7 s, 8.2 min vs 64k 7.8 tok/s, 24 s, 12.5 min. Both below Phase 5.1 (15.5 tok/s): VM with 22 GB RAM, swap, expert pages re-read from disk (I/O pressure ~14 %).
