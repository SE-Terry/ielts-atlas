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
| A | Baseline; 16k llama-swap profile | entry added to the config (backup taken, YAML valid, verified identical to the 64k entry except alias/context/expert layers); **restart needs the owner's sudo** |
| B | Structured-output reliability, repair classification, output budgets | in progress |
| C | Speaking integration (consent, concurrent transcription, evidence policy, real test) | code done; real test pending |
| D | Speaking frontend (consent, stages, transcript/timestamps, report) | code done; rendered audit pending |
| E | Controlled Speaking activation | pending |
| F | Network client investigation | evidence gathered; report pending |
| G | Hardening (cancellation, recovery, backups, Frigate, regressions) | pending |
| H | Reports, commits | pending |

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

## Resume

1. `git log --oneline`, `git status` (other sessions may have unrelated edits: Task 1 practice files, `config/sources.yaml`, `catalog.py` — not part of this phase).
2. `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm test:e2e`.
3. Continue with the first milestone not done.

## Log

- 2026-12-19 22:00 UTC+7: audit of the existing Speaking implementation (reports/phase5.2-speaking-activation.md). Gaps: consent scope, sequential transcription inside the local run, no single-provider pronunciation label, no timestamps in the report, rubric version recorded as a constant.
- Implemented P1–P7, migration 009, tests (speaking 15, queue +2, API +1). Unit/API 105 pass; typecheck, lint pass.
- llama-swap 16k entry written to `/mnt/data/llama-swap/config.yaml` (backup `config.yaml.bak-phase52-20261219-221157`). Not active until `sudo systemctl restart llama-swap`.
- Network: 192.168.27.81 (allowed in the 5.1 proposal as the Blackbox exporter) also sends chat completions: 101 in 7 days (python-httpx), which the 5.1 proposal did not account for; tailnet 100.103.215.11 (a MacBook Air) was also missing. .94 is a Proxmox VM (5 requests, Dec 17); 172.22.0.3 was a since-removed Docker bridge (Dec 5–17).
