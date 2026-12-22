# Phase 10C.1 Structured Task 1 Visual Evidence — Phase 10D Integration Handoff

- **Branch:** `feat/phase10c1-chart-evidence-recovery`
- **Worktree:** `<projects>/ielts-atlas-phase10c1`
- **Frozen Baselines Preserved:**
  - `main`: `592a65da1b780177837c6092c6dfad2b65e2f362`
  - Phase 10B: `622d1a2c70ca78881f497d8d88397af22522375f`
  - Phase 10C: `0279ab4fb5d13d138cc2d64c1eda35539d32a80f` (package fingerprint `a64b1fa17a8f375248fdf0ba04d99faf671bbb40d570eff8031eb6193cabd2e9`, untouched)
  - Codex reconciliation artifacts at `/mnt/data/ielts-atlas/phase10d-reconciliation/` (`academic-v1.json`, `visual-reconciliation.json`, `compatibility.md`, `reading-offsets-v1.json`): untouched
- **Adopted Visual Contract Commit:** `370a097abc66147d125830293952390be0740b43` (cherry-picked cleanly as `1c677f8`, adding `packages/contracts/visual-v2.ts`, `packages/contracts/visual-v2.test.ts`, and `docs/phase10-visual-evidence-extension.md`; reconciled against Codex `4da9d065c038c61c15d65d8676675305a50b8056`)
- **Generator Commit:** `12d5e878694b410acbf66b66873a23e8202ff184`
- **Schema Version:** `visual-recovery.v2` (`VisualV2`, `v: 2`, `origin: "atlas-practice"`)
- **Package Version:** `phase10c1-visual-evidence-v1`
- **Private Package Path:** `/mnt/data/ielts-atlas/phase10c1/package`
- **Manifest Path:** `/mnt/data/ielts-atlas/phase10c1/package/manifest.json`
- **Deterministic Package Fingerprint:** `bc90284068ad01eefca7138075c2bcb521ca08f8b9804a11a45c6e442277bc7b`

---

## 1. Matching Python / Pydantic v2 Contract

`scripts/phase10c1/contracts.py` implements a strict Pydantic v2 mirror of `packages/contracts/visual-v2.ts`:

- `ConfigDict(extra="forbid", strict=True)` forbids extra keys and type coercion.
- Rejects `bool`, strings, `NaN`, `Infinity`, `-Infinity`, padded/blank labels, all-zero digests, UTF-8 BOM, and duplicate JSON keys.
- Requires nullable fields (`indicator`, `category`, `period`, `value`) explicitly (never omitted).
- Mirrors every `superRefine` invariant in `visual-v2.ts`, including empirical vs. illustrative consistency, cloud/local-only exclusivity, `EG.CFT.ACCS.ZS` quarantine (including case/whitespace aliases), panel/axis/unit/series/point validation, and exact Codex `packageFingerprint` verification.
- Cross-language parity verified against the exact same positive and mutated negative synthetic fixtures (`tests/fixtures/visual_v2_shared_fixtures.json`) in both Python (`tests/test_phase10c1_visual_evidence.py`) and TypeScript (`packages/ai/test/phase10c1-visual-evidence.test.ts`), and against all 1,014 serialized records in `/mnt/data/ielts-atlas/phase10c1/package/records.json`.

---

## 2. Persistent WDI Archive Preservation

| Field | Value |
|---|---|
| Original Source Path | `/tmp/atlas-wdi.zip` (preserved, not deleted) |
| Persistent Destination | `/mnt/data/ielts-atlas/source-archives/atlas-practice/atlas-wdi.zip` |
| File Size | `283,702,710` bytes |
| Source & Destination SHA-256 | `f7354ba43bff804fcaf52592c6847b843501e6042cfdf7ae23f30dffd33a5ccb` (verified identical) |
| Upstream Source URL | `https://databankfiles.worldbank.org/public/ddpext_download/WDI_CSV.zip` |
| Archive Dataset Version | `wdi-csv-2026-12-18:f7354ba43bff` (all 6 CSV members stamped `2026-12-18T12:20`) |
| Extraction Parity | Rebuilds `data/raw/resources/atlas-practice/wdi.json` (`10,084,539` bytes) with 100% exact equality across all 88 indicators and 176 filtered economies (`175` selected across the 914 charts) |
| Storage Caveat | Same-host persistent storage under `/mnt/data/ielts-atlas/source-archives`; **not** an independent off-host disaster recovery backup. Kept strictly outside Git and Vercel. |

