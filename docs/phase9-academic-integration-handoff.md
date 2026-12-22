# Phase 9.8 Academic Integration Handoff for Claude (Phase 8 Examination Engine)

Status: **Unified Phase 9.8 Release Candidate Ready** (isolated integration branch; NOT merged to `main` or deployed to production)
Date: 2026-12-22
Producer: Unified Phase 9.8 integration (`integration/phase9-unified-academic`) combining Codex `69264e0` and AGY `c8b7da1` (`main` `b4c2bbe` included)

---

## 1. Combined Branch, Commits & Active Development Dataset Version

- **Unified Branch**: `integration/phase9-unified-academic`
- **Unified Worktree**: `/home/terry/Project/ielts-atlas-phase9-integration`
- **Integrated Commits**:
  - Codex Academic Resource Intelligence foundation: `69264e0`
  - AGY Textbook Intelligence & Language Foundations: `c8b7da1` (includes `main` / Phase 7.2 stabilization `b4c2bbe`)
  - Initial non-destructive merge commit: `1b92070` (zero merge conflicts)
- **Active Academic-Only Development Publication Version (`v`)**:
  `5c5af0efc385176364683cee330602ed2ab77ea9368c078c03744c80ea76ed82`
- **Production Base Version Preserved**:
  `56a9aa10d076f3cbb424a7cc6f330057af599208b5d859dc98d807a2ab15fe83`
- **General Training Isolation**: Newly processed General Training records (`family-gt1`, `family-gt2`, `workplace-leave-v1`) were excluded from this Academic-only delta. Existing production General Training records (`2` GT Reading papers, `16` GT Reading sections, `120` GT Task 1 + `174` GT Task 2 prompts) are preserved verbatim.

---

## 2. Independently Verified Complete-Paper Examination Pool

All **760 objective positions** across the 14 Academic Reading papers (560), 4 complete Listening tests (160), and 4 independent Listening parts (40) were audited directly against original publisher PDFs (column-aware `pdftotext -layout` for IDP, Cambridge 3, and Cambridge 21; 180-DPI high-resolution visual scan inspection for Cambridge 19 pages `119, 120, 122, 124, 126`).

- **All 128 prior OCR flags** across IDP, Cambridge 3, and Cambridge 21 resolved cleanly to **0 real errors**.
- **5 real `FALSE` → `F` answer-key bugs** in Codex's `cambridge-19` records were caught visually and fixed in memory during Academic-only publication (while preserving Codex's `family-ac19-3` Q15=`A`, Q16=`H` fix):
  - `family-ac19-2` Q15 (`FALSE` → `F`), Q18 (`FALSE` → `F`)
  - `family-ac19-3` Q33 (`FALSE` → `F`)
  - `family-ac19-4` Q15 (`FALSE` → `F`)
  - `family-c19-t1-p3` Q29 (`FALSE` → `F`)

### Complete Academic Reading Papers (`14 / 14` verified, `14` in `academicReadiness(v).certified.reading`)

| Paper ID | Source | Verified Positions | Verification Method |
|---|---|---:|---|
| `165777262c191341614a4b8bd12d44b40a1cb3c4190ecf0c8d002795e82139be` | `idp` | 40 / 40 | Native PDF layout |
| `b5eaa92e9e4f36cc10ea3708b1d0531ee9a69d6ee23304df1833444120179cb4` | `idp` | 40 / 40 | Native PDF layout |
| `family-ac3-1` .. `family-ac3-4` | `cambridge-3` | 160 / 160 | Native PDF layout |
| `family-a1` .. `family-a4` | `cambridge-21` | 160 / 160 | Native PDF layout |
| `family-ac19-1` .. `family-ac19-4` | `cambridge-19` | 160 / 160 | Visual scan audit + 4 `FALSE→F` fixes |

### Complete Listening Papers (`4 / 4` verified, `4` in `academicReadiness(v).certified.listening`)

| Paper ID | Source | Duration (s) | Verified Positions | Verification Method |
|---|---|---:|---:|---|
| `family-l1` | `cambridge-21` | 1,856.3 | 40 / 40 | Native PDF layout |
| `family-l2` | `cambridge-21` | 1,760.9 | 40 / 40 | Native PDF layout |
| `family-l3` | `cambridge-21` | 1,781.0 | 40 / 40 | Native PDF layout |
| `family-l4` | `cambridge-21` | 1,679.1 | 40 / 40 | Native PDF layout |

### Independent Listening Parts (`16` verified part candidates across Cambridge 19 Tests 1–4; `0` approved for randomized assembly)

- **4 verified parts per Part category (`[4, 4, 4, 4]`)**: `family-c19-t1-p1..4`, `family-c19-t2-p1..4`, `family-c19-t3-p1..4`, `family-c19-t4-p1..4` — all **160 / 160 positions** visually verified directly against rendered 180-DPI scans (`cam19-p119, p121, p123, p125`, including `family-c19-t1-p3` Q29 fixed `FALSE → F`).
- `certified.assembly` remains **`[]`** (0 approved for cross-paper randomized computer-delivered assembly pending separate computer-delivery pause/transition audit and Claude Phase 8 `exam_certifications` grant).

