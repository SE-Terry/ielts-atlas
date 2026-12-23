import { z } from "zod";

export const PHASE11C_CONTRACT_VERSION = "11c.v1" as const;

const sha256Hex = z
  .string()
  .regex(/^[0-9a-f]{64}$/)
  .refine((s) => !/^0+$/.test(s), "non-zero sha256 required");

const nonEmpty = z
  .string()
  .min(1)
  .refine((s) => s.trim() === s, "must not have leading or trailing whitespace");

/**
 * Canonical provenance and operational lifecycle states required across all Phase 11C
 * manifests, packages, and reports so acquired/authored/staged/verified/authorized/
 * production-enabled/quarantined counts are never conflated.
 */
export const resourceLifecycleState = z.enum([
  "acquired",
  "authored",
  "validated_structurally",
  "verified_against_source",
  "reviewed_by_human",
  "staged",
  "published_in_isolation",
  "authorized",
  "production_enabled",
  "quarantined",
]);
export type ResourceLifecycleState = z.infer<typeof resourceLifecycleState>;

/** Visual activation groups A-D for the 1,014 recovered VisualV2 records. */
export const visualActivationGroupId = z.enum(["A", "B", "C", "D"]);
export type VisualActivationGroupId = z.infer<typeof visualActivationGroupId>;

export const visualSourceApprovalManifestV1 = z
  .strictObject({
    schemaVersion: z.literal(PHASE11C_CONTRACT_VERSION),
    group: visualActivationGroupId,
    groupName: nonEmpty,
    dataset: z.enum(["atlas_illustrative", "world_bank_wdi", "gapminder"]),
    classification: z.enum(["authored_illustrative", "empirical"]),
    recordCount: z.number().int().nonnegative(),
    dualUnitMixedCount: z.number().int().nonnegative(),
    panelCount: z.number().int().nonnegative(),
    observationPointCount: z.number().int().nonnegative(),
    maxDataPayloadBytes: z.number().int().nonnegative(),
    exceedsRuntimeLimitCount: z.number().int().nonnegative(),
    quarantined: z.boolean(),
    lifecycleStates: z.array(resourceLifecycleState).min(1),
    requestedLocalProcessing: z.boolean(),
    ownerApprovedLocalProcessing: z.boolean(),
    ownerApprovedCloudImage: z.boolean(),
    ownerApprovedCloudStructured: z.boolean(),
    cloudTransferPermitted: z.boolean(),
    sourcePackageFingerprint: sha256Hex,
    groupRecordsSha256: sha256Hex,
    attributionRequirements: z.array(nonEmpty).min(1),
    licensingNotes: z.array(nonEmpty).min(1),
    approvalBlockers: z.array(nonEmpty),
    promptIdSample: z.array(nonEmpty).max(10),
  })
  .superRefine((g, ctx) => {
    if (g.group === "D") {
      if (!g.quarantined) {
        ctx.addIssue({ code: "custom", message: "Group D must remain quarantined" });
      }
      if (g.requestedLocalProcessing || g.ownerApprovedLocalProcessing || g.cloudTransferPermitted) {
        ctx.addIssue({
          code: "custom",
          message: "Quarantined Group D cannot request or hold processing approval",
        });
      }
    }
    if (g.dataset !== "atlas_illustrative" && g.cloudTransferPermitted) {
      ctx.addIssue({
        code: "custom",
        message: "Empirical WDI/Gapminder records must not authorize cloud transfer",
      });
    }
    if (g.ownerApprovedCloudImage) {
      ctx.addIssue({
        code: "custom",
        message: "VisualV2 never authorizes Gemini image transfer automatically",
      });
    }
  });
export type VisualSourceApprovalManifestV1 = z.infer<typeof visualSourceApprovalManifestV1>;

export const visualActivationPackageManifestV1 = z.strictObject({
  schemaVersion: z.literal(PHASE11C_CONTRACT_VERSION),
  packageVersion: nonEmpty,
  catalogueVersion: sha256Hex,
  sourcePackageRoot: nonEmpty,
  sourcePackageFingerprint: sha256Hex,
  productionVisualV1Count: z.number().int().nonnegative(),
  totalRecoveredV2: z.number().int().nonnegative(),
  stagedNonQuarantinedV2: z.number().int().nonnegative(),
  quarantinedV2: z.number().int().nonnegative(),
  dualUnitMixedVerified: z.number().int().nonnegative(),
  flattenedDualUnitCount: z.literal(0),
  runtimePayloadLimitBytes: z.number().int().positive(),
  overRuntimePayloadLimitCount: z.number().int().nonnegative(),
  productionActivatedCount: z.number().int().nonnegative(),
  groups: z.array(visualSourceApprovalManifestV1).length(4),
  packageFingerprint: sha256Hex,
});
export type VisualActivationPackageManifestV1 = z.infer<typeof visualActivationPackageManifestV1>;

