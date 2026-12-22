import { z } from "zod";

const label = z
  .string()
  .min(1)
  .max(180)
  .refine((s) => s.trim() === s);
const digest = z
  .string()
  .regex(/^[0-9a-f]{64}$/)
  .refine((s) => !/^0+$/.test(s));
const unique = (a: string[]) => new Set(a).size === a.length;
const labels = z.array(label).max(100).refine(unique);
const panel = z.strictObject({
  id: label,
  kind: z.enum(["bar", "table", "line", "pie"]),
  axes: z
    .array(z.strictObject({ id: label, unit: label, scale: label }))
    .min(1)
    .max(8),
  series: z
    .array(
      z.strictObject({
        label,
        indicator: label.nullable(),
        axis: label,
        unit: label,
        points: z
          .array(
            z.strictObject({
              category: label.nullable(),
              period: label.nullable(),
              value: z.number().nullable(),
            }),
          )
          .min(1)
          .max(150),
      }),
    )
    .min(1)
    .max(80),
});
export const visualV2 = z
  .strictObject({
    v: z.literal(2),
    origin: z.literal("atlas-practice"),
    promptId: label,
    canonicalId: label,
    version: digest,
    sha256: digest,
    verifiedBy: label,
    source: z.strictObject({
      dataset: z.enum(["world_bank_wdi", "gapminder", "atlas_illustrative"]),
      version: label,
      inputSha256: digest,
      key: label,
      indicators: labels,
      classification: z.enum(["empirical", "authored_illustrative"]),
      attribution: z.string().trim().min(1),
      notices: z.array(z.string().min(1)),
      transformations: z.array(z.string().trim().min(1)).min(1),
    }),
    policy: z.strictObject({
      processing: z.enum(["staged", "local", "approved"]),
      cloudImage: z.boolean(),
      cloudStructured: z.boolean(),
      localOnly: z.boolean(),
    }),
    data: z.discriminatedUnion("kind", [
      z.strictObject({
        kind: z.enum(["line", "bar", "pie", "table", "mixed"]),
        categories: labels,
        periods: labels,
        panels: z.array(panel).min(1).max(10),
      }),
      z.strictObject({
        kind: z.literal("map"),
        periods: labels,
        relationships: z
          .array(z.tuple([label, label, label]))
          .min(1)
          .max(100),
      }),
      z.strictObject({ kind: z.literal("process"), stages: z.array(label).min(2).max(80), direction: label }),
    ]),
  })
  .superRefine(({ source: s, policy: p, data: d }, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    const empirical = s.dataset !== "atlas_illustrative";
    if (empirical !== (s.classification === "empirical") || empirical !== !!s.indicators.length)
      fail("Dataset, classification and indicators disagree");
    const cloud = p.cloudImage || p.cloudStructured;
    if (p.localOnly === cloud || (cloud && p.processing !== "approved")) fail("Inconsistent cloud scope");
    if (s.indicators.includes("EG.CFT.ACCS.ZS") && p.processing !== "staged") fail("Pending source review");
    if (!("panels" in d)) {
      if (empirical) fail("Expected data panels");
      return;
    }
    if (!unique(d.panels.map((x) => x.id)) || (d.kind === "mixed" && d.panels.length < 2))
      fail("Invalid panel layout");
    const used = new Set<string>();
    for (const x of d.panels) {
      if (d.kind !== "mixed" && d.kind !== x.kind) fail("Wrong panel kind");
      if (
        !unique(x.axes.map((a) => a.id)) ||
        !unique(x.series.map((y) => JSON.stringify([y.label, y.indicator, y.axis])))
      )
        fail("Ambiguous axis or series");
      for (const y of x.series) {
        if (x.axes.find((a) => a.id === y.axis)?.unit !== y.unit) fail("Missing axis or unit mismatch");
        if (y.indicator !== null) used.add(y.indicator);
        if (empirical !== (y.indicator !== null)) fail("Invalid series indicator");
        if (!unique(y.points.map((t) => JSON.stringify([t.category, t.period])))) fail("Duplicate point");
        for (const t of y.points) {
          if (
            (!t.category && !t.period) ||
            (t.category && !d.categories.includes(t.category)) ||
            (t.period && !d.periods.includes(t.period))
          )
            fail("Invalid point coordinates");
        }
      }
    }
    if (used.size !== s.indicators.length || s.indicators.some((i) => !used.has(i)))
      fail("Unmatched indicator");
  });
export type VisualV2 = z.infer<typeof visualV2>;
