import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
  EDUCATION_CONTRACT_VERSION,
  type EducationalEvidenceV1,
  educationalEvidenceV1,
  type RemediationPatternV1,
  remediationPatternV1,
  type SpeakingCoachingResourceV1,
  speakingCoachingResourceV1,
} from "../contracts/education";
import { log, rows, sql } from "../database";
import { importOf } from "./edition";
import { chunkId, type EducationalGrant, educationPins, offsetsFingerprint, packageDigest, sha256 } from "./education-access";

/**
 * The private educational package of Phase 10C, read as its own contract describes it. It lives outside
 * Git in EDUCATION_PACKAGE_ROOT and is never changed. The search index holds the same material as flat
 * text; who may see a row, and how precisely its evidence is known, is only here. Without a package that
 * matches the pinned fingerprint and the published catalogue everything is absent: rows of the package
 * in the index are then refused to everybody.
 */
export type Education = {
  version: string;
  /** By question (`items.id`). Released only through the gate in education-scope.ts. */
  notes: ReadonlyMap<string, EducationalEvidenceV1>;
  patterns: ReadonlyMap<string, RemediationPatternV1>;
  speaking: readonly SpeakingCoachingResourceV1[];
  /** By chunk id: what the server knows about each row of the index. */
  grants: ReadonlyMap<string, EducationalGrant>;
  /** Reading questions whose exact position was corrected or confirmed. Others have no usable position. */
  positions: ReadonlyMap<string, { start: number; end: number }>;
  heldOut: readonly string[];
  chunks: readonly EducationChunk[];
};

const manifest = z.object({
  schemaVersion: z.literal(EDUCATION_CONTRACT_VERSION),
  packageVersion: z.string(),
  packageFingerprint: z.string(),
  catalogueVersion: z.string(),
  files: z.array(z.object({ name: z.string().regex(/^[a-z0-9.-]+\.json$/), sha256: z.string() })).min(1),
});
const text = z.string().nullable();
export const educationChunk = z.object({
  source: z.string(),
  record: z.string(),
  kind: z.string(),
  skill: text,
  module: text,
  task: text,
  criteria: z.array(z.string()),
  topic: text,
  cefr: text,
  locator: z.string().startsWith("p10c:"),
  origin: text,
  title: z.string(),
  content: z.string(),
  permission: text,
  localOnly: z.boolean(),
  quality: z.number(),
});
export type EducationChunk = z.infer<typeof educationChunk>;
const offsets = z.object({
  parent: z.string(),
  version: z.string(),
  changes: z.array(
    z.object({
      canonicalResourceId: z.string(),
      excerptSha256: z.string(),
      before: z.tuple([z.number(), z.number()]),
      after: z.tuple([z.number(), z.number()]),
    }),
  ),
});

/** These describe how the server runs a mode. They are not advice for a learner, so nobody is granted them. */
const SERVER_ONLY = /^p10c:speaking:(ordinary_mock_interview|strict_exam_certified):/;

export async function readPackage(root: string, catalogue: string, correctionsFile?: string): Promise<Education> {
  const m = manifest.parse(JSON.parse(await readFile(join(root, "manifest.json"), "utf8")));
  const pins = educationPins();
  if (m.catalogueVersion !== catalogue || catalogue !== pins.catalogue)
    throw new Error("The package belongs to another catalogue version");
  if (m.packageFingerprint !== pins.fingerprint || packageDigest(m) !== pins.fingerprint)
    throw new Error("The package is not the approved one");
  const read = new Map<string, unknown>();
  for (const f of m.files) {
    const data = await readFile(join(root, f.name));
    if (sha256(data) !== f.sha256) throw new Error(`${f.name} does not match the manifest`);
    read.set(f.name, JSON.parse(data.toString("utf8")));
  }
  const evidence = z.object({ records: z.array(educationalEvidenceV1) });
  const usable = ["reading-explanations.json", "listening-explanations.json"]
    .flatMap((name) => evidence.parse(read.get(name)).records)
    .filter((r) => r.examAnswerVisibility !== "held_out_never_runtime" && r.sourceEligibility !== "held_out_benchmark_only");
  const notes = new Map(usable.map((r) => [r.sourceEvidenceRef.recordId, r]));
  const chunks = z.array(educationChunk).parse(read.get("knowledge-chunks.json"));
  const calibration = z
    .object({ records: z.array(z.object({ recordId: z.string(), evaluationSplit: z.string() })) })
    .parse(read.get("calibration-inventory.json"));
  const heldOut = calibration.records.filter((r) => r.evaluationSplit === "held_out_benchmark").map((r) => r.recordId);

  const grants = new Map<string, EducationalGrant>();
  for (const c of chunks) {
    if (SERVER_ONLY.test(c.locator)) continue;
    const note = c.kind === "reading_explanation" || c.kind === "listening_explanation" ? notes.get(c.record) : undefined;
    if (c.kind.endsWith("_explanation") && !note) continue; // a row nobody can account for is granted to nobody
    const id = chunkId(c);
    grants.set(id, {
      fingerprint: m.packageFingerprint,
      version: m.catalogueVersion,
      canonicalId: note?.canonicalResourceId ?? (c.kind === "textbook" ? `textbook-exercise:${c.record}` : `${c.kind}:${c.record}`),
      id,
      record: c.record,
      source: c.source,
      kind: c.kind,
      locator: c.locator,
      checksum: sha256(c.content),
      permission: c.permission ?? "",
      localOnly: c.localOnly,
      visibility: note?.examAnswerVisibility ?? (c.kind === "textbook" ? "post_submission_only" : "always_visible"),
      sectionId: note?.sourceEvidenceRef.sectionId ?? undefined,
      paperId: note?.sourceEvidenceRef.paperId ?? null,
    });
  }
  return {
    version: `${m.packageVersion}@${m.packageFingerprint.slice(0, 12)}`,
    notes,
    patterns: new Map(
      z.object({ patterns: z.array(remediationPatternV1) }).parse(read.get("remediation-catalogue.json")).patterns.map((p) => [p.weaknessId, p]),
    ),
    speaking: z.object({ resources: z.array(speakingCoachingResourceV1) }).parse(read.get("speaking-intelligence.json")).resources,
    grants,
    positions: correctionsFile ? await corrected(correctionsFile, m, notes, read.get("reading-explanations.json")) : new Map(),
    heldOut,
    chunks,
  };
}

