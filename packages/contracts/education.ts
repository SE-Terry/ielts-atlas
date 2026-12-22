/**
 * Phase 10C: Educational Intelligence, Grounded Explanations, Visual Metadata,
 * Personalized Remediation, Speaking Coaching, and Calibration Contracts (v1).
 *
 * Designed to align directly with Phase 10B's `@atlas/contracts/ai` (VisualV1,
 * ReferenceV1, PassageV1, AuthorityV1) and Phase 10A's tutor/examiner layer.
 * Never embeds commercial textbook passages, copyrighted answer keys, or
 * held-out benchmark scripts in source or synthetic fixtures.
 */
import { z } from "zod";

export const EDUCATION_CONTRACT_VERSION = "10c.v1" as const;

const label = z.string().trim().min(1).max(120);
const labels = z.array(label).max(80);
const sha256Hex = z.string().regex(/^[a-f0-9]{64}$/);

export const educationalSkill = z.enum([
  "reading",
  "listening",
  "writing",
  "speaking",
  "grammar",
  "vocabulary",
  "pronunciation",
  "cross_skill",
]);

export const academicRelevance = z.enum(["academic_specific", "shared_ielts", "general_foundation"]);

export const sourceEligibility = z.enum([
  "cloud_eligible_public",
  "atlas_original_policy_gated",
  "local_only_commercial",
  "local_only_personal",
  "held_out_benchmark_only",
]);

export const examAnswerVisibility = z.enum([
  "always_visible",
  "post_submission_only",
  "restricted_exam_key",
  "held_out_never_runtime",
]);

export const difficultyEstimate = z.enum([
  "foundation",
  "developing",
  "intermediate",
  "upper_intermediate",
  "advanced",
]);

export const audioTimestampProvenance = z.enum([
  "unavailable",
  "software_aligned_unverified",
  "human_verified",
]);

export const sourceEvidenceRef = z.strictObject({
  sourceId: z.string().trim().min(1).max(120),
  recordId: z.string().trim().min(1).max(160),
  paperId: z.string().trim().min(1).max(160).nullable(),
  sectionId: z.string().trim().min(1).max(160).nullable(),
  blockId: z.string().trim().min(1).max(160).nullable(),
  itemNumber: z.number().int().positive().nullable(),
  locator: z.string().trim().min(1).max(200),
  excerpt: z.string().trim().max(800).nullable(),
  provenanceNote: z.string().trim().min(1).max(400),
});

export const passagePosition = z.strictObject({
  paragraphIndex: z.number().int().min(0).nullable(),
  paragraphLabel: z.string().trim().max(40).nullable(),
  sentenceIndex: z.number().int().min(0).nullable(),
  charStart: z.number().int().min(0).nullable(),
  charEnd: z.number().int().min(0).nullable(),
  verificationMethod: z.enum([
    "exact_substring_match",
    "lexical_paraphrase_alignment",
    "section_level_only",
    "absent_not_given",
  ]),
});

export const transcriptPosition = z.strictObject({
  partNumber: z.number().int().min(1).max(4).nullable(),
  segmentIndex: z.number().int().min(0).nullable(),
  charStart: z.number().int().min(0).nullable(),
  charEnd: z.number().int().min(0).nullable(),
  speakerLabel: z.string().trim().max(80).nullable(),
  verificationMethod: z.enum([
    "exact_transcript_match",
    "lexical_transcript_alignment",
    "section_level_only",
  ]),
});

export const audioTimestamp = z.strictObject({
  startMs: z.number().int().min(0),
  endMs: z.number().int().min(0),
  provenance: audioTimestampProvenance,
  note: z.string().trim().max(300),
});

/**
 * Core Phase 10C educational evidence unit consumed by Codex's retrieval index
 * and Claude's tutor/remediation flows.
 */
