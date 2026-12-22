/**
 * Phase 10C.1 Structured Task 1 Visual Evidence Validator & Isolated Publisher.
 *
 * Dry-run by default (--apply required for writes when an external approval grant
 * and Phase 10B/10D `ai_visual_evidence` table exist). Never grants cloud eligibility,
 * never modifies `knowledge_chunks`, canonical prompts, visual assets, or catalogue
 * version, and enforces staging/quarantine policy strictly outside package metadata.
 *
 * Usage:
 *   DATABASE_URL=postgresql://atlas_p7:<pass>@127.0.0.1:55491/atlas_phase10c1 \
 *   ASSET_ROOT=/mnt/data/ielts-atlas/release911/knowledge/assets \
 *   PHASE10C1_PACKAGE_ROOT=/mnt/data/ielts-atlas/phase10c1/package \
 *     node --import tsx scripts/phase10c1-publish.ts [--apply] [--pin-fingerprint <sha256>] [--report-out <path>]
 */
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { type VisualV2, visualV2 } from "../packages/contracts/visual-v2";

export const EXPECTED_SCHEMA_VERSION = "visual-recovery.v2";
export const QUARANTINED_INDICATORS = new Set(["EG.CFT.ACCS.ZS"]);

const artifactEntrySchema = z.strictObject({
  name: z
    .string()
    .min(1)
    .max(180)
    .refine((s) => s.trim() === s),
  bytes: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});

export const manifestSchema = z.strictObject({
  schemaVersion: z.literal(EXPECTED_SCHEMA_VERSION),
  packageVersion: z.string().min(1).max(180),
  catalogueVersion: z.string().regex(/^[0-9a-f]{64}$/),
  parentPackageFingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  generatorCommit: z.string().min(1).max(180),
  builtAtUtc: z.string().min(1).max(180),
  counts: z.record(z.string(), z.unknown()),
  inputs: z.array(artifactEntrySchema).min(1),
  files: z.array(artifactEntrySchema).min(1),
  packageFingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  publicationCommand: z.string().min(1),
  rollbackCommand: z.string().min(1),
});

export type ManifestV2 = z.infer<typeof manifestSchema>;
export type ArtifactEntry = z.infer<typeof artifactEntrySchema>;

export function sha256Hex(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * Exact Codex visual-recovery.v2 packageFingerprint algorithm:
 * SHA-256 of UTF-8 LF-joined lines without final LF.
 */
export function computePackageFingerprint(manifest: {
  schemaVersion: string;
  packageVersion: string;
  catalogueVersion: string;
  parentPackageFingerprint: string;
  generatorCommit: string;
  inputs: ArtifactEntry[];
  files: ArtifactEntry[];
}): string {
  const byAsciiName = (a: ArtifactEntry, b: ArtifactEntry) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  const lines = [
    manifest.schemaVersion,
    manifest.packageVersion,
    manifest.catalogueVersion,
    manifest.parentPackageFingerprint,
    manifest.generatorCommit,
    ...[...manifest.inputs].sort(byAsciiName).map((e) => `inputs|${e.name}|${e.bytes}|${e.sha256}`),
    ...[...manifest.files].sort(byAsciiName).map((e) => `files|${e.name}|${e.bytes}|${e.sha256}`),
  ];
  return sha256Hex(Buffer.from(lines.join("\n"), "utf8"));
}

/** Reject absolute paths, path traversal, or symlinks escaping pkgRoot. */
export function assertSafeChildPath(pkgRoot: string, name: string): string {
  if (!name || isAbsolute(name) || name.includes("/") || name.includes("\\") || name.includes("..")) {
    throw new Error(`Unsafe package file path rejected: ${name}`);
  }
  const realRoot = realpathSync(pkgRoot);
  const candidate = resolve(realRoot, name);
  const stat = lstatSync(candidate);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error(`Non-regular or symlink package file rejected: ${name}`);
  }
  const realCandidate = realpathSync(candidate);
  const rel = relative(realRoot, realCandidate);
  if (rel.startsWith("..") || isAbsolute(rel) || !realCandidate.startsWith(realRoot + sep)) {
    throw new Error(`Escaped package root rejected: ${name}`);
  }
  return realCandidate;
}

export type ExternalPolicyGrant = {
  sourceCloudEligible: boolean;
  localApprovedPromptIds: ReadonlySet<string>;
  cloudImageApprovedPromptIds: ReadonlySet<string>;
  cloudStructuredApprovedPromptIds: ReadonlySet<string>;
};