### Academic Writing & Curated Speaking Readiness

- **Academic Writing Task 1**: `1,064` total (`1,053` ready with verified assets; **`20` distinct maps**, **`22` distinct processes** — including 16 new original IELTS Atlas schematic diagrams in `scripts/knowledge/visuals_academic.py`).
- **Academic Writing Task 2**: `951` total (`908` ready).
- **Curated Speaking Scenarios**: **`50`** coherent editorial practice pairings via `GET /api/v1/speaking/scenarios` (150 unique prompt IDs, zero overlap; explicitly editorial pairings without official source-linked exam claim).
- **Remaining Cambridge Collection Status**:
  - **Cambridge 5 (16 FLAC derivatives)**: Kept **WITHHELD** (original MP3s had corrupt MPEG frames `errors=1`, 12–38ms duration deltas, 2006 legacy paper-delivery Section 1–4 format without full spoken-word/transcript audit).
  - **Cambridge 20**: Staged in inbox (`CAM 20 Reading - Listening (đẹp).pdf` 80p questions-only native text + `Cambridge IELTS 20 Academic.pdf` 184p scanned full edition + 16 M4A tracks); queued for bounded OCR and visual key verification in a future intake cycle.

---

## 3. Seven Textbook Examination Candidate Review Results

None of the seven textbook component candidates is counted as a complete examination paper or added to `certified`:

1. `complete-6-practice-test-academic-reading` (**Complete IELTS 6.5–7.5**, corrected range **`p.137–146`**): **Tier C (`review_required`)**. All 10 display pages approved and OCR-recovered, but excluded scanned Answer Key `p.187–188` has garbled OCR on Q14–23 and `p.139` diagram labels require visual verification before canonical intake.
2. `complete-6-practice-test-academic-writing` (**Complete IELTS 6.5–7.5**, corrected range **`p.147`**): **Tier C (`practiceReady` in reader only)**. Task 1 (3D cinema screens/releases) + Task 2 (doctors vs lifestyle) verified on approved `p.147` + sample answers on excluded `p.188`; requires visual crop extraction for canonical `prompts` intake.
3. `complete-6-practice-test-speaking` (**Complete IELTS 6.5–7.5**, **`p.148–149`**): **Tier B candidate (not yet imported into `prompts`)**. Coherent Parts 1–3 on approved pages `p.148–149`.
4. `complete-5-practice-test-listening-part-1..4` (**Complete IELTS 5–6.5**, `CD2 Track 20–23`, 1,670s total): **Tier D (withheld, `eligible: false`)**. Audio, scripts (`p.156–158`), and answer key (`p.174–179`) exist, but question pages `p.134–142` lack a display grant (`excludedPages`). Must remain withheld unless the owner grants display eligibility.

---

## 4. `academicReadiness(v)` Contract & Withdrawal Rules

- Function: `academicReadiness(v)` in `apps/api/src/coverage.ts` — **100% backwards-compatible** return shape:
  `{ v, reading, readingAssembly, listening, parts, writing1, writing2, scenarios, certified: { reading, listening, assembly } }`.
- **Revision-Pinned Certification Safeguard**: `certified.reading` and `certified.listening` are intersected against BOTH `versions.manifest->'verifiedPapers'` for the exact active `v` AND `candidateQuery(v)`. Any published `catalog_edits` withdrawal or key/block mutation automatically excludes the affected entity from both candidates and `certified`.
- **Phase 8 `exam_certifications` Compatibility**: Claude's Phase 8 `exam_certifications` table (`081_phase8_exams.sql`) continues to serve as the authoritative editorial gate for live exam launches; the verified paper IDs and active `v` above are ready for Claude to ingest or seed editorial certification rows against.

---

## 5. Migration `100_phase9_textbook_intelligence.sql` Implications for Claude

Dual-order isolated rehearsal against Claude's read-only `081_phase8_exams.sql` passed cleanly in **both orders**:
- `001..080 → education.dump → 081_phase8_exams.sql → 100_phase9_textbook_intelligence.sql`: **PASS** (84 tables)
- `001..080 → education.dump → 100_phase9_textbook_intelligence.sql → 081_phase8_exams.sql`: **PASS** (84 tables)
- `packages/database/migrate.ts` applies missing migration files by filename without strictly-ascending rejection.
- **Zero collisions** between `exam_*` (`081`) and `wb_*` (`100`). No renumbering required; Claude does not need to modify `081_phase8_exams.sql` or abandon its worktree.

---

## 6. Remaining Examination Blockers

1. **Randomized Listening assembly (`certified.assembly = []`)**: Requires explicit computer-delivery audio pause/transition verification and Phase 8 editorial certification before allowing cross-test part mixing.
2. **Cambridge 19 Tests 2–4 Listening parts & Cambridge 20**: Being processed in Milestone C (will update this handoff when verified).
3. **Complete IELTS 5–6.5 Practice Test Listening**: Blocked on owner display grant for excluded pages `p.134–142`.
4. **Private machine-readable manifest**: Written outside Git at `reports/phase9-academic-exam-candidates.json` (gitignored, `chmod 600`).
