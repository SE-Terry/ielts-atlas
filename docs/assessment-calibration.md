# Assessment calibration (summary of reports/phase5-writing-calibration.md, 2026-12-18)

Date: 2026-12-18. Data: `reports/phase5-model-evaluation.json` (no licensed text in it); runs:
`/mnt/data/ielts-atlas/calibration/` (not in Git).

## Set

- **16 held-out official examiner-marked scripts** (published bands 4–8.5; Academic and General
  Training, Task 1 and Task 2). No prompt or setting was changed in response to these results.
- Answers: 13 handwritten scripts transcribed by two Gemini models and used only where the two
  transcripts agreed ≥ 97% word for word; 3 machine-readable. Excluded: 8 transcripts below the
  agreement threshold, 2 scans Google refused as "recitation", 4 scripts whose official question
  is not in the catalogue (no question was invented). The local vision model (gemma4-12b) was
  tried for transcription but crashed on some scans and looped on others.
- Leakage guard: each job excluded every examiner-marked record for the same question and every
  copy of the answer from retrieval, so no published score or examiner comment for it reached a
  prompt.
- Each script ran as a real dual assessment through the worker (rubric registry, prompt
  `writing-review-4`, Gemini `gemini-4-hydrogen`, local `qwen4-35b-a3b` thinking off, 64k).

## Results (task band vs published band)

| | n | MAE | Signed bias | Exact | ≤ 0.5 | ≤ 1.0 |
|---|---|---|---|---|---|---|
| Gemini | 16 | 0.94 | −0.87 | 19% | 56% | 69% |
| Local | 15 | 0.73 | −0.67 | 27% | 60% | 80% |
| Consolidated | 16 | 0.94 | −0.87 | 19% | 56% | 69% |

| Published band | Gemini bias | Local bias |
|---|---|---|
| ≤ 5.5 (n = 7) | −0.14 | −0.07 |
| 6–7 (n = 5) | −0.90 | −0.80 |
| ≥ 8 (n = 4 / 3) | **−2.12** | **−1.83** |

Also: Task 2 bias larger than Task 1 (Gemini −1.21 vs −0.61); transcribed scripts −0.96 vs
original text −0.50 (Gemini) — but the transcribed set holds all the high bands, so this does
not separate transcription from band level.

## Findings

1. **Accurate at lower bands, strongly conservative at high bands.** Scripts at 8–8.5 were
   estimated at 6–7. Both providers do this; their agreement with each other is high, so
   agreement between models is not evidence of accuracy.
2. Consolidation followed Gemini closely (same metrics); it never left the reviewers' range.
3. Evidence: 2 invalid quotes from Gemini and 18 from the local model across all reviews, all
   removed by validation before reaching the report.
4. Reliability: Gemini 16/16 valid; local 15/16 (one review failed twice on an over-long quote;
   that job correctly finished `partially_completed`).
5. Time: median 561 s per script; 2 of 16 over 15 min (996 s and 1,171 s, both with
   cross-review); the first included a cold model load.
6. Cost: **$1.35** for 16 scripts (~$0.085 each incl. cross-review and consolidation). This
   **exceeded the pre-run upper estimate of $1.28**; the $2/day cap held.

## What this does and does not show

16 scripts cannot support a statistical calibration or a correction offset; applying one would
also be tuning on the evaluation set. Possible causes of the high-band gap (not separated here):
the "must fully fit" rule applied strictly; transcription smoothing; prompt v4's word-count line;
the model tier. The rubric text itself is verified.

## Decisions and recommendations

- **Learner messaging:** results already say "estimate, not an official score"; add that
  estimates above about band 6.5 have tended to be lower than examiner bands in testing.
- **Next calibration step** (needs owner approval for spend): a separate development set
  (e.g. other examiner-marked samples) to test prompt changes, then re-evaluate on this held-out
  set; compare v3 vs v4 prompts; test `qwen4-ielts-64k` (official weights).
- Keep both providers: the local model was at least as close to examiners as Gemini here.
