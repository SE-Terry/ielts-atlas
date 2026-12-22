# Phase 9.8 Unified Academic Educational Release Plan

> Superseded by the [unified release plan](phase8-phase9-unified-release-plan.md). Kept as history.

Status: **Release Candidate Ready in Isolation (NO production deployment executed)**
Branch: `integration/phase9-unified-academic`
Date: 2026-12-22

---

## 1. Release Scope & Non-Destructive Guarantees

This unified release candidate merges Codex's Academic Resource Intelligence (`69264e0`) and AGY's Commercial Textbook Intelligence & Language Foundations (`c8b7da1`, including `main` / Phase 7.2 stabilization `b4c2bbe`), plus Phase 9.8B–9.8E independent verification, Academic expansion, retrieval improvements, and Admin Portal unification.

**Strictly Preserved in Production**:
- All existing production migrations `001..080` (untouched).
- All live General Training materials (`2` GT Reading papers, `16` GT Reading sections, `120` GT Task 1 + `174` GT Task 2 prompts) and historical learner records — newly processed GT records (`family-gt1`, `family-gt2`, `workplace-leave-v1`) are **explicitly excluded** by `scripts/knowledge/publish_academic.py`.
- All **1,081** approved commercial textbook display pages (`+ 3` `field-guide` = `1,084` PDF pages) and existing learner reading positions, bookmarks, notes, drafts, attempts, FSRS vocabulary cards, course v1 enrolments, and adaptive study plans.
- Claude's Phase 8 worktree (`feat/phase8-mock-examinations`, `081_phase8_exams.sql`) remains independent and compatible in either merge order (`081→100` or `100→081`).

---

## 2. Ordered Production Promotion Runbook (Owner Approval Required)

1. **Backup & Snapshot**:
   - Confirm Proxmox / PostgreSQL production backup snapshot and verify current `publication.v` (`56a9aa10d076f3cbb424a7cc6f330057af599208b5d859dc98d807a2ab15fe83`).
   - Do **not** restore or promote any development database or synthetic learner accounts.
2. **Stage Private Assets (Read-Only Originals Preserved)**:
   - Sync content-addressed Academic assets (`44` delta PDFs/MP3s/PNGs from `/mnt/data/ielts-atlas/phase9/assets`) into production `ASSET_ROOT` with SHA-256 verification before switching `publication.v`.
   - Sync derived textbook intelligence outputs (`structure/volumes.json`, `audio/alignments.json`, `extracted/verified_exercises.json`, `extracted/complete-6-ocr-review.json`) into production `TEXTBOOK_INTEL_ROOT` (`chmod 700`).
3. **Code Deployment & Additive Migration `100`**:
   - Merge `integration/phase9-unified-academic` to `main` (after owner approval and coordination with Claude's Phase 8 merge schedule).
   - Run `packages/database/migrate.ts` — applies strictly additive `100_phase9_textbook_intelligence.sql` (5 new `wb_*` tables; zero destructive DDL; compatible before or after `081_phase8_exams.sql`).
4. **Academic-Only Catalogue Delta Publication**:
   - Run dry-run against production-cloned staging first, then execute `publish_academic.py` via reviewed production target:
     - Excludes `family-gt1`, `family-gt2`, `workplace-leave-v1`.
     - Adds 12 Academic Reading papers (total **14**, all **14** certified), 4 Complete Listening tests (total **4**, all **4** certified), 16 Independent Listening parts (Cambridge 19 Tests 1–4), and 21 original Academic Writing Task 1 visuals (total **20** maps, **22** processes).
     - Applies the 5 visually verified Cambridge 19 `FALSE → F` answer-key fixes while preserving Codex's `family-ac19-3` Q15–16 fix.
     - Switches `publication.v` atomically inside a transaction (`5c5af0efc385176364683cee330602ed2ab77ea9368c078c03744c80ea76ed82`).
5. **Textbook Intelligence & Curriculum Import**:
   - Run `scripts/textbook-intelligence-import.ts --dry-run`, then apply: imports **70** units, **402** audio alignments (**241** verified, **316** page links, **161** withheld in review), **52** verified interactive exercises (**45** objective, **7** guided), **17** Complete IELTS 6.5–7.5 OCR pages, and **7** Academic course packages (`wb_courses` total 11; v1 preserved).
6. **Incremental Local Retrieval Re-Index**:
   - Run `packages/ai/retrieval.ts` `reindex()` locally (zero paid AI calls): updates `knowledge_chunks` to **22,673** chunks (`369` strictly `local_only`, `16` verified Academic Writing examiner examples, `12` Reading explanations, `11` Listening explanations, `101` textbook guidance chunks).
7. **Post-Promotion Smoke & Rollback Plan**:
   - Smoke-test authenticated learner reader (1,081 pages), interactive exercise draft/submit/attempt immutability, audio playback, anonymous media denial (401), suspended account denial (403), Admin Portal Overview (tailnet-only), and historical GT session readability.
   - **Rollback**: Update `publication.v` back to `56a9aa10d076f3cbb424a7cc6f330057af599208b5d859dc98d807a2ab15fe83` and revert application containers; all prior versions and historical learner data remain readable without data loss.