export const educationalEvidenceV1 = z.strictObject({
  v: z.literal(1),
  contractVersion: z.literal(EDUCATION_CONTRACT_VERSION),
  canonicalResourceId: z.string().trim().min(1).max(180),
  resourceVersion: z.string().trim().min(1).max(120),
  skill: educationalSkill,
  module: z.literal("Academic"),
  academicRelevance,
  questionType: z.string().trim().min(1).max(120),
  learningObjective: z.string().trim().min(1).max(400),
  explanation: z.string().trim().min(1).max(4000),
  whyWrongAlternatives: z.array(z.string().trim().min(1).max(500)).max(8),
  paraphrases: z.array(z.string().trim().min(1).max(300)).max(8),
  strategy: z.string().trim().min(1).max(600),
  sourceEvidenceRef,
  passagePosition: passagePosition.nullable(),
  transcriptPosition: transcriptPosition.nullable(),
  audioTimestamp: audioTimestamp.nullable(),
  correctAnswer: z.string().trim().max(300).nullable(),
  acceptedAlternatives: z.array(z.string().trim().min(1).max(200)).max(20),
  commonError: z.string().trim().min(1).max(600),
  remediationRecommendation: z.string().trim().min(1).max(600),
  remediationPatternIds: z.array(z.string().trim().min(1).max(120)).max(8),
  followUpResourceIds: z.array(z.string().trim().min(1).max(180)).max(10),
  difficultyEstimate: difficultyEstimate.nullable(),
  sourceEligibility,
  localOnly: z.boolean(),
  examAnswerVisibility,
  certificationCategory: z.string().trim().min(1).max(120).nullable(),
  distractorCue: z.string().trim().max(400).nullable(),
  selfCorrectionCue: z.string().trim().max(400).nullable(),
  spellingOrNumberTrap: z.string().trim().max(300).nullable(),
  wordLimitRequirement: z.string().trim().max(120).nullable(),
  humanVerified: z.boolean(),
  verificationMethod: z.string().trim().min(1).max(200),
});
export type EducationalEvidenceV1 = z.infer<typeof educationalEvidenceV1>;

/**
 * Exact Codex Phase 10B VisualV1 shape for seamless cross-branch validation.
 * The zero digest ("0".repeat(64)) is permitted only for synthetic fixtures.
 */
export const visualV1 = z.strictObject({
  v: z.literal(1),
  promptId: label,
  version: label,
  sha256: sha256Hex,
  verifiedBy: label,
  origin: z.literal("atlas-academic"),
  data: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.enum(["line", "bar", "pie", "table", "mixed"]),
      units: label,
      scale: label,
      periods: labels,
      values: z
        .array(z.tuple([label, label, z.number()]))
        .min(1)
        .max(150),
    }),
    z.strictObject({
      kind: z.literal("map"),
      periods: labels,
      relationships: z
        .array(z.tuple([label, label, label]))
        .min(1)
        .max(60),
    }),
    z.strictObject({
      kind: z.literal("process"),
      stages: labels.min(2),
      direction: label,
    }),
  ]),
});
export type VisualV1 = z.infer<typeof visualV1>;

/**
 * Extended Phase 10C Task 1 visual grounding record wrapping Codex's exact VisualV1.
 * Supplies classification only; Codex's policy determines cloud routing.
 */
export const visualGroundingRecordV1 = z.strictObject({
  v: z.literal(1),
  visualV1,
  title: label,
  authoringProvenance: z.literal("atlas_original_deterministic_renderer"),
  sourceFile: z.string().trim().min(1).max(200),
  assetRelPath: z.string().trim().min(1).max(200),
  imageWidthPx: z.number().int().positive(),
  imageHeightPx: z.number().int().positive(),
  checksumVerifiedAgainstDisk: z.boolean(),
  categories: labels,
  significantFeatures: z.array(z.string().trim().min(1).max(300)).min(2).max(12),
  sourceEligibility,
  localOnlyByCurrentPolicy: z.boolean(),
  cloudRoutingNote: z.string().trim().min(1).max(300),
});
export type VisualGroundingRecordV1 = z.infer<typeof visualGroundingRecordV1>;

export const remediationThresholdV1 = z.strictObject({
  preliminaryMinOccurrences: z.number().int().min(1),
  persistentMinOccurrences: z.number().int().min(2),
  distinctSessionsRequired: z.number().int().min(2),
  allowSingleUnverifiedAiCommentDiagnosis: z.literal(false),
  signalSources: z.array(z.string().trim().min(1).max(120)).min(1).max(8),
});

