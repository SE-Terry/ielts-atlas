import { expect, it } from "vitest";
import { visualV2 } from "./visual-v2";

const sample = () => ({
  v: 2,
  origin: "atlas-practice",
  promptId: "synthetic",
  canonicalId: "canonical-demo",
  version: "a".repeat(64),
  sha256: "b".repeat(64),
  verifiedBy: "fixture",
  source: {
    dataset: "world_bank_wdi",
    version: "demo",
    inputSha256: "c".repeat(64),
    key: "demo",
    indicators: ["POWER", "SHARE"],
    classification: "empirical",
    attribution: "Synthetic fixture",
    notices: [],
    transformations: ["Round to one decimal"],
  },
  policy: { processing: "staged", localOnly: true, cloudImage: false, cloudStructured: false },
  data: {
    kind: "mixed",
    categories: ["North"],
    periods: ["2000", "2020"],
    panels: ["kWh per person", "% of output"].map((unit, i) => ({
      id: String(i),
      kind: i ? "table" : "bar",
      axes: [{ id: "value", unit, scale: "linear" }],
      series: [
        {
          label: "North",
          indicator: i ? "SHARE" : "POWER",
          axis: "value",
          unit,
          points: [
            { category: "North", period: "2000", value: i ? null : 0 },
            { category: "North", period: "2020", value: i ? 40 : 800 },
          ],
        },
      ],
    })),
  },
});
it("round trips distinct panel units, missing values and zero", () => {
  const x = sample();
  expect(visualV2.parse(JSON.parse(JSON.stringify(x)))).toEqual(x);
});
it("rejects ambiguous data, extra fields and unauthorized claims", () => {
  const reject = (change: (x: ReturnType<typeof sample>) => void) => {
    const x = sample();
    change(x);
    expect(visualV2.safeParse(x).success).toBe(false);
  };
  reject((x) => (x.data.panels[1].series[0].unit = "kWh per person"));
  reject((x) => (x.data.panels[0].series[0].axis = "unknown"));
  reject((x) => (x.data.panels[0].series[0].points[0].value = Infinity));
  reject((x) => (x.data.panels[0].series[0].points[0].period = "2020"));
  reject((x) => x.data.panels.pop());
  reject((x) => (x.policy.cloudImage = true));
  reject((x) => Object.assign(x, { owner: "client" }));
  reject((x) => (x.sha256 = "0".repeat(64)));
});
it("quarantines the disputed indicator even locally", () => {
  const x = sample();
  x.source.indicators[0] = x.data.panels[0].series[0].indicator = "EG.CFT.ACCS.ZS";
  expect(visualV2.safeParse(x).success).toBe(true);
  x.policy.processing = "local";
  expect(visualV2.safeParse(x).success).toBe(false);
});
