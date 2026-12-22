# Phase 10C Educational Evidence Content Contract (`10c.v1`)

Status: **Implemented and validated in isolated Phase 10C candidate**  
Contract modules: [`packages/contracts/education.ts`](../packages/contracts/education.ts) (Zod / TypeScript, exported via `@atlas/contracts/education`) and a Pydantic v2 mirror (`scripts/phase10c/contracts.py`), which stays with the private package tools.  
Coordinated with: Phase 10B Shared AI Contract (`docs/phase10b-shared-ai-contract.md`, `@atlas/contracts/ai` `VisualV1`, `ReferenceV1`, `PassageV1`, `AuthorityV1`) and Phase 10A Tutor & Speaking Examiner layer.

---

## 1. Design Principles

1. **Additive, zero-migration compatibility**: Reuses the existing `knowledge_chunks`, `ai_source_policy`, `exams`, `practices`, `wb_textbook_*`, `vocabulary`, and `versions` tables. No new database migrations (`140–149`) were required.
2. **No second AI gateway**: Educational intelligence is delivered via versioned private content packages and `knowledge_chunks` retrieval; all model routing, metering, and cloud-consent enforcement remain in Phase 10B's shared AI gateway.
3. **Default-deny privacy and provenance**: Commercial textbooks, Cambridge practice/exam materials, and policy-gated Atlas originals remain `local_only = true` unless explicitly permitted by `ai_source_policy` and owner approval. Restricted content never enters Git or Vercel deployment assets.
4. **Honest verification boundaries**: Software-derived alignments, absent audio timestamps, unverified OCR scripts, and uncalibrated Speaking estimates are explicitly tagged and never misrepresented as human-verified or examiner-calibrated.

---

## 2. Core Educational Evidence Schema (`EducationalEvidenceV1`)

Every grounded Reading, Listening, and Writing explanation record conforms strictly to `educationalEvidenceV1`:

| Field | Type / Enum | Requirement & Governance |
|---|---|---|
| `v` / `contractVersion` | `1` / `"10c.v1"` | Strict schema version. |
| `canonicalResourceId` | `string` | Stable globally unique ID (e.g. `reading-item:<item_id>`, `listening-item:<item_id>`, `writing-guide:<id>`). |
| `resourceVersion` | `string` | Pinned to published catalogue version `v` (`2e8798d663f5e8601f383a3031a9fe6b993f7d20243bb92c4a94b1b4cfc28e85`). |
| `skill` | `reading \| listening \| writing \| speaking \| grammar \| vocabulary \| pronunciation \| cross_skill` | Educational skill taxonomy. |
| `module` / `academicRelevance` | `"Academic"` / `academic_specific \| shared_ielts \| general_foundation` | Academic IELTS scope; General Training preserved unchanged outside expansion. |
| `questionType` | `string` | Normalized IELTS question type (e.g. `True/False/Not Given`, `Matching headings`, `Note completion`). |
| `learningObjective` | `string` | Actionable teaching objective for the item or guide. |
| `explanation` | `string` | Evidence-grounded rationale explaining why the answer is right. |
| `whyWrongAlternatives` | `string[]` | Common distractor/alternative failure rationales. |
| `paraphrases` | `string[]` | Conceptual/lexical anchor mappings observed in the text. |
| `strategy` | `string` | Reusable exam technique for this question type. |
| `sourceEvidenceRef` | `SourceEvidenceRef` | `{ sourceId, recordId, paperId, sectionId, blockId, itemNumber, locator, excerpt, provenanceNote }`. |
| `passagePosition` | `PassagePosition \| null` | `{ paragraphIndex, paragraphLabel, sentenceIndex, charStart, charEnd, verificationMethod }` (`exact_substring_match`, `lexical_paraphrase_alignment`, `section_level_only`, `absent_not_given`). |
| `transcriptPosition` | `TranscriptPosition \| null` | `{ partNumber, segmentIndex, charStart, charEnd, speakerLabel, verificationMethod }`. |
| `audioTimestamp` | `AudioTimestamp \| null` | `{ startMs, endMs, provenance: unavailable \| software_aligned_unverified \| human_verified, note }`. Must be `null` when no verified item timestamp exists—never invented. |
| `correctAnswer` / `acceptedAlternatives` | `string \| null` / `string[]` | Verified answer key and parsed acceptable variants. |
| `commonError` | `string` | Typical learner mistake targeted by remediation. |
| `remediationRecommendation` | `string` | Concrete follow-up recommendation. |
| `remediationPatternIds` / `followUpResourceIds` | `string[]` | Cross-references to `RemediationPatternV1` and Atlas courses/language notes. |
| `difficultyEstimate` | `foundation \| developing \| intermediate \| upper_intermediate \| advanced \| null` | Kept `null` unless empirically calibrated. |
| `sourceEligibility` | `cloud_eligible_public \| atlas_original_policy_gated \| local_only_commercial \| local_only_personal \| held_out_benchmark_only` | Governs downstream routing policy. |
| `localOnly` | `boolean` | Hard local-only flag mirrored into `knowledge_chunks.local_only`. |
| `examAnswerVisibility` | `always_visible \| post_submission_only \| restricted_exam_key \| held_out_never_runtime` | Controls active-exam and pre-submission retrieval blocking. |
| `certificationCategory` | `string \| null` | Preserves existing categories (`proposed_complete_academic_reading_paper`, `cambridge_21_proposed_complete_exam`, `cambridge_19_practice_only`, etc.). |
| `distractorCue` / `selfCorrectionCue` / `spellingOrNumberTrap` / `wordLimitRequirement` | `string \| null` | Structured Listening/Reading trap metadata where evidence supports it. |
| `humanVerified` / `verificationMethod` | `boolean` / `string` | Explicit verification honesty flag. |