/** The frozen package keeps its original positions. The reviewed difference is applied here, in memory, once. */
async function corrected(file: string, m: z.infer<typeof manifest>, notes: Education["notes"], untrimmed: unknown) {
  const data = await readFile(file);
  if (sha256(data) !== offsetsFingerprint) throw new Error("The position corrections are not the approved ones");
  const delta = offsets.parse(JSON.parse(data.toString("utf8")));
  if (delta.parent !== m.packageFingerprint || delta.version !== m.catalogueVersion)
    throw new Error("The position corrections belong to another package");
  // The correction was made against the excerpt as it is in the file; the contract trims it.
  const excerpts = new Map(
    z
      .object({ records: z.array(z.object({ canonicalResourceId: z.string(), sourceEvidenceRef: z.object({ excerpt: z.string().nullish() }) })) })
      .parse(untrimmed)
      .records.map((x) => [x.canonicalResourceId, x.sourceEvidenceRef.excerpt ?? ""]),
  );
  const change = new Map(delta.changes.map((c) => [c.canonicalResourceId, c]));
  const out = new Map<string, { start: number; end: number }>();
  for (const [item, r] of notes) {
    const p = r.passagePosition;
    if (r.skill !== "reading" || p?.verificationMethod !== "exact_substring_match" || p.charStart === null || p.charEnd === null) continue;
    const c = change.get(r.canonicalResourceId);
    if (c && (c.before[0] !== p.charStart || c.before[1] !== p.charEnd || c.excerptSha256 !== sha256(excerpts.get(r.canonicalResourceId) ?? "")))
      throw new Error("A position correction does not fit its record");
    out.set(item, c ? { start: c.after[0], end: c.after[1] } : { start: p.charStart, end: p.charEnd });
    change.delete(r.canonicalResourceId);
  }
  if (change.size) throw new Error("A position correction has no record");
  return out;
}

const SPACE = "[\\s\\x1c-\\x1f\\x85]"; // what Python's strip() removes; the package was built with it
const LEAD = new RegExp(`^${SPACE}+`);
/**
 * Positions count Unicode characters of the stripped passage, end exclusive. A browser counts UTF-16
 * units of the text as it is. Null unless the sentence found there is the one the record quotes.
 */
export function spanIn(passage: string, at: { start: number; end: number }, excerpt: string | null) {
  const lead = LEAD.exec(passage)?.[0].length ?? 0;
  const points = Array.from(passage.slice(lead));
  if (at.start < 0 || at.end > points.length || at.start >= at.end || !excerpt) return null;
  const start = lead + points.slice(0, at.start).join("").length;
  const found = points.slice(at.start, at.end).join("");
  const inner = LEAD.exec(found)?.[0].length ?? 0;
  if (!found.slice(inner).startsWith(excerpt.replace(/…$/, ""))) return null;
  return { start: start + inner, end: start + found.trimEnd().length };
}

let held: { key: string; value: Promise<Education | null> } | null = null;
export async function education(): Promise<Education | null> {
  const root = process.env.EDUCATION_PACKAGE_ROOT;
  if (!root) return null;
  const file = process.env.EDUCATION_OFFSETS_FILE || undefined;
  const [p] = await rows<{ v: string }>(sql`select ${importOf(sql`pub.v`)} v from publication pub`);
  const key = `${root}:${file}:${p?.v}:${educationPins().fingerprint}`;
  if (held?.key !== key)
    held = {
      key,
      value: readPackage(root, p?.v ?? "", file).catch((e) => {
        // A schema error lists the fields; the material itself is never logged.
        log.warn({
          event: "education-package-refused",
          reason: e instanceof z.ZodError ? "schema" : e instanceof Error ? e.message.slice(0, 120) : "unknown",
        });
        return null;
      }),
    };
  return held.value;
}
