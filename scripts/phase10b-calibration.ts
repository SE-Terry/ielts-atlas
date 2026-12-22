import { readFileSync } from "node:fs";
import { evaluate, type Evaluation } from "../packages/ai/calibration";

// Aggregate the private Phase 5 export without exporting any individual script or score.
const data = JSON.parse(readFileSync(process.argv[2], "utf8"));
const cases: Evaluation[] = data.perScript.map((s: Record<string, unknown>, i: number) => ({
  reference: {
    heldOut: data.set.heldOut,
    kind: "complete",
    task: String(s.area).endsWith("1") ? "writing1" : "writing2",
    records: [String(i)],
    overall: s.published,
  },
  reviews: ["local", "gemini", "consolidated"].map((provider) => ({
    provider,
    band: s[provider] ?? undefined,
    invalid: s[provider] == null,
  })),
}));
console.log(
  JSON.stringify({
    all: evaluate(cases),
    tasks: ["writing1", "writing2"].map((task) => evaluate(cases.filter((c) => c.reference.task === task))),
  }),
);
