import { expect, it } from "vitest";
import {
  educationalQualityDeltaPackageV1,
  visualActivationPackageManifestV1,
  visualSourceApprovalManifestV1,
  vocabularyEnrichmentNoteV1,
} from "../../contracts/phase11c";
import { type CalibrationCase, evaluate } from "../calibration";
import { academicAiDraftSchema, validateAcademicEnrichment } from "../enrichment-academic";

const SHA_A = "a".repeat(64);
const SHA_B = "b".repeat(64);

it("computes extended writing calibration agreement and Task 1 visual factual accuracy without inferring criteria", () => {
  const cases: { reference: CalibrationCase; reviews: Parameters<typeof evaluate>[0][number]["reviews"] }[] =
    [
      {
        reference: { task: "writing1", kind: "complete", heldOut: true, records: ["h1"], overall: 7.0 },
        reviews: [
          { provider: "local", band: 6.5, claimsVerified: 3, claimsContradicted: 1, claimsUnverifiable: 1 },
          { provider: "gemini", band: 7.0, claimsVerified: 4, claimsContradicted: 0, claimsUnverifiable: 0 },
        ],
      },
      {
        reference: { task: "writing2", kind: "complete", heldOut: true, records: ["h2"], overall: 8.0 },
        reviews: [
          { provider: "local", band: 7.0 },
          { provider: "gemini", band: 7.5 },
        ],
      },
    ];

  const out = evaluate(cases);
  expect(out.agreement).toMatchObject({
    paired: 2,
    meanGap: 0.5,
    exact: 0,
    within05: 2,
    within10: 2,
    severe: 0,
  });
  expect(out.providers.local.overall).toMatchObject({
    n: 2,
    mae: 0.75,
    bias: -0.75,
    exact: 0,
    within05: 0.5,
    within10: 1,
  });
  // Never infers criterion scores when reference.criteria is absent
  expect(out.providers.local.criteria).toEqual({});
  expect(out.providers.local.visualFactualAccuracy).toEqual({
    claimsChecked: 5,
    claimsVerified: 3,
    claimsContradicted: 1,
    claimsUnverifiable: 1,
    verificationRate: 0.6,
  });
});

it("enforces Academic vocabulary fact/AI separation and forbids fabricated pronunciations", () => {
  const entry = {
    id: "v-1",
    word: "mitigate",
    base_word: "mitigate",
    level: "C1",
    guideword: "REDUCE HARM",
    part_of_speech: "verb",
    topics: ["environment"],
    status: "multiple_candidates",
  };
  const candidates = [
    { sense: "oewn-1", definitions: ["make less severe"], examples: [], members: ["mitigate", "alleviate"] },
    { sense: "oewn-2", definitions: ["lessen offense"], examples: [], members: ["mitigate", "extenuate"] },
  ];

  const draft = academicAiDraftSchema.parse({
    chosenSense: "oewn-not-shown",
    confidence: 0.9,
    partOfSpeech: "verb",
    academicMeaning: "Reduce harm or severity.",
    contextDefinition: "Used in Academic policy essays.",
    academicRegister: "formal_academic",
    collocations: ["mitigate risks"],
    wordFamily: ["mitigate", "mitigation"],
    grammaticalPatterns: ["mitigate + noun"],
    naturalExamples: ["Unrelated sentence without target word.", "Wetlands mitigate flood risk."],
    frequentlyConfusedWords: [{ word: "militate", distinction: "Different verb meaning work against." }],
    typicalLearnerErrors: ["Using 'mitigate against' instead of 'mitigate'."],
    skillUsefulness: {
      writing: "Task 2 solutions",
      speaking: "Part 3 policy",
      reading: "Paraphrase recognition",
      listening: "Part 4 lectures",
    },
  });

  const validated = validateAcademicEnrichment(entry, candidates, draft);
  expect(validated.status).toBe("needs_review");
  expect(validated.chosenSense).toBeNull();
  expect(validated.aiAuthoredExamples).toEqual(["Wetlands mitigate flood risk."]);
  expect(validated.unresolvedSenseCandidates).toHaveLength(2);
  expect(validated.pronunciationEvidence).toEqual({
    status: "unavailable_not_invented",
    ipaUk: null,
    ipaUs: null,
    evidenceSource: null,
  });

  // Contract rejects IPA values when status is unavailable_not_invented
  expect(
    vocabularyEnrichmentNoteV1.safeParse({
      schemaVersion: "11c.v1",
      entryId: "v-1",
      word: "mitigate",
      baseWord: "mitigate",
      cefrLevel: "C1",
      blacktimStatus: "multiple_candidates",
      academicPriorityScore: 95,
      academicPriorityReasons: ["core_academic"],
      verifiedLexicalFacts: {
        source: "blacktim_and_open_english_wordnet",
        partOfSpeech: "verb",
        guideword: "REDUCE HARM",
        topics: ["environment"],
        verifiedWordnetSenseId: null,
        verifiedWordnetDefinitions: [],
        verifiedWordnetSynonyms: [],
        verifiedWordFamilyMembers: ["mitigate"],
        academicCorpusOccurrences: 12,
        academicSkillSources: ["reading", "writing"],
      },
      unresolvedSenseCandidates: [],
      pronunciationEvidence: {
        status: "unavailable_not_invented",
        ipaUk: "/ˈmɪt.ɪ.ɡeɪt/",
        ipaUs: null,
        evidenceSource: null,
      },
      aiAuthoredContent: null,
      educationalUsageSuggestions: [],
      lifecycleState: "staged",
      provenanceNotice: "Deterministic baseline.",
    }).success,
  ).toBe(false);
});

