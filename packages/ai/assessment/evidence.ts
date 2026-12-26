import { createHash } from "node:crypto";
import { type DisclosureV1, type VisualEvidence, visualV1 } from "../../contracts/ai";
import { visualV2 } from "../../contracts/visual-v2";
import type { Capabilities } from "../types";

export type Source = {
  promptId: string;
  version: string;
  origin: string;
  asset: string;
  page: number | null;
  policy: boolean | null;
  approved: boolean;
  digest: string | null;
  metadata: unknown;
};
/**
 * Whether the picture of a question from this source may leave this server, given its row in ai_source_policy and the
 * owner's switch for the pictures Atlas drew. The one rule for the review itself and for what may be written into a
 * report with the help of an external model afterwards. The learner's consent comes on top.
 */
export const pictureMayLeave = (origin: string, policy: boolean | null | undefined, atlasEnabled: boolean) =>
  ["ielts", "idp"].includes(origin) ? policy === true : ["atlas-academic", "atlas-practice"].includes(origin) && atlasEnabled && policy !== false;

/**
 * What one reviewer gets of a Task 1 visual: the picture, Atlas's description of it as text, both, or nothing.
 *
 * - Pictures Atlas drew (atlas-academic, atlas-practice): to an external reviewer when the owner's switch
 *   AI_ATLAS_VISUAL_CLOUD_ENABLED is on and the learner agreed; to the reviewer on this server when
 *   AI_PRACTICE_VISUAL_LOCAL_ENABLED is on (`practiceEnabled`).
 * - The six official sample pages (approvedPage): to both, the external one only with the learner's consent.
 * - Private pictures (legacy-msg): to the reviewer on this server only. No switch opens them to anybody else.
 * - Everything else: to nobody.
 *
 * A description still needs its reviewed row, and an owner's approval of that row before it leaves this server.
 */
export function selectEvidence(
  source: Source | undefined,
  image: { data: Buffer; mime: string } | null,
  caps: Capabilities,
  consent: boolean,
  atlasEnabled: boolean,
  practiceEnabled = false,
) {
  const sha256 = image ? createHash("sha256").update(image.data).digest("hex") : null;
  if (source?.origin === "atlas-practice") return practiceEvidence(source, image, sha256, caps, consent, practiceEnabled, atlasEnabled);
  const authored = source?.origin === "atlas-academic";
  const official = !!source && ["ielts", "idp"].includes(source.origin) && approvedPage(source);
  const kept = source?.origin === "legacy-msg";
  const exact = !!sha256 && sha256 === source?.digest;
  const cloudEligible = !!source && (official || (authored && exact)) && pictureMayLeave(source.origin, source.policy, atlasEnabled);
  // On this server the owner's switch decides for every picture and description Atlas holds, its own included.
  // The official sample pages were allowed one by one (approvedPage) and do not depend on it.
  const permitted = caps.external ? cloudEligible && consent : official || ((authored || kept) && practiceEnabled);
  const parsed = visualV1.safeParse(source?.metadata);
  const verified =
    authored &&
    exact &&
    parsed.success &&
    parsed.data.promptId === source?.promptId &&
    parsed.data.version === source?.version &&
    parsed.data.sha256 === sha256
      ? parsed.data
      : null;
  const described = permitted && (!caps.external || !!source?.approved);
  const structured: VisualEvidence["data"] | null =
    described && verified && JSON.stringify(verified.data).length <= 6000 ? verified.data : null;
  const original = permitted && caps.image ? image : null;
  return {
    original,
    structured,
    audit: {
      promptId: source?.promptId ?? null,
      origin: source?.origin ?? "unknown",
      classification: authored ? "authored" : official ? "official" : "unknown_or_private",
      version: source?.version ?? null,
      asset: source?.asset ?? null,
      page: source?.page ?? null,
      sha256,
      existingEligible: source?.policy === true,
      localOnly: !cloudEligible,
      cloudEligible,
      consent,
      originalAvailable: authored || official || (kept && image) ? !!image : null,
      withheld: !permitted,
      structured: !!structured,
      image: !!original,
      structuredSha256: structured
        ? createHash("sha256").update(JSON.stringify(structured)).digest("hex")
        : null,
      verifiedBy: verified?.verifiedBy ?? null,
      kind: verified?.data.kind ?? null,
    },
  };
}

/**
 * The charts of the practice bank. The picture follows the owner's two switches, like every picture Atlas drew.
 *
 * Their figures as data (VisualV2) have rules of their own: for the reviewer on this server when this one chart has
 * a reviewed row. The package itself is delivered as "staged", which is refused here; the contract keeps the disputed
 * indicator staged for good. An external reviewer may get the data of one kind of chart, the illustrations Atlas made
 * up itself, with an owner's approval of this chart and the learner's consent. World Bank and Gapminder figures reach
 * it only as far as the picture shows them. See docs/phase10e-activation-plan.md.
 */