---

## 3. Structured Visual Grounding Contract (`VisualV1` & `VisualGroundingRecordV1`)

Aligned byte-for-byte with Codex's `visualV1` in Phase 10B (`packages/contracts/ai.ts`):

- Keyed by published `promptId`, catalogue `version`, and exact lowercase 64-hex `sha256` of rendered PNG bytes on disk.
- `origin: "atlas-academic"` for original IELTS Atlas Task 1 visuals.
- Map triples: `[subject, relation, object]` with time periods embedded in labels (`"Freight depot (1990)"`, `"replaced_by"`, `"Apartments in south-west (Today)"`).
- Process stages: ordered array in exact traversal sequence plus explicit `direction`.
- Chart tuples (for future numeric visuals): `[series, categoryOrTime, numericValue]`.
- Zero digest (`"0".repeat(64)`) is permitted **only** in `syntheticEducationFixturesV1` and never authorizes real image routing.
- Metadata carries `sourceEligibility: "atlas_original_policy_gated"` and `localOnlyByCurrentPolicy: true`; no cloud grant follows automatically from metadata—Codex's policy and owner approval govern cloud image routing.

---

## 4. Retrieval Index Mapping (`knowledge_chunks`)

Phase 10C chunks are published idempotently with `locator` prefixed by `p10c:` and preserve all 22,709 baseline `knowledge_chunks` untouched:

| `kind` | Sources | `local_only` | Visibility Guard |
|---|---|---:|---|
| `reading_explanation` | `idp`, `ielts`, `cambridge-3`, `cambridge-19`, `cambridge-21` | `false` (`idp`/`ielts`), `true` (`cambridge-*`) | Blocked by `protectedRecords(owner)` until section/paper completed AND during any active exam. |
| `listening_explanation` | `ielts`, `cambridge-19`, `cambridge-21` | `false` (`ielts`), `true` (`cambridge-*`) | Blocked by `protectedRecords(owner)` until section/paper completed AND during any active exam. |
| `writing_guidance` | `atlas-academic` | `true` (current policy) | `always_visible` |
| `speaking_coaching` | `atlas-academic` | `true` (current policy) | `always_visible` (zero intervention during active strict exam via API exam lock). |
| `grammar_remediation` / `vocabulary_remediation` | `atlas-academic` | `true` (current policy) | `always_visible` |
| `remediation_pattern` | `atlas-academic` | `true` (current policy) | `always_visible` |
| `textbook` | `commercial-textbook-intel` | `true` | Blocked by `protectedRecords(owner)` until textbook exercise attempt exists; zero teacher keys exposed. |
| *(held-out calibration)* | `cambridge-3/19/21` | N/A | **Never indexed** (`allowRuntimeTutorRetrieval: false`). |

---

## 5. Synthetic Fixtures for Early Integration

Import `syntheticEducationFixturesV1` from `@atlas/contracts/education`:
- `readingExplanation`: Synthetic NOT GIVEN item with passage position and zero commercial text.
- `listeningExplanation`: Synthetic Note Completion item with self-correction cue and `audioTimestamp: null`.
- `visualGrounding`: Synthetic `VisualV1` map record with zero digest (`"0".repeat(64)`).
- `remediationPattern`: Synthetic TFNG remediation pattern enforcing multi-session evidence thresholds.
