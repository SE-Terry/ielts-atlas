import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertSafeChildPath,
  computePackageFingerprint,
  evaluateRecordPolicy,
  loadAndVerifyPackage,
} from "../../../scripts/phase10c1-publish";
import { type VisualV2, visualV2 } from "../../contracts/visual-v2";

const SHARED_FIXTURES_PATH = resolve(
  import.meta.dirname,
  "../../../tests/fixtures/visual_v2_shared_fixtures.json",
);
const PRIVATE_PACKAGE_ROOT = "/mnt/data/ielts-atlas/phase10c1/package";

type SharedFixtures = {
  positive: { name: string; record: VisualV2 }[];
  negative: { name: string; base: string; patch?: Record<string, unknown>; mutation?: string }[];
};

function applyMutation(record: Record<string, unknown>, mutation: string): Record<string, unknown> {
  const x = structuredClone(record) as {
    source: { dataset: string; classification: string; indicators: string[] };
    data: {
      panels: {
        series: {
          unit: string;
          axis: string;
          points: { period: string | null; value?: unknown }[];
        }[];
      }[];
    };
  };
  switch (mutation) {
    case "panel_1_wrong_unit":
      x.data.panels[1].series[0].unit = "kWh per person";
      break;
    case "panel_0_unknown_axis":
      x.data.panels[0].series[0].axis = "unknown";
      break;
    case "duplicate_point":
      x.data.panels[0].series[0].points[0].period = "2020";
      break;
    case "drop_second_panel":
      x.data.panels.pop();
      break;
    case "string_point_value":
      x.data.panels[0].series[0].points[0].value = "0";
      break;
    case "omit_point_value":
      delete x.data.panels[0].series[0].points[0].value;
      break;
    case "illustrative_add_indicator":
      x.source.indicators = ["FAKE.IND"];
      break;
    case "empirical_map":
      x.source.dataset = "world_bank_wdi";
      x.source.classification = "empirical";
      x.source.indicators = ["FAKE.IND"];
      break;
    default:
      throw new Error(`Unknown mutation: ${mutation}`);
  }
  return x as unknown as Record<string, unknown>;
}

