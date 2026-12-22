# Phase 9.5–9.6 — Academic Textbook Intelligence and Language Foundations Handoff

This branch is for local review only. No production migration, deployment, push, or merge was performed.

## 1. Isolated Environment & Baseline

| Item | Value |
|---|---|
| Branch | `feat/phase9-textbook-intelligence` |
| Worktree | Isolated checkout alongside main repository |
| Base commit | `b4c2bbe` (`fix/phase7.2-stabilization`, 1 commit ahead of `main` `2fafc99`) |
| Independent PostgreSQL | Dedicated PostgreSQL 17 instance on loopback port `55501` |
| Local preview ports | API `http://127.0.0.1:3704`, Web `http://127.0.0.1:3705` (ports `3700–3702` were occupied; Codex ports `3690`/`3692` untouched) |
| Additive migration | `packages/database/migrations/100_phase9_textbook_intelligence.sql` (within proposed `100–109` range; `001..080` untouched) |
| Private derived storage | Kept strictly outside Git under `TEXTBOOK_INTEL_ROOT` (`chmod 700`) |
| Original commercial files | Strictly read-only; zero files overwritten, relocated, or committed |
| General Training preservation | Existing General Training prompts, papers, and v1 learner records preserved; zero new GT letter-writing courses introduced |

## 2. Structural Intelligence & Complete IELTS 6.5–7.5 OCR Review