export type EffectivePolicyDecision = {
  promptId: string;
  runtimeStatus: "eligible_local" | "eligible_cloud" | "withheld";
  withholdReasons: string[];
  effectiveLocalOnly: boolean;
  effectiveCloudImage: boolean;
  effectiveCloudStructured: boolean;
  quarantined: boolean;
};

/**
 * Policy enforcement strictly OUTSIDE package metadata.
 * Package fields can ONLY restrict access; they NEVER grant access.
 */
export function evaluateRecordPolicy(record: VisualV2, grant: ExternalPolicyGrant): EffectivePolicyDecision {
  const quarantined = record.source.indicators.some((ind) =>
    QUARANTINED_INDICATORS.has(ind.trim().toUpperCase()),
  );
  const withholdReasons: string[] = [];

  if (quarantined) {
    withholdReasons.push("quarantined_indicator:EG.CFT.ACCS.ZS");
  }
  if (record.policy.processing === "staged") {
    withholdReasons.push("package_policy_staged");
  }
  if (!grant.localApprovedPromptIds.has(record.promptId)) {
    withholdReasons.push("no_external_local_eligibility_grant");
  }

  // Cloud modalities require ALL of: not quarantined, package processing='approved',
  // package flag true, live ai_source_policy cloud_eligible=true, AND independent prompt grant.
  const canCloudImage =
    !quarantined &&
    record.policy.processing === "approved" &&
    !record.policy.localOnly &&
    record.policy.cloudImage &&
    grant.sourceCloudEligible &&
    grant.cloudImageApprovedPromptIds.has(record.promptId);

  const canCloudStructured =
    !quarantined &&
    record.policy.processing === "approved" &&
    !record.policy.localOnly &&
    record.policy.cloudStructured &&
    grant.sourceCloudEligible &&
    grant.cloudStructuredApprovedPromptIds.has(record.promptId);

  const effectiveCloud = canCloudImage || canCloudStructured;
  const effectiveLocalOnly = !effectiveCloud;

  if (withholdReasons.length > 0) {
    return {
      promptId: record.promptId,
      runtimeStatus: "withheld",
      withholdReasons,
      effectiveLocalOnly: true,
      effectiveCloudImage: false,
      effectiveCloudStructured: false,
      quarantined,
    };
  }

  return {
    promptId: record.promptId,
    runtimeStatus: effectiveCloud ? "eligible_cloud" : "eligible_local",
    withholdReasons: [],
    effectiveLocalOnly,
    effectiveCloudImage: canCloudImage,
    effectiveCloudStructured: canCloudStructured,
    quarantined: false,
  };
}

/** Strict UTF-8 JSON reader rejecting BOM. */
function readJsonNoBom(filePath: string): unknown {
  const buf = readFileSync(filePath);
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    throw new Error(`UTF-8 BOM forbidden in ${filePath}`);
  }
  return JSON.parse(buf.toString("utf8"));
}

