# Resource contract between Phase 9 and the exam engine

Phase 9 owns acquisition, checking and publication. Phase 8 reads the published catalogue and adds one
thing: a decision that an exact revision may be used under test conditions.

## What each side provides

| Phase 9 | Phase 8 |
|---|---|
| Tables `sections`, `blocks`, `items`, `prompts`, `papers`, `assets` for a published version | `loadPool(v)`: structure checks and SHA-256 digests over text, keys, pages and recordings |
| `academicReadiness(v)` and its verification reports | `exam_certifications`: kind, entity, digest, checks confirmed, reviewer |
| Corrections as a new version | An approval stops counting as soon as the digest changes |

`academicReadiness(v).certified` is evidence for a reviewer. It is **not** an approval by itself.
`exam_certifications` is the only gate, and only an owner can write to it, in the private portal.
Rows with basis `synthetic` count only in a test database with `EXAM_SYNTHETIC=true`.

## Requirements for a component

* **Reading paper:** three sections of one `test_id`, questions 1–40 once each, passage, key and learner-visible pages.
* **Listening test:** 40 questions, a recording of at least 20 minutes, transcript, key. One section, or four of one test.
* **Listening part:** ten questions starting at 1, 11, 21 or 31, and start and end times inside its recording.
* **Writing task:** Academic, ready, with text. Task 1 also needs its image.
* **Speaking scenario:** one Part 1, Part 2 and Part 3 prompt, in that order, with a shared topic.
* The source records a permission, and nothing in the component is withdrawn.

## Readiness on 22 December 2026

`scripts/exam-readiness.ts` prints this for any catalogue. "Complete" is the automatic structure check.

| Material | Production `56a9aa10` | Phase 9 development `5c5af0ef` | Approved |
|---|---:|---:|---:|
| Academic Reading papers | 2 | 14 | 0 |
| Complete Listening tests | 0 | 4 | 0 |
| Listening parts | 8 practice units | 16 of 17 | 0 |
| Writing Task 1 / Task 2 | 1,032 / 908 | 1,053 / 908 | 0 |
| Speaking Parts 1 / 2 / 3 | 168 / 227 / 216 | 167 / 226 / 215 | 0 scenarios |

| Mode | Test conditions | Practice, production catalogue | Practice, Phase 9 catalogue |
|---|---|---|---|
| Full mock | Needs one approval of each kind | No: no complete Listening test | Yes |
| Reading | Needs an approved paper | Yes | Yes |
| Listening | Needs an approved test | Parts only | Yes, complete tests |
| Writing | Needs approved Task 1 and Task 2 | Yes | Yes |
| Speaking | Needs an approved scenario | Yes | Yes |
| Combination | Needs each chosen skill | Yes | Yes |
| One question type, chosen from results | Practice only by design | Yes | Yes |

The smallest set for a first full mock under test conditions is 1 Reading paper, 1 Listening test,
1 Task 1, 1 Task 2 and 1 Speaking scenario. Two of each allow a second mock without repeats.