All 7 eligible commercial volumes (8 PDFs: 7 Student's Books + Complete IELTS Bands 4–5 Workbook) were processed read-only from the canonical local staging manifest.

- **Approved display pages**: `1,073` commercial pages across 8 PDFs (plus 3 original Atlas Field Guide pages = `1,076` total in `wb_pages`).
- **Complete IELTS Bands 6.5–7.5 extraction review (17 problematic pages `133–149`)**: Bounded single-thread local Tesseract OCR (`OMP_THREAD_LIMIT=1`, max 2 workers) recovered **17 / 17** pages into private derived storage and indexed them in `wb_pages` so text search and "Read as text" work cleanly while keeping normal PDF rendering available. These 17 pages were identified as a full-scale **IELTS Academic Practice Test** (Listening p.133–137, Academic Reading p.138–145, Academic Writing p.146–147, Speaking p.148–149).
- **Verified unit boundaries**: **67 units** across the 8 PDFs (all 60 Student's Book units + 7 verified Complete IELTS 4–5 Workbook units), each tagged with printed-to-PDF page offsets, section boundaries, learning objectives, and Academic educational classification (`academic_specific`, `shared_ielts`, `general_foundation`).

## 3. Commercial Audio Alignment (402 Recordings · 14h 40m 45s)

All **402** commercial recordings (`52,845.0` seconds) were inventoried and aligned using multi-signal publisher evidence (publisher Recording/Listening Scripts in excluded back pages, printed track icons, unit spans, and filename metadata):

| Metric | Historical Baseline | Phase 9.5 Result |
|---|---:|---:|
| Inventoried recordings | 402 | **402** (`14h 40m 45s`) |
| Verified recordings | 7 | **232** |
| Verified page-to-audio relationships | 7 | **303** (43x increase) |
| Publisher-verified transcripts | 0 | **240** (`transcript_provenance = 'publisher_verified'`) |
| Review queue (withheld from contextual page display) | — | **170** (Mindset online `Skills ·` / SCORM tracks, Complete-5 Practice Test tracks awaiting Codex certification, and unconfirmed tracks) |

Key edition finding verified via local OCR of Complete IELTS Bands 4–5 back matter: the 23 recordings (`01 - Track 1.mp3`..`23 - Track 23.mp3`) align to the **Complete IELTS Bands 4–5 Workbook** recording scripts (WB pages 65–73), not the 65-track Student's Book audio set. Contextual links attach only to verified Workbook pages. Complete IELTS Bands 6.5–7.5 duplicate audio remains withheld (`0` recordings).

Recording classifications across all 402 files: `listening_exam_prep` (135), `unclassified` (109, held in review queue), `general_listening` (102), `speaking_example` (48), `classroom_instruction` (4), `pronunciation` (2), `vocabulary` (2).

## 4. Per-Volume Processing Coverage

Resources are strictly distinguished by stage: **Detected / Provisional** (unpublished) vs **Verified / Interactive** (published).

| Volume | Document | Approved Pages | OCR Recovered | Verified Units | Audio Total | Audio Verified | Page-Audio Links | Provisional Candidates (Unpublished) | Verified Interactive (Published) | Objective Scored | Guided Self-Review |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `mindset-foundation` | Student's Book | 114 | 0 | 10 | 19 | 13 | 18 | 54 | 2 | 2 | 0 |
| `mindset-1` | Student's Book | 157 | 0 | 8 | 104 | 53 | 66 | 112 | 3 | 3 | 0 |
| `mindset-2` | Student's Book *(Rep. Unit 1)* | 160 | 0 | 8 | 104 | 64 | 87 | 97 | **10** | 8 | 2 |
| `mindset-3` | Student's Book | 173 | 0 | 8 | 106 | 51 | 57 | 111 | 2 | 2 | 0 |
| `complete-4` | Student's Book | 150 | 0 | 10 | 23* | 11* | 13* | 103 | 1 | 1 | 0 |
| `complete-4` | Workbook | 59 | 0 | 7 | *(above)* | *(above)* | *(above)* | 62 | 1 | 1 | 0 |
| `complete-5` | Student's Book *(Rep. Unit 2)* | 119 | 0 | 8 | 46 | 40 | 62 | 112 | **10** | 8 | 2 |
| `complete-6` | Student's Book | 141 | **17** | 8 | 0 *(withheld)* | 0 | 0 | 93 | 2 | 1 | 1 |
| **Total** | **8 PDFs (7 Volumes)** | **1,073** | **17** | **67** | **402** | **232** | **303** | **744** | **31** | **26** | **5** |

*\*Complete IELTS 4–5's 23 tracks belong to the Workbook audio edition and are aligned to Workbook pages.*

### Phase 9.8 Unified Integration Expansion Update (`integration/phase9-unified-academic`)

After merging with Codex `69264e0` on `integration/phase9-unified-academic` (PostgreSQL `127.0.0.1:55502`, preview ports `3710–3713`):

- **8-page eligibility reconciliation resolved**: Structural intelligence now aligns 100% with live production **`1,081` approved commercial display pages** (`complete-5` +6 `[33,44,52,79,90,93]`, `mindset-1` +1 `[77]`, `mindset-3` +1 `[50]`) without mutating original `staging.json`.
- **Unit & Workbook audio expansion**: Recovered the remaining 3 Complete IELTS 4–5 Workbook units (Units 2, 7, 9 → **`70` total verified units**), raising verified audio alignments from `232 → 241` recordings and verified page-to-audio relationships from `303 → 316` (leaving `161` honestly withheld in review: 101 Mindset online `Skills ·`/SCORM tracks + 60 unconfirmed/Practice Test/intro tracks).
- **Verified interactive exercises expanded (`31 → 52`)**: `45` server-scored objective + `7` guided subjective / pronunciation self-review exercises across all 7 volumes (including 4 exercises on the newly reconciled Phase 6E pages). The heuristic provisional inventory (`749`) remains strictly disjoint and unpublished.
- **Complete IELTS 6.5–7.5 Practice Test page boundary audit**: Corrected Reading range to `p.137–146` and Writing range to `p.147` (Speaking remains `p.148–149`).
- **Curriculum unique-content audit**: All 11 packages in `wb_courses` (`4` v1 + `4` Academic v2 + `3` Academic Grammar/Vocabulary/Pronunciation) total **`84` unique lessons** (`102` occurrences; 18 v1 reused in v2) and **`167` unique activities** (`218` occurrences; 51 v1 reused in v2 + 116 net-new Academic activities).
- **Migration `100` dual-order compatibility**: Rehearsed against Claude's `081_phase8_exams.sql` in both orders (`081→100` and `100→081`) with zero collisions (84 identical tables).

### Representative Complete Pathways Demonstrated End-to-End

1. **Mindset for IELTS Level 2 — Unit 1: The Man-Made Environment** (`mindset-2`, PDF p.9–28, Answer Key p.169–170, Listening Scripts p.183–185): 10 verified interactive exercises spanning Academic Reading (*Antilia* paraphrasing & *Hearst Castle* Exam Skills), Grammar (Present Simple vs Continuous), Academic Writing Task 1 (Trend adjectives/adverbs & UK Housing Bar Chart), Listening (Property enquiry note completion Track 03 & Exam Skills distractors Track 06), Speaking Part 1 extended answers, and Pronunciation (Syllable stress Tracks 09/10).
2. **Complete IELTS Bands 5–6.5 — Unit 1: Starting somewhere new** (`complete-5`, PDF p.9–17, Recording Script p.143–144, Answer Key p.159–160): 10 verified interactive exercises spanning Listening Section 1 (Form completion CD1 Track 1 & Multiple Choice CD1 Track 2), Academic Reading (*Australian culture and culture shock* TFNG Q1–6 & Table Completion Q7–13), Vocabulary (`problem/trouble`, `affect/effect`), Speaking Part 1 candidate matching (CD1 Track 3), Pronunciation (Sentence stress CD1 Track 4), Academic Writing Task 1 (Chart types & Expat Bar Chart), and Key Grammar (Making comparisons).

## 5. Interactive Workbook, Reader Integration & Language Foundations (Phase 9.6)

### Reader & Textbook Exercise Integration

- **API (`apps/api/src/textbook-intelligence.ts`)**:
  - `GET /api/v1/textbooks/:id/intelligence` — verified units, exercises, verified audio alignments with transcript provenance, and learner attempt summaries.
  - `GET /api/v1/textbooks/:id/exercises/:exerciseId` — exercise detail with answer keys stripped before submission and audio transcripts withheld until first attempt.
  - `PUT /api/v1/textbooks/:id/exercises/:exerciseId/draft` — server-side draft persistence.
  - `POST /api/v1/textbooks/:id/exercises/:exerciseId/submit` — server-side objective scoring (preserving accepted alternatives & normalization) or unscored guided self-review, persisted in immutable `wb_exercise_attempts`.
- **UI (`apps/web/components/textbooks.tsx`, `apps/web/components/textbook-exercise.tsx`, `apps/web/app/(learning)/textbooks/[id]/exercises/[exerciseId]/page.tsx`)**:
  - Passport-aligned Unit Map on `/textbooks/[id]` with Academic classification badges, completion progress, and direct reader/exercise entry points.
  - Contextual `Page N exercises` and verified audio/transcript provenance panels in `/textbooks/[id]/reader`, preserving reading positions, bookmarks, notes, and full PDF reading even on pages without extracted exercises.
  - Inline textbook source page plate viewer, verified audio player, vocabulary explorer links (for personal FSRS selection), and "Return to exact textbook source page" deep links.

### Expanded Academic Curriculum (`courses/academic/*.json`)

Original `courses/*.json` (`v1`) remain untouched in Git and in `wb_courses` so historical enrolments stay pinned and legacy v1 tests stay green.

| Course Package | Version | Units | Lessons | Activities | Objective | Self-Review |
|---|---:|---:|---:|---:|---:|---:|
| `foundation` *(Academic v2)* | 2 | 2 | 4 | 11 | 7 | 4 |
| `developing` *(Academic v2)* | 2 | 2 | 4 | 11 | 7 | 4 |
| `intermediate` *(Academic v2)* | 2 | 4 | 10 | 30 | 20 | 10 |
| `advanced` *(Academic v2)* | 2 | 2 | 4 | 11 | 7 | 4 |
| `academic-grammar` *(30 Lessons)* | 1 | 6 | **30** | 60 | 30 | 30 |
| `academic-vocabulary` *(Verified exact-match)* | 1 | 4 | **12** | 24 | 12 | 12 |
| `academic-pronunciation` *(20 Activities)* | 1 | 4 | **20** | **20** | 11 | 9 |
| **Total (latest published)** | — | **24** | **84** | **167** | **94** | **73** |

- **Grammar (30 structured lessons)**: Covers all 18 required Academic IELTS topics (sentence structure, articles, subject-verb agreement, tenses, modals, passives, relative clauses, conditionals, prepositions, comparatives, complex sentences, connectors, cohesion, academic hedging, trend syntax, cause & effect, argument development, common Writing/Speaking errors).
- **Academic Vocabulary (12 lessons)**: Grounded in verified `exact_match` BlackTim/WordNet entries with CEFR metadata (`enable`, `concept`, `ecologically`, `considerably`, `beneficial`, `drastically`, `equivalent`, `efficiently`, `disastrous`, `controversial`, `allocate`, `affordable`, `essentially`). Reuses the existing `/vocabulary` explorer and FSRS deck without auto-creating cards or introducing a competing scheduler.
- **Pronunciation & Fluency (20 activities)**: Covers word stress, sentence stress, intonation, connected speech, listening discrimination, common sound contrasts, listen-and-repeat, guided speaking, local microphone recording/playback (preserving the exact experimental mobile recording notice), and explicit guided self-review (never presenting speech-to-text accuracy as an authoritative pronunciation score).

## 6. Phase 7 Planner Compatibility & Codex Examination Handoff

- **Phase 7 Integration (`GET /api/v1/learning/textbook-catalog`)**: Read-only, stable contract exposing all verified Academic-relevant textbook exercises, 30 grammar lessons, 12 vocabulary lessons, and 20 pronunciation activities with skill, academic relevance, learning objective, topic, estimated duration, CEFR level (where reliable), prerequisites, textbook/unit/exercise identities, availability, and practice readiness. Claude's `learning_*` tables and planner engine were not modified.
- **Codex Examination Candidate Handoff**: Written to private derived storage (`TEXTBOOK_INTEL_ROOT/handoff/academic-exam-candidates.json`) strictly conforming to `docs/academic-intake.md` (`eligible: false`, `published: false`, `mockReady: false`, `difficulty: null`, `confidence: null`):
  - Complete IELTS Bands 6.5–7.5 Practice Test: Academic Reading (p.138–145, 40 questions), Academic Writing (p.146–147), Speaking (p.148–149).
  - Complete IELTS Bands 5–6.5 Practice Test: Listening Sections 1–4 (`CD2 Track 20–23`, awaiting Codex certification & question-page display grant).

## 7. Remaining Unresolved Mappings & Owner-Provided Resource Needs

1. **Complete IELTS Bands 6.5–7.5 Class Audio**: Duplicate archive remains withheld; owner-supplied verified edition audio (ISBN `9781107642812`) is required before enabling Listening exercises or certifying its Practice Test Listening section.
2. **Complete IELTS Bands 4–5 Student's Book Class Audio**: Current 23 tracks belong to the Workbook (`9781107602458`). Student's Book Class Audio CDs (`9780521179584`, 65 tracks across CD1–CD2) are needed to align Student's Book Listening exercises.
3. **Mindset Online `Skills ·` / SCORM Audio Tracks (101 tracks)**: Held in `review_queue` because they originate from Cambridge LMS online supplements rather than printed Student's Book track markers.
4. **Provisional Candidate Exercises (744 detected)**: Kept unpublished until unit-by-unit answer-key and boundary review promotes additional units beyond the 31 verified interactive exercises.

## 8. Proposed Integration & Release Plan

1. Coordinate migration number `100_phase9_textbook_intelligence.sql` with Claude (Phase 8) and Codex (Phase 9) to confirm zero numbering overlap above `080`.
2. Rebase/merge onto the approved `main` tip after Phase 7.2 stabilization lands.
3. Run `migrate.ts` -> `scripts/textbook_intelligence/pipeline.py` -> `scripts/textbook-intelligence-import.ts` on staging with private `TEXTBOOK_INTEL_ROOT` (`chmod 700`).
4. Run `scripts/textbook-intelligence-verify.mjs`, Playwright `apps/web/e2e/textbook-intelligence.spec.ts`, and Codex's independent certification intake on `academic-exam-candidates.json`.
5. Deploy only after owner review and explicit approval.