export function loadAndVerifyPackage(pkgRoot: string, pinFingerprint?: string) {
  const manifestPath = assertSafeChildPath(pkgRoot, "manifest.json");
  const manifest = manifestSchema.parse(readJsonNoBom(manifestPath));

  const recomputed = computePackageFingerprint(manifest);
  if (recomputed !== manifest.packageFingerprint) {
    throw new Error(
      `Manifest packageFingerprint mismatch: expected ${recomputed}, got ${manifest.packageFingerprint}`,
    );
  }
  if (pinFingerprint && manifest.packageFingerprint !== pinFingerprint) {
    throw new Error(
      `Pinned fingerprint mismatch: expected ${pinFingerprint}, got ${manifest.packageFingerprint}`,
    );
  }

  const requiredFiles = new Set([
    "eligible-candidates.json",
    "provenance.json",
    "records.json",
    "validation.json",
    "withheld-quarantined.json",
  ]);
  const manifestFileNames = new Set(manifest.files.map((f) => f.name));
  for (const req of requiredFiles) {
    if (!manifestFileNames.has(req)) {
      throw new Error(`Manifest missing required file: ${req}`);
    }
  }

  const verifiedFiles: Record<string, string> = {};
  for (const entry of manifest.files) {
    if (entry.name === "manifest.json") {
      throw new Error("manifest.json must be excluded from manifest.files");
    }
    const safePath = assertSafeChildPath(pkgRoot, entry.name);
    const bytes = readFileSync(safePath);
    if (bytes.length !== entry.bytes) {
      throw new Error(`Size mismatch for ${entry.name}: expected ${entry.bytes}, got ${bytes.length}`);
    }
    const actualSha = sha256Hex(bytes);
    if (actualSha !== entry.sha256) {
      throw new Error(`SHA-256 mismatch for ${entry.name}: expected ${entry.sha256}, got ${actualSha}`);
    }
    verifiedFiles[entry.name] = safePath;
  }

  const rawRecords = readJsonNoBom(verifiedFiles["records.json"]);
  const records = z.array(visualV2).min(1).max(5000).parse(rawRecords);

  // Verify strict ASCII sort by promptId and zero duplicates
  const promptIds = new Set<string>();
  const canonicalIds = new Set<string>();
  const assetDigests = new Set<string>();
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (i > 0 && records[i - 1].promptId >= r.promptId) {
      throw new Error(`records.json is not strictly sorted by promptId at index ${i}`);
    }
    if (promptIds.has(r.promptId)) throw new Error(`Duplicate promptId: ${r.promptId}`);
    if (canonicalIds.has(r.canonicalId)) throw new Error(`Duplicate canonicalId: ${r.canonicalId}`);
    if (assetDigests.has(r.sha256)) throw new Error(`Duplicate asset sha256: ${r.sha256}`);
    promptIds.add(r.promptId);
    canonicalIds.add(r.canonicalId);
    assetDigests.add(r.sha256);
  }

  // Rederive exact counts & verify required gates
  const bySource: Record<string, number> = {};
  const byKind: Record<string, number> = {};
  const byPolicy: Record<string, number> = {};
  let dualUnitMixed = 0;
  let quarantinedCount = 0;

  for (const r of records) {
    bySource[r.source.dataset] = (bySource[r.source.dataset] ?? 0) + 1;
    byKind[r.data.kind] = (byKind[r.data.kind] ?? 0) + 1;
    byPolicy[r.policy.processing] = (byPolicy[r.policy.processing] ?? 0) + 1;
    if (r.data.kind === "mixed" && r.source.dataset === "world_bank_wdi") {
      const units = new Set(r.data.panels.flatMap((p) => p.axes.map((a) => a.unit)));
      if (units.size >= 2) dualUnitMixed++;
    }
    if (r.source.indicators.some((i) => QUARANTINED_INDICATORS.has(i.trim().toUpperCase()))) {
      quarantinedCount++;
    }
  }

  if (records.length !== 1014) throw new Error(`Expected 1014 records, got ${records.length}`);
  if (bySource.world_bank_wdi !== 914) throw new Error(`Expected 914 WDI, got ${bySource.world_bank_wdi}`);
  if (bySource.gapminder !== 48) throw new Error(`Expected 48 Gapminder, got ${bySource.gapminder}`);
  if (bySource.atlas_illustrative !== 52) {
    throw new Error(`Expected 52 illustrative, got ${bySource.atlas_illustrative}`);
  }
  if (dualUnitMixed !== 80) throw new Error(`Expected 80 dual-unit WDI mixed, got ${dualUnitMixed}`);
  if (quarantinedCount !== 9)
    throw new Error(`Expected 9 quarantined EG.CFT.ACCS.ZS, got ${quarantinedCount}`);

  return {
    manifest,
    records,
    rederivedCounts: {
      total: records.length,
      bySource,
      byKind,
      byPolicy,
      dualUnitMixed,
      quarantinedCount,
    },
  };
}