---

## 3. Recovered Inventory & Eligibility Split

| Metric | Count | Notes |
|---|---:|---|
| Total `atlas-practice` visuals recovered (`records.json`) | **1,014** | 100% unique `promptId`, `canonicalId`, and PNG `sha256` joins |
| Non-quarantined staged candidates (`eligible-candidates.json`) | **1,005** | Maximum projected eligible pool pending owner/10D policy approval |
| Quarantined `EG.CFT.ACCS.ZS` records (`withheld-quarantined.json`) | **9** | Permanently quarantined from local & cloud inference until license conflict resolved |
| Published to runtime (`knowledge_chunks` / `ai_visual_evidence`) | **0** | All 1,014 staged (`processing: "staged"`, `localOnly: true`, `cloudImage: false`, `cloudStructured: false`) |
| Withheld from runtime | **1,014** | Enforced strictly outside package metadata |
| Existing compatible `atlas-academic` `VisualV1` records | **43** | Zero ID/asset collisions; combined structured visual total = **1,057** |

### Breakdown by Source Collection and Visual Kind

| Source Dataset | Classification | `line` | `bar` | `table` | `pie` | `mixed` | `map` | `process` | Total |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `world_bank_wdi` | `empirical` | 248 | 247 | 247 | 72 | 100 | 0 | 0 | **914** |
| `gapminder` | `empirical` | 16 | 16 | 16 | 0 | 0 | 0 | 0 | **48** |
| `atlas_illustrative` | `authored_illustrative` | 0 | 0 | 0 | 16 | 16 | 10 | 10 | **52** |
| **Total** | | **264** | **263** | **263** | **88** | **116** | **10** | **10** | **1,014** |