export const remediationPatternV1 = z.strictObject({
  v: z.literal(1),
  weaknessId: z.string().trim().min(1).max(120),
  skill: educationalSkill,
  title: z.string().trim().min(1).max(180),
  evidenceRequired: z.string().trim().min(1).max(600),
  thresholds: remediationThresholdV1,
  educationalExplanation: z.string().trim().min(1).max(1500),
  recommendedActivities: z.array(z.string().trim().min(1).max(300)).min(1).max(8),
  targetedPracticeTypes: z.array(z.string().trim().min(1).max(120)).min(1).max(8),
  existingResourceRefs: z
    .array(
      z.strictObject({
        kind: z.enum([
          "course_lesson",
          "textbook_unit",
          "textbook_exercise",
          "practice_pool",
          "language_note",
          "vocabulary_explorer",
        ]),
        id: z.string().trim().min(1).max(180),
        title: z.string().trim().min(1).max(200),
        localOnly: z.boolean(),
      }),
    )
    .min(1)
    .max(12),
  measurableFollowUp: z.string().trim().min(1).max(500),
  learnerPresentationOwner: z.literal("claude_phase10a"),
});
export type RemediationPatternV1 = z.infer<typeof remediationPatternV1>;

export const speakingCoachingMode = z.enum([
  "guided_coaching",
  "ordinary_mock_interview",
  "strict_exam_certified",
]);

export const speakingCoachingResourceV1 = z.strictObject({
  v: z.literal(1),
  id: z.string().trim().min(1).max(160),
  mode: speakingCoachingMode,
  part: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal("all")]),
  criteriaFocus: z
    .array(z.enum(["fluency_coherence", "lexical_resource", "grammatical_range_accuracy", "pronunciation"]))
    .min(1),
  title: z.string().trim().min(1).max(200),
  provenance: z.literal("atlas_original_coaching"),
  coachingGuidance: z.string().trim().min(1).max(2000),
  followUpFrame: z.array(z.string().trim().min(1).max(300)).min(1).max(8),
  antiMemorizationNote: z.string().trim().min(1).max(400),
  pronunciationTranscriptLimitNotice: z.string().trim().min(1).max(400),
  sourceEligibility: z.literal("atlas_original_policy_gated"),
  localOnly: z.boolean(),
  examAnswerVisibility: z.literal("always_visible"),
});
export type SpeakingCoachingResourceV1 = z.infer<typeof speakingCoachingResourceV1>;

export const calibrationRecordV1 = z.strictObject({
  v: z.literal(1),
  recordId: z.string().trim().min(1).max(160),
  source: z.string().trim().min(1).max(120),
  skill: z.enum(["writing", "speaking"]),
  module: z.enum(["Academic", "General Training"]).nullable(),
  task: z.enum(["task1", "task2"]).nullable(),
  overallBand: z.number().min(0).max(9).nullable(),
  hasCriterionScores: z.boolean(),
  completeness: z.enum([
    "complete_candidate_response",
    "partial_candidate_response",
    "examiner_commentary_only",
  ]),
  hasExaminerCommentary: z.boolean(),
  textOrigin: z.enum([
    "typeset_publisher_text",
    "embedded_ocr_layer",
    "ocr_handwritten_scan",
    "dual_gemini_handwritten_transcription",
    "handwritten_untranscribed",
  ]),
  manuallyVerified: z.boolean(),
  distinctLearnerScript: z.boolean(),
  evaluationSplit: z.enum(["held_out_benchmark", "runtime_public_sample"]),
  allowRuntimeTutorRetrieval: z.boolean(),
  localOnly: z.boolean(),
  markingStandard: z.string().trim().min(1).max(160),
  limitations: z.array(z.string().trim().min(1).max(300)),
});
export type CalibrationRecordV1 = z.infer<typeof calibrationRecordV1>;

/**
 * Representative synthetic fixtures for Phase 10A (Claude) and Phase 10B (Codex).
 * Contains zero restricted commercial text and uses the zero digest for synthetic VisualV1.
 */