function practiceEvidence(source: Source, image: { data: Buffer; mime: string } | null, sha256: string | null, caps: Capabilities, consent: boolean, localEnabled: boolean, atlasEnabled: boolean) {
  const cloudEligible = !!image && pictureMayLeave(source.origin, source.policy, atlasEnabled);
  const permitted = caps.external ? cloudEligible && consent : localEnabled;
  const original = permitted && caps.image ? image : null;
  const parsed = visualV2.safeParse(source.metadata);
  const r = parsed.success ? parsed.data : null;
  const verified =
    r && r.promptId === source.promptId && r.version === source.version && r.sha256 === sha256 && source.digest === sha256 ? r : null;
  // The two reviewed forms. Anything else, data that also claims a permission for its picture included, is nobody's.
  const here = verified?.policy.processing === "local" && verified.policy.localOnly;
  const both = verified?.policy.processing === "approved" && verified.source.dataset === "atlas_illustrative" && verified.policy.cloudStructured && !verified.policy.cloudImage;
  const described = permitted && (caps.external ? both && source.approved : here || both);
  const structured: VisualEvidence["data"] | null =
    described && verified && JSON.stringify(verified.data).length <= 6000 ? verified.data : null;
  return {
    original,
    structured,
    audit: {
      promptId: source.promptId as string | null,
      origin: source.origin,
      classification: "practice_data",
      version: source.version as string | null,
      asset: source.asset as string | null,
      page: source.page,
      sha256,
      existingEligible: false,
      localOnly: !cloudEligible,
      cloudEligible,
      consent,
      originalAvailable: sha256 ? true : null,
      withheld: !permitted,
      structured: !!structured,
      image: !!original,
      structuredSha256: structured ? createHash("sha256").update(JSON.stringify(structured)).digest("hex") : null,
      verifiedBy: structured ? (verified?.verifiedBy ?? null) : null,
      kind: structured ? structured.kind : null,
    },
  };
}

type ReviewRow = {
  role: string;
  status: string;
  provider: string;
  usage?: { sawVisual?: boolean; audioBytes?: number; evidence?: ReturnType<typeof selectEvidence>["audit"] };
  output?: { criteria?: { criterion: string; band: number | null }[]; visualUncertain?: boolean };
};
export function disclosure(skill: string, area: string, status: string, runs: ReviewRow[]): DisclosureV1 {
  const reviews = runs.filter((r) => r.role.startsWith("review:") && r.status === "completed");
  const bands = new Map<string, Set<number>>();
  for (const r of reviews)
    for (const c of r.output?.criteria ?? []) {
      if (typeof c.band !== "number") continue;
      const values = bands.get(c.criterion) ?? new Set<number>();
      bands.set(c.criterion, values.add(c.band));
    }
  return {
    v: 1,
    unofficial: true,
    partial: !["completed", "completed_with_uncertainty"].includes(status),
    disagreement: [...bands.values()].some((s) => s.size > 1),
    pronunciationLimited: skill === "speaking",
    reviewers: reviews.map(({ provider, usage, output }) => {
      const relevant = area === "Academic Writing Task 1";
      const e = usage?.evidence;
      const received: DisclosureV1["reviewers"][number]["received"] = ["text"];
      if (relevant && (e?.image || usage?.sawVisual)) received.push("image");
      if (relevant && e?.structured) received.push("structured");
      if (usage?.audioBytes) received.push("audio");
      const supplied = received.includes("image") || received.includes("structured");
      return {
        provider,
        received,
        originalAvailable: relevant ? (e?.originalAvailable ?? (supplied ? true : null)) : null,
        visual: !relevant
          ? "not_applicable"
          : supplied
            ? output?.visualUncertain
              ? "uncertain"
              : "supplied"
            : e?.withheld
              ? "withheld"
              : "unavailable",
        canVerifyVisual: supplied && !output?.visualUncertain,
      };
    }),
  };
}

// Pin the six previously authorized source/prompt/PDF/page combinations across re-publications.
const officialPages = new Set([
  "331369655921f37709e2f2f374705704ccdc35476db38b1130bbe9a212142814",
  "524bf300cffd82534db8deac070e9a953e47e89dc483944f8c64442cd71a689e",
  "851390505982e7fc27e1e26157de6da27640fd24818ad79d0a6591fc0241ccd1",
  "a84b4ed74ee785df02e8b5e5c301487290b07fd8ccdd824bfe917510233ba711",
  "b4f4b81adba013694e356e45b1f1b821fbb5c2dbb20719bd6a8f137c25ad5887",
  "c820ec288478dbba26c3894b1233ead17e39e5878a38ea08a514f422d7b36ac6",
]);
export function approvedPage(s: Source) {
  return officialPages.has(
    createHash("sha256").update([s.origin, s.promptId, s.asset, s.page].join(":")).digest("hex"),
  );
}