### Dual-Unit Mixed Chart Validation (`80` of `100` WDI `mixed`)
- All `100` WDI `mixed` (`multiple`) visuals emit **2 ordered panels** (`panel-0-bar` with `kind: "bar"` + `panel-1-table` with `kind: "table"`), each with its own local `axes` (`id: "value"`, explicit `unit`, explicit `scale`) and series repeating its exact panel axis unit.
- Exactly **80** of the `100` WDI `mixed` visuals have distinct measurement units across panels (verified by both `scripts/phase10c1/recover_visuals.py`, `scripts/phase10c1-publish.ts`, and Codex's `scripts/phase10d-check-visuals.ts`). Zero ambiguous compound unit strings were emitted.
- All `16` illustrative `mixed` visuals also emit 2 ordered panels (`panel-0-bar-lakeside` + `panel-1-table-hillcrest`, `unit: "Share (%)"`, `indicator: null`).

### Nine Quarantined `EG.CFT.ACCS.ZS` Records (Keep Outside All Import Batches)
See `reports/phase10c1-source-policy.md` and `reports/phase10c1-visual-validation.json` for the complete table of all 9 `promptId`, `canonicalId`, `key`, and `sha256` identifiers.

---

## 4. Isolated Publication & Idempotency Evidence

- **Isolated DB:** `atlas_phase10c1` (cloned from catalogue-only `atlas_p9_catalogue` on `atlas-phase7-test`, `0` real learner accounts, catalogue version `2e8798d663f5e8601f383a3031a9fe6b993f7d20243bb92c4a94b1b4cfc28e85`).
- **Codex Offline Verifier (`4da9d06`):**
  ```sh
  node --import tsx scripts/phase10d-check-visuals.ts /mnt/data/ielts-atlas/phase10c1/package/records.json
  ```
  Passed with exact counts: `pie: 88, world_bank_wdi: 914, table: 263, bar: 263, line: 264, process: 10, atlas_illustrative: 52, mixed: 116, wdiMixed: 100, dualUnit: 80, gapminder: 48, map: 10, quarantine: 9`.
- **Phase 10C.1 Isolated Publisher (`scripts/phase10c1-publish.ts`):**
  - Executed dry-run + two consecutive `--apply` runs pinned to `bc90284068ad01eefca7138075c2bcb521ca08f8b9804a11a45c6e442277bc7b`.
  - Run 2 vs Run 3 output diff: **0 bytes (byte-identical idempotency)**.
  - Verified all `1,014` rows against live DB (`prompts`, `assets`, `canonical`, `publication.v`) and published PNG bytes on disk (`ASSET_ROOT`).
  - Confirmed `0` duplicate canonical records, `0` duplicate assessment evidence rows, `43` `atlas-academic` V1 records intact, `knowledge_chunks` unchanged (`22,709` total, `0` `atlas-practice`), catalogue version unchanged, `publishedToRuntime: 0`, `withheldFromRuntime: 1014`, `quarantinedWithheld: 9`, `cloudEligible: 0`, `localOnlyEnforced: 1014`.

---

## 5. Recommended Phase 10D Integration Order & Commands

1. **Preserve Phase 10C & Phase 10D Reconciliation:** Merge Codex's Phase 10B + `4da9d06` (`ai_visual_evidence` table from migration `130_shared_ai.sql` and `visualEvidence` union in `@atlas/contracts/ai`) and apply Codex's `academic-v1.json` (43 V1 records) and `reading-offsets-v1.json` (42 offset corrections) first.
2. **Verify the Pinned Phase 10C.1 Package Offline:**
   ```sh
   node --import tsx scripts/phase10d-check-visuals.ts /mnt/data/ielts-atlas/phase10c1/package/records.json
   ```
3. **Verify Manifest Fingerprint, DB Joins, and Disk Assets (Dry-Run):**
   ```sh
   DATABASE_URL=postgresql://atlas_p7:<pass>@127.0.0.1:55491/atlas_phase10c1 \
   API_PORT=3790 AUTH_SECRET=<secret> AUTH_BASE_URL=http://127.0.0.1:3790 \
   ALLOWED_ORIGINS=http://127.0.0.1:3790 DATASET_ROOT=/nonexistent \
   ASSET_ROOT=/mnt/data/ielts-atlas/release911/knowledge/assets \
   PHASE10C1_PACKAGE_ROOT=/mnt/data/ielts-atlas/phase10c1/package \
     node --import tsx scripts/phase10c1-publish.ts \
       --pin-fingerprint bc90284068ad01eefca7138075c2bcb521ca08f8b9804a11a45c6e442277bc7b
   ```
4. **Owner Policy & Approval Gate (Before Any Runtime Activation):**
   - Keep all 9 `EG.CFT.ACCS.ZS` records (`withheld-quarantined.json`) out of all import batches until license reconciliation.
   - Only after explicit owner documentation of per-source and per-resource local eligibility (and separately, any future cloud modality approvals + `ai_source_policy` update) may a Phase 10D V2 importer load approved records from `eligible-candidates.json` (max `1,005`) into `ai_visual_evidence(v, prompt_id, asset, sha256, metadata)` with policy enforced outside the metadata.
5. **Reproducible Rebuild Command:**
   ```sh
   .venv/bin/python -m scripts.phase10c1.recover_visuals \
     --db atlas_phase10c1 \
     --generator-commit 12d5e878694b410acbf66b66873a23e8202ff184
   ```
6. **Rollback Command (Phase 10D, if any V2 rows are later imported into `ai_visual_evidence`):**
   ```sh
   psql "$DATABASE_URL" -c "delete from ai_visual_evidence where v = '2e8798d663f5e8601f383a3031a9fe6b993f7d20243bb92c4a94b1b4cfc28e85' and (metadata->>'v') = '2' and (metadata->>'origin') = 'atlas-practice';"
   ```

---

## 6. Remaining Limitations

1. **Matplotlib Byte-Render Parity:** All 914 Pillow WDI PNGs achieved byte-for-byte SHA-256 render reproduction (`914/914`). The 100 Matplotlib-generated PNGs (`48` Gapminder + `52` Illustrative) were verified via exact source/generator value recomputation (`100/100`), SHA-256 manifest/DB/disk joins (`100/100`), and representative direct visual inspection (`7` of `14` directly inspected samples), **not** byte-for-byte Matplotlib re-rendering (because `matplotlib==3.11.2` is not installed in offline `.venv`).
2. **Representative Manual Inspection Scope:** Direct human/vision inspection covered **14** representative published PNGs across all 7 visual categories and all 3 sub-collections; we do **not** claim manual visual inspection of all 1,014 images.
3. **Runtime Activation Deferred to Phase 10D:** Zero `atlas-practice` records are active for local or cloud AI inference in Phase 10C.1; `packages/dataset-importer/index.ts:328` was intentionally left untouched pending Codex coordination.
4. **Same-Host Archive Storage:** `/mnt/data/ielts-atlas/source-archives/atlas-practice/atlas-wdi.zip` is same-host persistent storage, not an off-host backup.