export const syntheticEducationFixturesV1 = {
  readingExplanation: {
    v: 1,
    contractVersion: EDUCATION_CONTRACT_VERSION,
    canonicalResourceId: "synthetic-reading-tfng-q1",
    resourceVersion: "synthetic-v1",
    skill: "reading",
    module: "Academic",
    academicRelevance: "academic_specific",
    questionType: "True/False/Not Given",
    learningObjective:
      "Distinguish direct contradiction (FALSE) from absent comparative information (NOT GIVEN).",
    explanation:
      "The synthetic passage reports that coastal mangroves absorb carbon faster per hectare than temperate forests, without stating whether mangrove funding exceeded forest funding. Because the funding comparison is absent rather than contradicted, the answer is NOT GIVEN.",
    whyWrongAlternatives: [
      "TRUE is unsupported because the passage mentions ecological carbon rates, not government funding totals.",
      "FALSE requires a direct contradiction in the text; silence on funding does not contradict the claim.",
    ],
    paraphrases: ["absorb carbon faster <-> higher sequestration rate"],
    strategy:
      "Verify every qualifier and comparison in the statement against the passage; treat missing comparisons as NOT GIVEN.",
    sourceEvidenceRef: {
      sourceId: "atlas-synthetic",
      recordId: "synthetic-reading-tfng-q1",
      paperId: "synthetic-reading-paper-1",
      sectionId: "synthetic-reading-s1",
      blockId: "synthetic-reading-s1-b1",
      itemNumber: 1,
      locator: "paragraph 2, sentence 1",
      excerpt: "Coastal mangroves sequester carbon at a higher rate per hectare than temperate woodlands.",
      provenanceNote: "Synthetic Phase 10C integration fixture; not from any exam paper.",
    },
    passagePosition: {
      paragraphIndex: 1,
      paragraphLabel: "B",
      sentenceIndex: 0,
      charStart: 0,
      charEnd: 88,
      verificationMethod: "absent_not_given",
    },
    transcriptPosition: null,
    audioTimestamp: null,
    correctAnswer: "NOT GIVEN",
    acceptedAlternatives: ["NG"],
    commonError: "Choosing FALSE whenever a statement introduces an unmentioned comparison.",
    remediationRecommendation:
      "Practice distinguishing contradictory qualifiers from unstated claims in TFNG drills.",
    remediationPatternIds: ["reading-tfng-false-vs-ng"],
    followUpResourceIds: ["atlas-language-reading-tfng-qualifiers-v1"],
    difficultyEstimate: "intermediate",
    sourceEligibility: "atlas_original_policy_gated",
    localOnly: true,
    examAnswerVisibility: "post_submission_only",
    certificationCategory: "synthetic_fixture",
    distractorCue:
      "Shared topic words ('mangroves', 'temperate forests') without the stated funding comparison.",
    selfCorrectionCue: null,
    spellingOrNumberTrap: null,
    wordLimitRequirement: null,
    humanVerified: true,
    verificationMethod: "synthetic_contract_fixture",
  } satisfies EducationalEvidenceV1,

  listeningExplanation: {
    v: 1,
    contractVersion: EDUCATION_CONTRACT_VERSION,
    canonicalResourceId: "synthetic-listening-distractor-q4",
    resourceVersion: "synthetic-v1",
    skill: "listening",
    module: "Academic",
    academicRelevance: "shared_ielts",
    questionType: "Note completion",
    learningObjective: "Track speaker self-corrections and respect ONE WORD AND/OR A NUMBER limits.",
    explanation:
      "The speaker initially says the workshop meets on Tuesday before correcting themselves with 'actually, we moved it to Thursday'. The final confirmed answer is Thursday.",
    whyWrongAlternatives: ["Tuesday is an intentional distractor immediately retracted by the speaker."],
    paraphrases: ["weekly session <-> workshop"],
    strategy:
      "Keep listening past the first matching noun for pivot cues such as 'actually', 'sorry', or 'moved to'.",
    sourceEvidenceRef: {
      sourceId: "atlas-synthetic",
      recordId: "synthetic-listening-distractor-q4",
      paperId: "synthetic-listening-paper-1",
      sectionId: "synthetic-listening-s1",
      blockId: "synthetic-listening-s1-b1",
      itemNumber: 4,
      locator: "part 1, segment 6",
      excerpt: "We used to hold the workshop on Tuesday—actually, sorry, we moved it to Thursday this term.",
      provenanceNote: "Synthetic Phase 10C integration fixture; no audio timestamp invented.",
    },
    passagePosition: null,
    transcriptPosition: {
      partNumber: 1,
      segmentIndex: 6,
      charStart: 0,
      charEnd: 92,
      speakerLabel: "Coordinator",
      verificationMethod: "exact_transcript_match",
    },
    audioTimestamp: null,
    correctAnswer: "Thursday",
    acceptedAlternatives: ["THURSDAY"],
    commonError: "Writing the first day mentioned ('Tuesday') and ignoring the self-correction.",
    remediationRecommendation:
      "Complete distractor & self-correction listening drills and review signposting cues.",
    remediationPatternIds: ["listening-distractor-self-correction"],
    followUpResourceIds: ["atlas-language-listening-distractors-v1"],
    difficultyEstimate: "developing",
    sourceEligibility: "atlas_original_policy_gated",
    localOnly: true,
    examAnswerVisibility: "post_submission_only",
    certificationCategory: "synthetic_fixture",
    distractorCue: "Initial schedule mention ('Tuesday') before pivot.",
    selfCorrectionCue: "actually, sorry, we moved it to Thursday",
    spellingOrNumberTrap: "Exact weekday spelling required; no abbreviation.",
    wordLimitRequirement: "ONE WORD AND/OR A NUMBER",
    humanVerified: true,
    verificationMethod: "synthetic_contract_fixture",
  } satisfies EducationalEvidenceV1,

  visualGrounding: {
    v: 1,
    visualV1: {
      v: 1,
      promptId: "synthetic-atlas-map-v1",
      version: "synthetic-v1",
      sha256: "0".repeat(64),
      verifiedBy: "fixture",
      origin: "atlas-academic",
      data: {
        kind: "map",
        periods: ["1995", "2025"],
        relationships: [
          ["Cargo pier (1995)", "replaced_by", "Passenger ferry terminal (2025)"],
          ["South meadow (1995)", "converted_to", "Public coastal park (2025)"],
        ],
      },
    },
    title: "Synthetic Harbour Redevelopment Plan",
    authoringProvenance: "atlas_original_deterministic_renderer",
    sourceFile: "synthetic/fixture.py",
    assetRelPath: "00/synthetic.png",
    imageWidthPx: 1440,
    imageHeightPx: 880,
    checksumVerifiedAgainstDisk: false,
    categories: ["Harbour facilities", "Public recreation"],
    significantFeatures: [
      "Industrial cargo uses in 1995 shifted to passenger and leisure uses by 2025.",
      "The southern green space was retained and formalised as a public park.",
    ],
    sourceEligibility: "atlas_original_policy_gated",
    localOnlyByCurrentPolicy: true,
    cloudRoutingNote: "Synthetic zero-digest fixture; never authorizes real image routing.",
  } satisfies VisualGroundingRecordV1,

  remediationPattern: {
    v: 1,
    weaknessId: "reading-tfng-false-vs-ng",
    skill: "reading",
    title: "Confusing FALSE/NO with NOT GIVEN",
    evidenceRequired:
      "At least 3 missed TFNG or YNNG items where FALSE/NO and NOT GIVEN were swapped across 2 or more completed Reading sessions.",
    thresholds: {
      preliminaryMinOccurrences: 2,
      persistentMinOccurrences: 3,
      distinctSessionsRequired: 2,
      allowSingleUnverifiedAiCommentDiagnosis: false,
      signalSources: ["scored_reading_practice", "scored_textbook_exercise", "mock_exam_result"],
    },
    educationalExplanation:
      "FALSE/NO means the passage directly contradicts the statement (often via scope qualifiers like 'only', 'all', or opposite trend direction). NOT GIVEN means the passage does not contain enough information to confirm or deny the claim.",
    recommendedActivities: [
      "Underline qualifier words in the question statement before checking the passage.",
      "Write a one-line contradiction test: if you cannot quote the opposing fact, select NOT GIVEN.",
    ],
    targetedPracticeTypes: ["TFNG", "YNNG"],
    existingResourceRefs: [
      {
        kind: "language_note",
        id: "atlas-language-reading-tfng-qualifiers-v1",
        title: "Qualifier Traps in TRUE/FALSE/NOT GIVEN & YES/NO/NOT GIVEN",
        localOnly: true,
      },
    ],
    measurableFollowUp:
      "Achieve >= 80% accuracy on the next 10 TFNG/YNNG questions across two timed passages.",
    learnerPresentationOwner: "claude_phase10a",
  } satisfies RemediationPatternV1,
};