/**
 * Academic vocabulary enrichment schema (Phase 11C).
 * Strictly separates verified lexical facts (BlackTim + Open English WordNet),
 * unresolved sense candidates, AI-authored examples, educational usage suggestions,
 * and verified pronunciation evidence (never fabricated).
 */
export const vocabularyEnrichmentNoteV1 = z
  .strictObject({
    schemaVersion: z.literal(PHASE11C_CONTRACT_VERSION),
    entryId: nonEmpty,
    word: nonEmpty,
    baseWord: nonEmpty.nullable(),
    cefrLevel: z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]).nullable(),
    blacktimStatus: nonEmpty,
    academicPriorityScore: z.number().min(0),
    academicPriorityReasons: z.array(nonEmpty).min(1),
    verifiedLexicalFacts: z.strictObject({
      source: z.literal("blacktim_and_open_english_wordnet"),
      partOfSpeech: nonEmpty.nullable(),
      guideword: nonEmpty.nullable(),
      topics: z.array(nonEmpty),
      verifiedWordnetSenseId: nonEmpty.nullable(),
      verifiedWordnetDefinitions: z.array(nonEmpty),
      verifiedWordnetSynonyms: z.array(nonEmpty),
      verifiedWordFamilyMembers: z.array(nonEmpty),
      academicCorpusOccurrences: z.number().int().nonnegative(),
      academicSkillSources: z.array(z.enum(["reading", "listening", "writing", "speaking", "course"])),
    }),
    unresolvedSenseCandidates: z.array(
      z.strictObject({
        senseId: nonEmpty,
        definitions: z.array(nonEmpty),
        members: z.array(nonEmpty),
        resolutionState: z.enum(["unresolved_candidate", "ai_suggested_unverified", "rejected"]),
      }),
    ),
    pronunciationEvidence: z.strictObject({
      status: z.enum(["verified_dictionary_ipa", "unavailable_not_invented"]),
      ipaUk: nonEmpty.nullable(),
      ipaUs: nonEmpty.nullable(),
      evidenceSource: nonEmpty.nullable(),
    }),
    aiAuthoredContent: z
      .strictObject({
        authoredBy: z.enum(["none_deterministic_only", "scripted_test_provider", "local_llm", "cloud_llm"]),
        humanReviewed: z.boolean(),
        academicMeaning: nonEmpty,
        contextDefinition: nonEmpty,
        academicRegister: z.enum([
          "formal_academic",
          "neutral_academic",
          "cautious_hedging",
          "spoken_idiomatic_caution",
        ]),
        collocations: z.array(nonEmpty).min(1).max(8),
        grammaticalPatterns: z.array(nonEmpty).min(1).max(6),
        naturalExamples: z.array(nonEmpty).min(1).max(4),
        frequentlyConfusedWords: z.array(
          z.strictObject({
            word: nonEmpty,
            distinction: nonEmpty,
          }),
        ),
        typicalLearnerErrors: z.array(nonEmpty).max(4),
        skillUsefulness: z.strictObject({
          writing: nonEmpty,
          speaking: nonEmpty,
          reading: nonEmpty,
          listening: nonEmpty,
        }),
      })
      .nullable(),
    educationalUsageSuggestions: z.array(nonEmpty),
    lifecycleState: resourceLifecycleState,
    provenanceNotice: nonEmpty,
  })
  .superRefine((note, ctx) => {
    if (
      note.pronunciationEvidence.status === "unavailable_not_invented" &&
      (note.pronunciationEvidence.ipaUk !== null || note.pronunciationEvidence.ipaUs !== null)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Pronunciation IPA must be null when verified evidence is unavailable",
      });
    }
    if (
      note.pronunciationEvidence.status === "verified_dictionary_ipa" &&
      !note.pronunciationEvidence.evidenceSource
    ) {
      ctx.addIssue({ code: "custom", message: "Verified IPA requires an explicit evidenceSource" });
    }
    if (note.aiAuthoredContent && note.aiAuthoredContent.authoredBy === "none_deterministic_only") {
      ctx.addIssue({
        code: "custom",
        message: "AI-authored block must be null for deterministic-only records",
      });
    }
  });
export type VocabularyEnrichmentNoteV1 = z.infer<typeof vocabularyEnrichmentNoteV1>;

