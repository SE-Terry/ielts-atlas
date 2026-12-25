import { z } from "zod";
import { visualV2 } from "./visual-v2";

/** Google Gemini rests because a shared limit of this site is used up. The AI on this server works on. */
export const geminiPause = z.object({ until: z.string(), reason: z.enum(["day", "month"]) });
export type GeminiPause = z.infer<typeof geminiPause>;
export { visualV2, type VisualV2 } from "./visual-v2";

export type PurposeV1 =
  "writing" | "speaking" | "tutor" | "education" | "textbook" | "vocabulary" | "enrichment" | "benchmark";
export type AuthorityV1 = { owner: string; subject: string; cloudConsent: boolean; localOnly: boolean };
export type DecisionV1 = {
  providers: ("local" | "gemini")[];
  reason: "formal" | "single" | "deterministic" | "unavailable";
};
export type RetrievalV1 = { query: string; authority: AuthorityV1; external: boolean; ids?: string[] };
export type ReferenceV1 = {
  id: string;
  version: string;
  title: string;
  locator: string;
  kind: string;
  localOnly: boolean;
};
export type PassageV1 = ReferenceV1 & { content: string };

const label = z.string().trim().min(1).max(120);
const labels = z.array(label).max(80);
export const visualV1 = z.strictObject({
  v: z.literal(1),
  promptId: label,
  version: label,
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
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
    z.strictObject({ kind: z.literal("process"), stages: labels.min(2), direction: label }),
  ]),
});
export type VisualV1 = z.infer<typeof visualV1>;
export const visualEvidence = z.discriminatedUnion("v", [visualV1, visualV2]);
export type VisualEvidence = z.infer<typeof visualEvidence>;
export const disclosureV1 = z.object({
  v: z.literal(1),
  unofficial: z.literal(true),
  partial: z.boolean(),
  disagreement: z.boolean(),
  pronunciationLimited: z.boolean(),
  reviewers: z.array(
    z.object({
      provider: z.string(),
      originalAvailable: z.boolean().nullable(),
      received: z.array(z.enum(["text", "image", "structured", "audio"])),
      visual: z.enum(["unavailable", "withheld", "uncertain", "supplied", "not_applicable"]),
      canVerifyVisual: z.boolean(),
    }),
  ),
});
export type DisclosureV1 = z.infer<typeof disclosureV1>;
export type ClaimV1 = { claim: string; verdict: "verified" | "contradicted" | "unverifiable"; basis: string };
export type TutorEventV1 = { v: 1; id: string; seq: number } & (
  | { type: "queued" | "generating" | "cancelled" | "complete" }
  | { type: "delta"; text: string }
  | { type: "failed"; reason: "restricted" | "quota" | "unavailable" | "invalid_output" }
);
export const syntheticVisualV1: VisualV1 = {
  v: 1,
  origin: "atlas-academic",
  promptId: "demo",
  version: "demo-v1",
  sha256: "0".repeat(64),
  verifiedBy: "fixture",
  data: { kind: "bar", units: "km", scale: "linear", periods: ["2020"], values: [["Rail", "2020", 42]] },
};
export const syntheticEventsV1: TutorEventV1[] = [
  { type: "queued" },
  { type: "generating" },
  { type: "delta", text: "Compare the units." },
  { type: "complete" },
].map((event, seq) => ({ v: 1, id: "demo", seq, ...event }) as TutorEventV1);
