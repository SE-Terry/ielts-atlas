# Phase 9.10 enrichment handoff

Phase 9.10 was started by another agent and finished here. It is part of the
[unified release](phase8-phase9-unified-release-plan.md). Nothing in it is in production.

## What it adds

| Area | Result |
|---|---|
| Task 1 maps | 9 original maps: 20 → 29 |
| Task 1 processes | 13 original processes: 22 → 35 |
| Cambridge 19 Listening | Tests 1–4 are complete papers for practice; not proposed for strict exams |
| Textbook recordings | 277 of 402 linked to a unit and page. Every script shown was matched to its audio by speech recognition |
| Textbook exercises | 72 (65 scored, 7 guided) |
| AI tutor | 16 original language notes, used only when the tutor runs on the local model. The Writing and Speaking reviewers do not use them |
| Calibration | 20 marked Writing samples, all held out of runtime use |

The target of 50 maps and 50 processes is **not** met. The first agent's set had 58 visuals; 36 were
removed because they followed published tasks closely, reused one drawing with new labels, hid labels
or showed a wrong process.

## Decisions

* **A script is shown only if the recording says it.** `scripts/textbook_intelligence/speech_check.py`
  compares the first words heard with every script of the book. Speech recognition only chooses between
  publisher texts. Its own words are never shown.
* **Book text and keys are private data.** Exercises are read from `curated/textbook-exercises.json`
  under `TEXTBOOK_INTEL_ROOT`. No exercise text or key is in Git.
* **Language notes are code** (`packages/ai/academic-language.ts`). The worker rebuilds its index from
  the catalogue and removes everything else, so notes added directly to the database would disappear.
* **`listeningAssemblyCandidates`** in the version manifest is information only. Randomized Listening
  needs owner approval of parts in `exam_certifications`; `verifiedPapers.assembly` stays empty.

## Private inputs

To publish, `TEXTBOOK_INTEL_ROOT` needs `structure/volumes.json`, `audio/alignments.json` and
`extracted/verified_exercises.json`. The import has no default folder and stops on anything unknown.

To rebuild those files it also needs `curated/textbook-exercises.json`, `curated/recording-openings.json`,
`curated/recordings-compared-by-reading.json` and the reviewed OCR files in `extracted/`.

## Publishing

```bash
python scripts/knowledge/publish_academic.py --env-file <env> --knowledge-root <root> \
  --extra-manifest <cam19-listening-t2-t4.json> --assembly-manifest <listening-parts.json>   # then --apply
node --import tsx scripts/textbook-intelligence-import.ts --dry-run                          # then without it
```

Running each step twice changes nothing. The dataset version is the same from any starting version.
There is no new migration. `--no-phase910-visuals` leaves the new visuals out; the version then differs.

## Known gaps

* 14 of 16 Cambridge 19 Listening recordings stop before the checking time they announce, or lack the
  closing announcement. A timed pause in the player would solve this without changing audio.
* 125 recordings have no link, mostly the Skills supplement tracks, which name no unit.
* Labels in the visuals are small on a phone until the learner zooms in.