/**
 * Examiner-based Writing & Speaking calibration dataset record (Phase 11C).
 * Enforces explicit separation between official criterion scores and overall band,
 * and blocks inferring criterion scores from overall bands.
 */
export const calibrationReferenceRecordV1 = z
  .strictObject({
    schemaVersion: z.literal(PHASE11C_CONTRACT_VERSION),
    recordId: nonEmpty,
    skill: z.enum(["writing", "speaking"]),
    module: z.enum(["Academic", "General Training", "Shared"]),
    taskId: nonEmpty,
    sourceDocument: nonEmpty,
    sourceProvenance: z.enum(["official_cambridge", "official_ielts_public", "official_idp_public", "none"]),
    officialOverallBand: z.number().min(0).max(9).nullable(),
    officialCriterionScores: z.record(z.string(), z.number().min(0).max(9)).nullable(),
    criterionScoresSource: z.enum(["explicit_official_examiner", "unavailable_never_inferred"]),
    hasExaminerCommentary: z.boolean(),
    transcriptionQuality: z.enum([
      "typeset_publisher_text",
      "embedded_ocr_unverified",
      "handwritten_ocr_unverified",
      "handwritten_untranscribed",
      "audio_missing",
    ]),
    originalVisualAvailability: z.enum([
      "not_applicable",
      "published_asset_verified",
      "commercial_pdf_page_only",
      "unavailable",
    ]),
    referenceEligibility: z.enum([
      "held_out_provisional_unverified_ocr",
      "held_out_provisional_earlier_criteria",
      "public_runtime_sample_excluded_from_holdout",
      "commentary_only_not_scorable",
      "accepted_verified_fixture",
    ]),
    holdoutStatus: z.enum(["held_out_benchmark", "runtime_public_sample", "not_applicable"]),
    allowRuntimeTutorRetrieval: z.boolean(),
    allowPromptOrTrainingUse: z.boolean(),
    localOnly: z.boolean(),
    limitations: z.array(nonEmpty).min(1),
  })
  .superRefine((r, ctx) => {
    if (r.criterionScoresSource === "unavailable_never_inferred" && r.officialCriterionScores !== null) {
      ctx.addIssue({
        code: "custom",
        message: "Criterion scores must be null when not explicitly provided by official examiner",
      });
    }
    if (
      r.holdoutStatus === "held_out_benchmark" &&
      (r.allowRuntimeTutorRetrieval || r.allowPromptOrTrainingUse)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Held-out calibration inputs must be excluded from retrieval, prompt examples, and training",
      });
    }
  });
export type CalibrationReferenceRecordV1 = z.infer<typeof calibrationReferenceRecordV1>;

/**
 * Non-mutating Educational Quality Correction Delta (Section 9).
 * Targets frozen phase10c-edu-v1 without modifying it in place.
 */
export const qualityDeltaEntryV1 = z.strictObject({
  canonicalResourceId: nonEmpty,
  skill: z.enum(["reading", "listening"]),
  issueCategory: z.enum([
    "excerpt_noise_or_truncation",
    "distractor_explanation_missing",
    "section_only_anchor_documented",
    "listening_timestamp_unsupported_documented",
    "terminology_or_grammar_polish",
    "answer_key_normalization_note",
  ]),
  severity: z.enum(["low", "medium", "high"]),
  preservesFrozenExcerptPosition: z.boolean(),
  preservesCorrectedOffsetPair: z.boolean(),
  inventsPrecision: z.literal(false),
  findingSummary: nonEmpty,
  proposedDeltaAction: nonEmpty,
  visibility: z.enum(["post_submission_only", "restricted_exam_key"]),
  localOnly: z.boolean(),
});
export type QualityDeltaEntryV1 = z.infer<typeof qualityDeltaEntryV1>;

export const educationalQualityDeltaPackageV1 = z.strictObject({
  schemaVersion: z.literal(PHASE11C_CONTRACT_VERSION),
  deltaVersion: nonEmpty,
  parentEducationPackageFingerprint: sha256Hex,
  parentOffsetsFingerprint: sha256Hex,
  catalogueVersion: sha256Hex,
  preservedReadingExactPositions: z.number().int().nonnegative(),
  preservedCorrectedOffsetPairs: z.number().int().nonnegative(),
  inventedListeningTimestamps: z.literal(0),
  totalAuditedNotes: z.number().int().nonnegative(),
  totalDeltaEntries: z.number().int().nonnegative(),
  entries: z.array(qualityDeltaEntryV1),
  deltaFingerprint: sha256Hex,
});
export type EducationalQualityDeltaPackageV1 = z.infer<typeof educationalQualityDeltaPackageV1>;