it("enforces Phase 11C visual quarantine and cloud prohibitions in contracts", () => {
  const baseGroup = {
    schemaVersion: "11c.v1" as const,
    group: "D" as const,
    groupName: "Disputed Quarantined",
    dataset: "world_bank_wdi" as const,
    classification: "empirical" as const,
    recordCount: 9,
    dualUnitMixedCount: 0,
    panelCount: 9,
    observationPointCount: 129,
    maxDataPayloadBytes: 900,
    exceedsRuntimeLimitCount: 0,
    quarantined: true,
    lifecycleStates: ["acquired", "quarantined"] as const,
    requestedLocalProcessing: false,
    ownerApprovedLocalProcessing: false,
    ownerApprovedCloudImage: false,
    ownerApprovedCloudStructured: false,
    cloudTransferPermitted: false,
    sourcePackageFingerprint: SHA_A,
    groupRecordsSha256: SHA_B,
    attributionRequirements: ["Conflicting CC BY-4.0 vs CC BY-NC 3.0 IGO"],
    licensingNotes: ["Quarantined"],
    approvalBlockers: ["Conflicting license"],
    promptIdSample: ["p1"],
  };

  expect(visualSourceApprovalManifestV1.safeParse(baseGroup).success).toBe(true);
  // Group D cannot request local processing
  expect(
    visualSourceApprovalManifestV1.safeParse({ ...baseGroup, requestedLocalProcessing: true }).success,
  ).toBe(false);
  // WDI empirical cannot permit cloud transfer
  expect(
    visualSourceApprovalManifestV1.safeParse({
      ...baseGroup,
      group: "B",
      quarantined: false,
      requestedLocalProcessing: true,
      cloudTransferPermitted: true,
    }).success,
  ).toBe(false);

  // Quality delta contract forbids invented Listening timestamps
  expect(
    educationalQualityDeltaPackageV1.safeParse({
      schemaVersion: "11c.v1",
      deltaVersion: "phase11c-edu-quality-delta-v1",
      parentEducationPackageFingerprint: SHA_A,
      parentOffsetsFingerprint: SHA_B,
      catalogueVersion: SHA_A,
      preservedReadingExactPositions: 149,
      preservedCorrectedOffsetPairs: 42,
      inventedListeningTimestamps: 1,
      totalAuditedNotes: 979,
      totalDeltaEntries: 0,
      entries: [],
      deltaFingerprint: SHA_B,
    }).success,
  ).toBe(false);

  // Visual activation manifest contract forbids flattened dual-unit charts
  expect(
    visualActivationPackageManifestV1.safeParse({
      schemaVersion: "11c.v1",
      packageVersion: "test",
      catalogueVersion: SHA_A,
      sourcePackageRoot: "/mnt/data/ielts-atlas/phase10c1/package",
      sourcePackageFingerprint: SHA_A,
      productionVisualV1Count: 43,
      totalRecoveredV2: 1014,
      stagedNonQuarantinedV2: 1005,
      quarantinedV2: 9,
      dualUnitMixedVerified: 80,
      flattenedDualUnitCount: 1,
      runtimePayloadLimitBytes: 6000,
      overRuntimePayloadLimitCount: 0,
      productionActivatedCount: 0,
      groups: [baseGroup, baseGroup, baseGroup, baseGroup],
      packageFingerprint: SHA_B,
    }).success,
  ).toBe(false);
});
