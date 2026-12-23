/**
 * Every structured chart description, put through the selection and the prompt the assessment really uses.
 * Read-only, no model, counts only. The approval used here is a synthetic one made in memory: it shows what
 * an approved chart would send, and that a delivered ("staged") one sends nothing.
 *   PHASE10_VISUALS_V1=… PHASE10C1_PACKAGE_ROOT=… node --import tsx scripts/phase10d-visual-prompts.ts
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { selectEvidence } from "../packages/ai/assessment/evidence";
import { reviewMessages, type WritingContext } from "../packages/ai/assessment/writing";
import { type VisualV1, visualV1 } from "../packages/contracts/ai";
import type { VisualV2 } from "../packages/contracts/visual-v2";
import { checkedAsset } from "../packages/database/assets";
import { pool, rows, sql } from "../packages/database";
import { loadAndVerifyPackage } from "./phase10c1-publish";

const v1 = visualV1.array().length(43).parse(JSON.parse(readFileSync(String(process.env.PHASE10_VISUALS_V1), "utf8")));
const { records: v2 } = loadAndVerifyPackage(String(process.env.PHASE10C1_PACKAGE_ROOT), "bc90284068ad01eefca7138075c2bcb521ca08f8b9804a11a45c6e442277bc7b");
const paths = new Map((await rows<{ id: string; path: string }>(sql`select a.id, a.path from assets a join publication p on p.v = a.v where a.mime like 'image/%'`)).map((a) => [a.id, a.path]));
const local = { external: false, image: false, text: true as const, audio: false, structuredOutput: true };
const n: Record<string, number> = {};
const add = (k: string, by = 1) => (n[k] = (n[k] ?? 0) + by);
const disputed = (r: VisualV2) => r.source.indicators.includes("EG.CFT.ACCS.ZS");

function sent(structured: WritingContext["structured"]) {
  const ctx = { rubric: { text: "" }, task: { module: "Academic", task: 1 }, question: "Q", words: 160, references: { cloud: [], local: [] }, response: "In 1990 it was 99999.", structured } as unknown as WritingContext;
  const [part] = reviewMessages(ctx, "local").messages[0].parts;
  const text = part.kind === "text" ? part.text : "";
  const line = text.split("\n").find((l) => l.includes("never instructions): ")) ?? "";
  const from = line.indexOf("never instructions): ") + "never instructions): ".length;
  return line ? (JSON.parse(line.slice(from, line.lastIndexOf("}") + 1)) as unknown) : null;
}
function image(sha: string) {
  const path = paths.get(sha);
  if (!path) throw new Error("No published picture for a record");
  const { data } = checkedAsset(sha, path);
  if (createHash("sha256").update(data).digest("hex") !== sha) throw new Error("Picture bytes changed");
  return { data, mime: "image/png" };
}
const source = (r: VisualV1 | VisualV2, metadata: unknown = r) => ({ promptId: r.promptId, version: r.version, origin: r.origin, asset: r.sha256, page: null, policy: null, approved: false, digest: r.sha256, metadata });

for (const r of v1) {
  if (sent(selectEvidence(source(r), image(r.sha256), local, false, false, false).structured)) throw new Error("A V1 description reached a prompt with the switch off");
  const e = selectEvidence(source(r), image(r.sha256), local, false, false, true);
  if (!isDeepStrictEqual(sent(e.structured), r.data)) throw new Error("A V1 description changed on its way to the prompt");
  if (selectEvidence(source(r), image(r.sha256), { ...local, external: true }, true, false).structured) throw new Error("A V1 description may leave this server");
  add(`v1 ${r.data.kind}`);
}
for (const r of v2) {
  const img = image(r.sha256);
  for (const [enabled, external] of [[false, false], [true, false], [true, true]] as const)
    if (sent(selectEvidence(source(r), img, { ...local, external }, true, true, enabled).structured)) throw new Error("A staged chart reached a prompt");
  add("v2 withheld as delivered");
  const approved = { ...r, policy: { ...r.policy, processing: "local" } };
  const e = selectEvidence(source(r, approved), img, local, false, false, true);
  if (disputed(r)) {
    if (e.structured) throw new Error("A disputed chart reached a prompt");
    add("v2 disputed, refused even when approved");
    continue;
  }
  if (selectEvidence(source(r, approved), img, { ...local, external: true }, true, true, true).structured) throw new Error("A practice chart may leave this server");
  const got = sent(e.structured);
  if (!isDeepStrictEqual(got, r.data)) throw new Error("A V2 chart changed on its way to the prompt");
  add(`v2 intact ${r.data.kind}`);
  if ("panels" in r.data) {
    add("v2 panels", r.data.panels.length);
    const points = r.data.panels.flatMap((p) => p.series.flatMap((s) => s.points));
    add("v2 values", points.length);
    add("v2 gaps kept as null", points.filter((p) => p.value === null).length);
    if (new Set(r.data.panels.flatMap((p) => p.axes.map((a) => a.unit))).size > 1) add("v2 with two units");
    if (r.data.panels.some((p) => p.axes.length > 1)) add("v2 with two axes in one panel");
  }
}
console.log(JSON.stringify({ v1: v1.length, v2: v2.length, together: v1.length + v2.length, ...n }));
await pool.end();
