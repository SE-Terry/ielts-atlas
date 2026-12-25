# AI cost management

- Every Gemini call is metered: a reservation (upper-bound estimate) is taken under an advisory
  lock before the call and settled with the real token usage after it; calls that would exceed
  the daily ($2) or monthly ($10) cap are refused. Local inference is recorded at $0.
- Per learner: daily assessment limit, maximum pending assessments, daily tutor messages.
- Bounded: one cross-review round, one repair attempt, retries only for incomplete work.
- Measured costs (2026-12-18): Writing review $0.035–0.040; full dual job incl. consolidation
  $0.065; transcription of a handwritten page $0.001–0.009.
- Paid batches (calibration, transcription) print an estimate first (`--estimate`).
- Tests never call paid models: API and e2e tests use scripted providers.
See `reports/phase5-cost-report.md`.