describe("Phase 10C.1 VisualV2 cross-language parity", () => {
  const shared = JSON.parse(readFileSync(SHARED_FIXTURES_PATH, "utf8")) as SharedFixtures;
  const positives = new Map(shared.positive.map((p) => [p.name, p.record]));

  it("validates every shared positive fixture identically to Python", () => {
    for (const item of shared.positive) {
      const parsed = visualV2.parse(item.record);
      expect(parsed).toEqual(item.record);
    }
  });

  it("rejects every shared negative fixture identically to Python", () => {
    for (const item of shared.negative) {
      const base = positives.get(item.base);
      expect(base).toBeDefined();
      let candidate: Record<string, unknown> = structuredClone(base as Record<string, unknown>);
      if (item.patch) candidate = { ...candidate, ...structuredClone(item.patch) };
      if (item.mutation) candidate = applyMutation(candidate, item.mutation);
      expect(visualV2.safeParse(candidate).success, item.name).toBe(false);
    }
  });

  it("enforces external staging, local-only, cloud-denial, and EG.CFT.ACCS.ZS quarantine", () => {
    const mixed = visualV2.parse(positives.get("mixed_dual_unit_with_zero_and_null"));
    const quarantined = visualV2.parse(positives.get("quarantined_eg_cft_accs_zs_when_staged"));

    // Staged records are always withheld even if external grants exist
    const stagedDecision = evaluateRecordPolicy(mixed, {
      sourceCloudEligible: true,
      localApprovedPromptIds: new Set([mixed.promptId]),
      cloudImageApprovedPromptIds: new Set([mixed.promptId]),
      cloudStructuredApprovedPromptIds: new Set([mixed.promptId]),
    });
    expect(stagedDecision.runtimeStatus).toBe("withheld");
    expect(stagedDecision.effectiveLocalOnly).toBe(true);
    expect(stagedDecision.effectiveCloudImage).toBe(false);
    expect(stagedDecision.effectiveCloudStructured).toBe(false);

    // Positive package flags NEVER authorize access without external grant + live ai_source_policy
    const approvedInMetaOnly = visualV2.parse({
      ...mixed,
      policy: { processing: "approved", localOnly: false, cloudImage: true, cloudStructured: true },
    });
    const noGrant = evaluateRecordPolicy(approvedInMetaOnly, {
      sourceCloudEligible: false,
      localApprovedPromptIds: new Set(),
      cloudImageApprovedPromptIds: new Set(),
      cloudStructuredApprovedPromptIds: new Set(),
    });
    expect(noGrant.runtimeStatus).toBe("withheld");
    expect(noGrant.effectiveLocalOnly).toBe(true);
    expect(noGrant.effectiveCloudImage).toBe(false);
    expect(noGrant.effectiveCloudStructured).toBe(false);

    // Local grant without live ai_source_policy keeps cloud denied
    const localOnlyGrant = evaluateRecordPolicy(approvedInMetaOnly, {
      sourceCloudEligible: false,
      localApprovedPromptIds: new Set([mixed.promptId]),
      cloudImageApprovedPromptIds: new Set([mixed.promptId]),
      cloudStructuredApprovedPromptIds: new Set([mixed.promptId]),
    });
    expect(localOnlyGrant.runtimeStatus).toBe("eligible_local");
    expect(localOnlyGrant.effectiveLocalOnly).toBe(true);
    expect(localOnlyGrant.effectiveCloudImage).toBe(false);
    expect(localOnlyGrant.effectiveCloudStructured).toBe(false);

    // EG.CFT.ACCS.ZS remains quarantined regardless of grants
    const qDecision = evaluateRecordPolicy(quarantined, {
      sourceCloudEligible: true,
      localApprovedPromptIds: new Set([quarantined.promptId]),
      cloudImageApprovedPromptIds: new Set([quarantined.promptId]),
      cloudStructuredApprovedPromptIds: new Set([quarantined.promptId]),
    });
    expect(qDecision.runtimeStatus).toBe("withheld");
    expect(qDecision.quarantined).toBe(true);
    expect(qDecision.effectiveLocalOnly).toBe(true);
  });

  it("rejects path traversal and symlinks in package manifests", () => {
    const dir = mkdtempSync(join(tmpdir(), "p10c1-path-"));
    const outside = join(tmpdir(), `outside-${Date.now()}.json`);
    writeFileSync(outside, "{}");
    mkdirSync(join(dir, "sub"));
    symlinkSync(outside, join(dir, "link.json"));

    expect(() => assertSafeChildPath(dir, "../outside.json")).toThrow(/Unsafe/);
    expect(() => assertSafeChildPath(dir, "/etc/passwd")).toThrow(/Unsafe/);
    expect(() => assertSafeChildPath(dir, "sub/a.json")).toThrow(/Unsafe/);
    expect(() => assertSafeChildPath(dir, "link.json")).toThrow(/symlink/i);
  });

  it("computes Codex packageFingerprint deterministically regardless of input ordering", () => {
    const inputs = [
      { name: "b.json", bytes: 20, sha256: "b".repeat(64) },
      { name: "a.json", bytes: 10, sha256: "a".repeat(64) },
    ];
    const files = [
      { name: "validation.json", bytes: 300, sha256: "e".repeat(64) },
      { name: "records.json", bytes: 200, sha256: "d".repeat(64) },
      { name: "provenance.json", bytes: 100, sha256: "c".repeat(64) },
    ];
    const a = computePackageFingerprint({
      schemaVersion: "visual-recovery.v2",
      packageVersion: "phase10c1-visual-evidence-v1",
      catalogueVersion: "1".repeat(64),
      parentPackageFingerprint: "2".repeat(64),
      generatorCommit: "abc1234",
      inputs,
      files,
    });
    const b = computePackageFingerprint({
      schemaVersion: "visual-recovery.v2",
      packageVersion: "phase10c1-visual-evidence-v1",
      catalogueVersion: "1".repeat(64),
      parentPackageFingerprint: "2".repeat(64),
      generatorCommit: "abc1234",
      inputs: [...inputs].reverse(),
      files: [...files].reverse(),
    });
    expect(a).toBe(b);
  });

  it.skipIf(!existsSync(join(PRIVATE_PACKAGE_ROOT, "manifest.json")))(
    "validates all 1,014 serialized VisualV2 records and manifest fingerprint in TypeScript",
    () => {
      const { manifest, records, rederivedCounts } = loadAndVerifyPackage(PRIVATE_PACKAGE_ROOT);
      expect(manifest.schemaVersion).toBe("visual-recovery.v2");
      expect(records).toHaveLength(1014);
      expect(rederivedCounts.bySource).toEqual({
        world_bank_wdi: 914,
        gapminder: 48,
        atlas_illustrative: 52,
      });
      expect(rederivedCounts.dualUnitMixed).toBe(80);
      expect(rederivedCounts.quarantinedCount).toBe(9);
      expect(rederivedCounts.byPolicy).toEqual({ staged: 1014 });
    },
  );
});
