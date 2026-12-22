import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  calibrationRecordV1,
  educationalEvidenceV1,
  remediationPatternV1,
  speakingCoachingResourceV1,
  syntheticEducationFixturesV1,
  visualGroundingRecordV1,
  visualV1,
} from "../../contracts/education";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");

describe("Phase 10C educational evidence contracts and fixtures", () => {
  it("validates all synthetic integration fixtures cleanly", () => {
    expect(educationalEvidenceV1.parse(syntheticEducationFixturesV1.readingExplanation).correctAnswer).toBe(
      "NOT GIVEN",
    );
    expect(
      educationalEvidenceV1.parse(syntheticEducationFixturesV1.listeningExplanation).audioTimestamp,
    ).toBeNull();
    expect(visualGroundingRecordV1.parse(syntheticEducationFixturesV1.visualGrounding).visualV1.sha256).toBe(
      "0".repeat(64),
    );
    expect(
      remediationPatternV1.parse(syntheticEducationFixturesV1.remediationPattern).thresholds
        .allowSingleUnverifiedAiCommentDiagnosis,
    ).toBe(false);
  });

  it("enforces strict VisualV1 compatibility on all 43 published Atlas Task 1 visuals", () => {
    const reportPath = resolve(REPO_ROOT, "reports/phase10c-writing-visual-grounding.json");
    if (!existsSync(reportPath)) return;
    const report = JSON.parse(readFileSync(reportPath, "utf8")) as {
      summary: { atlasAcademicVerified: number; rejectedExercisesRevived: number };
      visualV1Records: unknown[];
    };
    expect(report.summary.atlasAcademicVerified).toBe(43);
    expect(report.summary.rejectedExercisesRevived).toBe(0);
    expect(report.visualV1Records).toHaveLength(43);
    for (const raw of report.visualV1Records) {
      const parsed = visualV1.parse(raw);
      expect(parsed.origin).toBe("atlas-academic");
      expect(parsed.sha256).not.toBe("0".repeat(64));
      if (parsed.data.kind === "map") {
        expect(parsed.data.relationships.length).toBeGreaterThanOrEqual(4);
      } else if (parsed.data.kind === "process") {
        expect(parsed.data.stages.length).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it("validates calibration inventory metadata and held-out isolation", () => {
    const reportPath = resolve(REPO_ROOT, "reports/phase10c-calibration-inventory.json");
    if (!existsSync(reportPath)) return;
    const rawText = readFileSync(reportPath, "utf8");
    expect(rawText).not.toContain('"essay"');
    expect(rawText).not.toContain('"examinerComment"');
    const report = JSON.parse(rawText) as {
      summary: { speakingCalibrationSamples: number; cambridge20ReportedSetCount: number };
      records: unknown[];
    };
    expect(report.summary.speakingCalibrationSamples).toBe(0);
    expect(report.summary.cambridge20ReportedSetCount).toBe(20);
    for (const r of report.records) {
      const parsed = calibrationRecordV1.parse(r);
      if (parsed.evaluationSplit === "held_out_benchmark") {
        expect(parsed.allowRuntimeTutorRetrieval).toBe(false);
      }
    }
  });

  it("enforces speaking pronunciation boundary notice in schema", () => {
    const valid = speakingCoachingResourceV1.parse({
      v: 1,
      id: "demo-speaking-coach",
      mode: "guided_coaching",
      part: 2,
      criteriaFocus: ["fluency_coherence", "pronunciation"],
      title: "Demo Part 2 Narrative Coaching",
      provenance: "atlas_original_coaching",
      coachingGuidance: "Organise into setting, sequence, reaction, and impact.",
      followUpFrame: ["Add one detail about what surprised you most."],
      antiMemorizationNote: "Avoid scripted monologues.",
      pronunciationTranscriptLimitNotice: "Pronunciation cannot be scored from written transcripts alone.",
      sourceEligibility: "atlas_original_policy_gated",
      localOnly: true,
      examAnswerVisibility: "always_visible",
    });
    expect(valid.mode).toBe("guided_coaching");
  });
});