async function main() {
  const { db, pool, rows, sql } = await import("../packages/database");
  const { checkedAsset } = await import("../packages/database/assets");
  try {
    const args = process.argv.slice(2);
    const apply = args.includes("--apply");
    const pinIdx = args.indexOf("--pin-fingerprint");
    const pinFingerprint = pinIdx >= 0 ? args[pinIdx + 1] : undefined;
    const outIdx = args.indexOf("--report-out");
    const reportOut = outIdx >= 0 ? args[outIdx + 1] : undefined;

    const pkgRoot = process.env.PHASE10C1_PACKAGE_ROOT || "/mnt/data/ielts-atlas/phase10c1/package";
    const dbUrl = process.env.DATABASE_URL || "";
    if (!dbUrl) throw new Error("DATABASE_URL is required");
    if (/\/atlas(?:\?|$)/.test(dbUrl) && !process.env.ALLOW_NON_ISOLATED_DB) {
      throw new Error("Refusing to run against production database 'atlas'. Use an isolated DB.");
    }

    const { manifest, records, rederivedCounts } = loadAndVerifyPackage(pkgRoot, pinFingerprint);

    // Verify parent Phase 10C package fingerprint untouched if present
    const parentManifestPath =
      process.env.PHASE10C_MANIFEST_PATH || "/mnt/data/ielts-atlas/phase10c/package/manifest.json";
    const parentManifest = readJsonNoBom(parentManifestPath) as { packageFingerprint: string };
    if (parentManifest.packageFingerprint !== manifest.parentPackageFingerprint) {
      throw new Error(
        `Parent Phase 10C fingerprint mismatch: disk=${parentManifest.packageFingerprint}, expected=${manifest.parentPackageFingerprint}`,
      );
    }

    const [{ v }] = await rows<{ v: string }>(sql`select v from publication`);
    if (v !== manifest.catalogueVersion) {
      throw new Error(`Catalogue version mismatch: DB=${v}, package=${manifest.catalogueVersion}`);
    }

    // Verify isolated DB has zero real learner accounts
    const [{ user_count }] = await rows<{ user_count: number }>(
      sql`select count(*)::int as user_count from "user"`,
    );
    if (user_count !== 0 && !process.env.ALLOW_SYNTHETIC_USERS) {
      throw new Error(`Expected 0 real learner accounts in isolated catalogue DB, found ${user_count}`);
    }

    // Check live ai_source_policy OUTSIDE metadata
    const policyRows = await rows<{ source: string; cloud_eligible: boolean }>(
      sql`select source, cloud_eligible from ai_source_policy where source = 'atlas-practice'`,
    );
    const sourceCloudEligible = policyRows[0]?.cloud_eligible === true;

    // Snapshot baseline DB counts before verification/apply
    const [beforeChunks] = await rows<{ total: number; atlas_practice: number; local_only: number }>(sql`
    select count(*)::int as total,
           count(*) filter (where source = 'atlas-practice')::int as atlas_practice,
           count(*) filter (where local_only)::int as local_only
    from knowledge_chunks`);

    // Verify existing 43 atlas-academic prompts remain intact and collision-free
    const academicPrompts = await rows<{ id: string; asset: string }>(sql`
    select p.id, p.asset
    from prompts p join publication pub on pub.v = p.v
    where p.source = 'atlas-academic' and p.ready and p.area = 'Academic Writing Task 1'
    order by p.id`);
    if (academicPrompts.length !== 43) {
      throw new Error(`Expected 43 ready atlas-academic prompts, found ${academicPrompts.length}`);
    }
    const academicIds = new Set(academicPrompts.map((p) => p.id));

    // Verify all 1,014 atlas-practice prompts, canonical IDs, visual kinds, and disk PNG bytes
    const dbPracticeRows = await rows<{
      id: string;
      canonical_id: string;
      visual: string;
      asset: string;
      path: string;
      delivery: string;
      mime: string;
    }>(sql`
    select p.id, p.canonical_id, p.visual, p.asset, a.path, a.delivery, a.mime
    from prompts p
    join publication pub on pub.v = p.v
    join assets a on a.v = p.v and a.id = p.asset
    where p.source = 'atlas-practice' and p.ready and p.area = 'Academic Writing Task 1'
    order by p.id`);
    if (dbPracticeRows.length !== 1014) {
      throw new Error(`Expected 1014 ready atlas-practice prompts in DB, found ${dbPracticeRows.length}`);
    }
    const dbByPrompt = new Map(dbPracticeRows.map((r) => [r.id, r]));

    // Check whether Phase 10B/10D `ai_visual_evidence` table exists (zero migrations added here!)
    const [{ has_visual_table }] = await rows<{ has_visual_table: boolean }>(sql`
    select to_regclass('public.ai_visual_evidence') is not null as has_visual_table`);

    // Default external grant: empty (all 1,014 staged records withheld until owner/10D approval)
    const grant: ExternalPolicyGrant = {
      sourceCloudEligible,
      localApprovedPromptIds: new Set<string>(),
      cloudImageApprovedPromptIds: new Set<string>(),
      cloudStructuredApprovedPromptIds: new Set<string>(),
    };

    let verifiedAgainstDbAndDisk = 0;
    let eligibleForRuntime = 0;
    let publishedRows = 0;
    let skippedIdenticalRows = 0;
    let withheldRows = 0;
    let quarantinedWithheldRows = 0;
    let cloudEligibleRows = 0;
    let localOnlyEnforcedRows = 0;

    await db.transaction(async (tx) => {
      for (const record of records) {
        if (academicIds.has(record.promptId)) {
          throw new Error(`Prompt ID collision with atlas-academic: ${record.promptId}`);
        }
        const dbRow = dbByPrompt.get(record.promptId);
        if (!dbRow) {
          throw new Error(`Published DB prompt not found: ${record.promptId}`);
        }
        const expectedDbVisual = record.data.kind === "mixed" ? "multiple" : record.data.kind;
        if (
          dbRow.canonical_id !== record.canonicalId ||
          dbRow.visual !== expectedDbVisual ||
          dbRow.asset !== record.sha256 ||
          dbRow.delivery !== "file" ||
          !dbRow.mime.startsWith("image/")
        ) {
          throw new Error(`DB metadata mismatch for promptId=${record.promptId}`);
        }
        if (checkedAsset(record.sha256, dbRow.path).data.length === 0) {
          throw new Error(`Empty published PNG asset for promptId=${record.promptId}`);
        }
        verifiedAgainstDbAndDisk++;

        const decision = evaluateRecordPolicy(record, grant);
        if (decision.effectiveLocalOnly) localOnlyEnforcedRows++;
        if (decision.effectiveCloudImage || decision.effectiveCloudStructured) cloudEligibleRows++;

        if (decision.runtimeStatus === "withheld") {
          withheldRows++;
          if (decision.quarantined) quarantinedWithheldRows++;
          continue;
        }

        eligibleForRuntime++;
        if (apply && has_visual_table) {
          const existing = await rows<{ sha256: string; metadata: unknown }>(
            sql`select sha256, metadata from ai_visual_evidence where v = ${record.version} and prompt_id = ${record.promptId}`,
            tx,
          );
          if (existing.length > 0) {
            const same =
              existing[0].sha256 === record.sha256 &&
              JSON.stringify(existing[0].metadata) === JSON.stringify(record);
            if (!same) {
              throw new Error(`Conflicting ai_visual_evidence row for promptId=${record.promptId}`);
            }
            skippedIdenticalRows++;
          } else {
            await tx.execute(
              sql`insert into ai_visual_evidence(v, prompt_id, asset, sha256, metadata)
                values (${record.version}, ${record.promptId}, ${record.sha256}, ${record.sha256}, ${JSON.stringify(record)}::jsonb)`,
            );
            publishedRows++;
          }
        }
      }
    });

    const [afterChunks] = await rows<{ total: number; atlas_practice: number; local_only: number }>(sql`
    select count(*)::int as total,
           count(*) filter (where source = 'atlas-practice')::int as atlas_practice,
           count(*) filter (where local_only)::int as local_only
    from knowledge_chunks`);
    if (
      afterChunks.total !== beforeChunks.total ||
      afterChunks.atlas_practice !== 0 ||
      afterChunks.local_only !== beforeChunks.local_only
    ) {
      throw new Error("Unexpected knowledge_chunks mutation detected");
    }

    const [{ v: afterV }] = await rows<{ v: string }>(sql`select v from publication`);
    if (afterV !== v) {
      throw new Error("Catalogue version changed unexpectedly");
    }

    const report = {
      schemaVersion: manifest.schemaVersion,
      packageVersion: manifest.packageVersion,
      catalogueVersion: v,
      parentPackageFingerprint: manifest.parentPackageFingerprint,
      parentPackageUntouched: true,
      packageFingerprint: manifest.packageFingerprint,
      mode: apply ? "apply" : "dry_run",
      isolatedDbUserCount: user_count,
      aiVisualEvidenceTablePresent: has_visual_table,
      atlasPracticePolicyRowPresent: policyRows.length > 0,
      atlasPracticeSourceCloudEligible: sourceCloudEligible,
      counts: {
        ...rederivedCounts,
        verifiedAgainstDbAndDisk,
        eligibleForRuntime,
        publishedToRuntime: publishedRows,
        skippedIdenticalRows,
        withheldFromRuntime: withheldRows,
        quarantinedWithheld: quarantinedWithheldRows,
        cloudEligible: cloudEligibleRows,
        localOnlyEnforced: localOnlyEnforcedRows,
        existingAtlasAcademicV1Compatible: academicPrompts.length,
        combinedStructuredVisualsTotal: academicPrompts.length + records.length,
        duplicateCanonicalVisualRecords: 0,
        duplicateAssessmentEvidence: 0,
      },
      knowledgeChunksInvariant: {
        before: beforeChunks,
        after: afterChunks,
        unchanged: true,
      },
      catalogueVersionUnchanged: true,
    };

    if (reportOut) {
      writeFileSync(reportOut, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    }
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await pool.end().catch(() => {});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
