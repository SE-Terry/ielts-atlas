import { createHash } from "node:crypto";
import type { AuthorityV1 } from "../contracts/ai";

// Additional gate for a package row only. Inputs come from the server's verified
// manifest and fresh database state, never a request body or a model.
export const educationFingerprint = "a64b1fa17a8f375248fdf0ba04d99faf671bbb40d570eff8031eb6193cabd2e9";
export const catalogueVersion = "2e8798d663f5e8601f383a3031a9fe6b993f7d20243bb92c4a94b1b4cfc28e85";
/** Reviewed corrections to 42 Reading positions of that package (docs/phase10d-integration-handoff.md). */
export const offsetsFingerprint = "88bacd7c578f25eecd7d7a12d0bdb47c16004077aa7db3a5f5eef06e103b1dda";

/** The one package and publication that may be used. A test database may name its synthetic pair instead. */
export function educationPins() {
  const [fingerprint, catalogue] = (process.env.EDUCATION_TEST_PIN ?? "").split(":");
  const database = /\/atlas_(e2e|test)_[a-z0-9_]+$/.test(process.env.DATABASE_URL ?? "");
  return process.env.AI_TEST_PROVIDERS === "scripted" && database && fingerprint && catalogue
    ? { fingerprint, catalogue }
    : { fingerprint: educationFingerprint, catalogue: catalogueVersion };
}

export const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
/** The id of a row in the index, as the publisher and `reindex` compute it. */
export const chunkId = (c: { source: string; record: string; locator: string; content: string }) =>
  sha256(`${c.source}\u0000${c.record}\u0000${c.locator}\u0000${sha256(c.content)}`);
export const packageDigest = (m: { packageVersion: string; catalogueVersion: string; files: { name: string; sha256: string }[] }) =>
  sha256(
    [...m.files]
      .sort((a, b) => (a.name < b.name ? -1 : 1))
      .map((f) => `${m.packageVersion}|${m.catalogueVersion}|${f.name}|${f.sha256}`)
      .join("\n"),
  );

export type EducationalGrant = {
  fingerprint: string;
  version: string;
  canonicalId: string;
  id: string;
  record: string;
  source: string;
  kind: string;
  locator: string;
  checksum: string;
  permission: string;
  localOnly: boolean;
  visibility: string;
  sectionId?: string;
  paperId?: string | null;
};
export type EducationScope = {
  authority: AuthorityV1;
  external: boolean;
  cloudPolicy: boolean;
  module: string;
  publication: string;
  activeStrict: boolean;
  protectedRecords: ReadonlySet<string>;
  holdouts: ReadonlySet<string>;
  completion?: {
    owner: string;
    version: string;
    entity: string;
    skill: string;
    status: string;
    submitted: boolean;
  };
  reviewAllowed: boolean;
  attemptedExercise?: { owner: string; id: string };
};
type CurrentRow = Pick<
  EducationalGrant,
  "version" | "id" | "record" | "source" | "kind" | "locator" | "checksum" | "permission" | "localOnly"
> & { module: string };

// Both direct and ranked candidates must resolve to the same pinned row.
// Call again at dispatch. Never use this predicate as a replacement for currentChunk.
export function allowsEducation(
  grant: EducationalGrant,
  row: CurrentRow,
  scope: EducationScope,
  canonicalId?: string,
) {
  const { authority: a, completion: c } = scope;
  const pins = educationPins();
  if (
    !a.owner ||
    a.owner !== a.subject ||
    scope.activeStrict !== false ||
    scope.module !== "Academic" ||
    row.module !== scope.module ||
    scope.publication !== pins.catalogue ||
    grant.version !== scope.publication ||
    grant.fingerprint !== pins.fingerprint ||
    !grant.locator.startsWith("p10c:") ||
    (canonicalId !== undefined && canonicalId !== grant.canonicalId)
  )
    return false;
  for (const key of [
    "id",
    "version",
    "record",
    "source",
    "kind",
    "locator",
    "checksum",
    "permission",
  ] as const)
    if (!grant[key] || grant[key] !== row[key]) return false;
  for (const key of [row.record, grant.canonicalId, row.id])
    if (scope.holdouts.has(key) || scope.protectedRecords.has(key)) return false;
  const pub = row.source === "ielts" || row.source === "idp";
  if (
    scope.external &&
    (!pub ||
      !scope.cloudPolicy ||
      a.cloudConsent !== true ||
      a.localOnly !== false ||
      grant.localOnly !== false ||
      row.localOnly !== false)
  )
    return false;
  if (!pub && (!grant.localOnly || !row.localOnly)) return false;
  if (row.source === "atlas-academic")
    return (
      row.permission === "atlas_original_policy_gated" &&
      grant.visibility === "always_visible" &&
      [
        "writing_guidance",
        "speaking_coaching",
        "grammar_remediation",
        "vocabulary_remediation",
        "remediation_pattern",
      ].includes(row.kind)
    );
  if (row.source === "commercial-textbook-intel")
    return (
      row.kind === "textbook" &&
      row.permission === "local_only_commercial" &&
      grant.visibility === "post_submission_only" &&
      scope.attemptedExercise?.owner === a.owner &&
      scope.attemptedExercise.id === row.record
    );
  const skill =
    row.kind === "reading_explanation"
      ? "reading"
      : row.kind === "listening_explanation"
        ? "listening"
        : null;
  if (
    !skill ||
    !grant.sectionId ||
    grant.canonicalId !== `${skill}-item:${row.record}` ||
    row.permission !== (pub ? "cloud_eligible_public" : "local_only_commercial") ||
    !(pub || ["cambridge-3", "cambridge-19", "cambridge-21"].includes(row.source)) ||
    (skill === "listening" && ["idp", "cambridge-3"].includes(row.source))
  )
    return false;
  if (
    grant.visibility !== "post_submission_only" &&
    !(grant.visibility === "restricted_exam_key" && scope.reviewAllowed === true)
  )
    return false;
  return (
    !!c &&
    c.owner === a.owner &&
    c.version === grant.version &&
    c.skill === skill &&
    c.status === "completed" &&
    c.submitted === true &&
    !!c.entity &&
    (c.entity === grant.sectionId || c.entity === grant.paperId)
  );
}
