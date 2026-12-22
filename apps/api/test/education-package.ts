import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EDUCATION_CONTRACT_VERSION, type EducationalEvidenceV1, type RemediationPatternV1, type SpeakingCoachingResourceV1, syntheticEducationFixturesV1 as fixture } from "../../../packages/contracts/education";
import { chunkId, packageDigest, sha256 } from "../../../packages/ai/education-access";
import type { EducationChunk } from "../../../packages/ai/education-package";

const NOTICE = "Pronunciation accuracy cannot be judged from written transcripts alone.";
const speaking = (id: string, mode: SpeakingCoachingResourceV1["mode"], part: SpeakingCoachingResourceV1["part"]): SpeakingCoachingResourceV1 => ({
  v: 1, id, mode, part, criteriaFocus: ["fluency_coherence"], title: `Synthetic ${mode} ${part}`, provenance: "atlas_original_coaching", coachingGuidance: `Guidance of ${id}.`, followUpFrame: [`Practise ${id}`],
  antiMemorizationNote: "Do not recite.", pronunciationTranscriptLimitNotice: NOTICE, sourceEligibility: "atlas_original_policy_gated", localOnly: true, examAnswerVisibility: "always_visible",
});
export const syntheticSpeaking = [speaking("guided-1", "guided_coaching", 1), speaking("guided-all", "guided_coaching", "all"), speaking("guided-3", "guided_coaching", 3), speaking("mock-protocol", "ordinary_mock_interview", "all"), speaking("strict-protocol", "strict_exam_certified", "all")];

type Method = NonNullable<EducationalEvidenceV1["passagePosition"]>["verificationMethod"];
type Place = { sectionId: string; paperId: string | null };
/** The contract's own Reading fixture, made to belong to one question of a synthetic paper. */
export const readingNote = (item: string, method: Method, excerpt: string | null, more: Partial<EducationalEvidenceV1> = {}, place?: Place): EducationalEvidenceV1 => ({
  ...fixture.readingExplanation, canonicalResourceId: `reading-item:${item}`, humanVerified: false,
  sourceEvidenceRef: { ...fixture.readingExplanation.sourceEvidenceRef, ...place, recordId: item, excerpt },
  passagePosition: { ...fixture.readingExplanation.passagePosition, verificationMethod: method }, ...more,
});

/** A row of the index. By default a commercial explanation, which may never leave this server. */
export const chunkFor = (record: string, kind: string, more: Partial<EducationChunk> = {}): EducationChunk => ({
  source: "cambridge-19", record, kind, skill: kind.startsWith("listening") ? "listening" : "reading", module: "Academic", task: null, criteria: [], topic: null, cefr: null,
  locator: `p10c:section:${record}:${kind}`, origin: "synthetic", title: `Synthetic ${kind}`, content: `Synthetic ${kind} for ${record}. Lighthouse keepers.`, permission: "local_only_commercial", localOnly: true, quality: 1, ...more,
});
export const originalChunk = (record: string, kind: string, more: Partial<EducationChunk> = {}) =>
  chunkFor(record, kind, { source: "atlas-academic", permission: "atlas_original_policy_gated", locator: `p10c:${kind}:${record}`, ...more });

/**
 * A package in the layout of Phase 10C, made of synthetic records only. It passes the same checks as the
 * real one: a true digest, named by EDUCATION_TEST_PIN, which only a scripted test database accepts.
 */
export function writePackage(
  catalogue: string,
  o: { reading?: EducationalEvidenceV1[]; listening?: EducationalEvidenceV1[]; patterns?: RemediationPatternV1[]; speaking?: SpeakingCoachingResourceV1[]; chunks?: EducationChunk[]; heldOut?: string[]; damage?: string; pin?: boolean } = {},
) {
  const root = mkdtempSync(join(tmpdir(), "atlas-p10-education-"));
  const reading = o.reading ?? [fixture.readingExplanation], listening = o.listening ?? [fixture.listeningExplanation];
  const files: Record<string, unknown> = {
    "reading-explanations.json": { records: reading },
    "listening-explanations.json": { records: listening },
    "remediation-catalogue.json": { patterns: o.patterns ?? [fixture.remediationPattern] },
    "speaking-intelligence.json": { resources: o.speaking ?? syntheticSpeaking },
    "calibration-inventory.json": { records: (o.heldOut ?? []).map((recordId) => ({ recordId, evaluationSplit: "held_out_benchmark" })) },
    "knowledge-chunks.json": o.chunks ?? [...reading.map((r) => chunkFor(r.sourceEvidenceRef.recordId, "reading_explanation")), ...listening.map((r) => chunkFor(r.sourceEvidenceRef.recordId, "listening_explanation"))],
  };
  const listed = Object.entries(files).map(([name, value]) => {
    const text = JSON.stringify(value);
    writeFileSync(join(root, name), name === o.damage ? `${text} ` : text);
    return { name, sha256: createHash("sha256").update(text).digest("hex"), byteCount: text.length, recordCount: 1, schemaRef: "synthetic" };
  });
  const m = { schemaVersion: EDUCATION_CONTRACT_VERSION, packageVersion: "synthetic-edu", catalogueVersion: catalogue, files: listed };
  const packageFingerprint = packageDigest(m);
  writeFileSync(join(root, "manifest.json"), JSON.stringify({ ...m, packageFingerprint }));
  if (o.pin !== false) process.env.EDUCATION_TEST_PIN = `${packageFingerprint}:${catalogue}`;
  return root;
}

/** Put the package's rows in the index of a test database, as the publisher does. */
export async function indexPackage(root: string, q: (text: string, values?: unknown[]) => Promise<unknown>) {
  const m = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
  const chunks = JSON.parse(readFileSync(join(root, "knowledge-chunks.json"), "utf8")) as EducationChunk[];
  await q("delete from knowledge_chunks where locator like 'p10c:%'");
  for (const c of chunks)
    await q(
      "insert into knowledge_chunks(id,v,source,record,module,skill,kind,locator,title,content,checksum,origin,permission,local_only,quality) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)",
      [chunkId(c), m.catalogueVersion, c.source, c.record, c.module, c.skill, c.kind, c.locator, c.title, c.content, sha256(c.content), c.origin, c.permission, c.localOnly, c.quality],
    );
  return chunks.map(chunkId);
}
