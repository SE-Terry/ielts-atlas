/** Offline shape and inventory checks only. No database, policy writes or AI. */
import { readFileSync } from "node:fs";
import { visualV2, type VisualV2 } from "../packages/contracts/visual-v2";
import { catalogueVersion } from "../packages/ai/education-access";

const rows: unknown = JSON.parse(readFileSync(process.argv[2], "utf8"));
if (!Array.isArray(rows) || rows.length !== 1014) throw Error("Expected 1014 records");
const prompts = new Set<string>();
const images = new Set<string>();
const counts: Record<string, number> = {};
function count(key: string) {
  counts[key] = (counts[key] ?? 0) + 1;
}
function inspect(x: VisualV2) {
  if (
    x.version !== catalogueVersion ||
    x.policy.processing !== "staged" ||
    !x.policy.localOnly ||
    x.policy.cloudImage ||
    x.policy.cloudStructured
  )
    throw Error("Publication or staging mismatch");
  prompts.add(x.promptId);
  images.add(x.sha256);
  count(x.data.kind);
  count(x.source.dataset);
  if (x.source.indicators.includes("EG.CFT.ACCS.ZS")) count("quarantine");
  if (x.source.dataset === "world_bank_wdi" && x.data.kind === "mixed") {
    count("wdiMixed");
    if (x.data.panels.length !== 2 || x.data.panels[0].kind !== "bar" || x.data.panels[1].kind !== "table")
      throw Error("Expected WDI bar and table");
    if (new Set(x.data.panels.flatMap((p) => p.series.map((s) => s.unit))).size > 1) count("dualUnit");
  }
}
for (const [i, row] of rows.entries()) {
  const result = visualV2.safeParse(row);
  if (!result.success)
    throw Error(`Invalid record ${i}: ${result.error.issues.map((e) => e.path.join(".")).join(",")}`);
  inspect(result.data);
}
if (prompts.size !== 1014 || images.size !== 1014) throw Error("Duplicate prompt or asset");
for (const [k, n] of Object.entries({
  line: 264,
  bar: 263,
  table: 263,
  pie: 88,
  mixed: 116,
  map: 10,
  process: 10,
  world_bank_wdi: 914,
  gapminder: 48,
  atlas_illustrative: 52,
  quarantine: 9,
  wdiMixed: 100,
  dualUnit: 80,
}))
  if (counts[k] !== n) throw Error(`Count mismatch for ${k}`);
console.log(counts);
