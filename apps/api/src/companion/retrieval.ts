import type { PassageV1 } from "../../../../packages/contracts/ai";
import { rows, sql } from "../../../../packages/database";

/** The shared, learner-scoped retrieval (packages/ai/tutor.ts). This file only makes its results readable. */
export { retrieveTutor as retrieve } from "../../../../packages/ai/tutor";

/** What PassageV1 does not carry: where a passage came from. */
export const originOf = async (ids: string[]) =>
  new Map((ids.length ? await rows<{ id: string; record: string; source: string }>(sql`select id, record, source from knowledge_chunks where id = any(${`{${ids.join(",")}}`}::text[])`) : []).map((r) => [r.id, r]));

/** The flat study notes of Phase 10C begin with lines for the index (visibility, ids, thresholds). A reader needs the rest. */
const INDEX_LINE = /^(Visibility|Canonical ID|Weakness ID|Evidence threshold|Mode|Related course lessons|Related verified|Existing Atlas resources|Follow-up Atlas resources|Answer policy)\b[^\n]*\n?/gm;
export const readable = (p: Pick<PassageV1, "locator" | "title" | "content">) =>
  p.locator.startsWith("p10c:")
    ? { title: p.title.replace(/^(Academic Writing TASK\d|Speaking \(\w+\)|Academic (Grammar|Vocabulary) Remediation|Remediation Pattern) · /, "").replace(/ \([a-z]+(-\w+)?\)$/, ""), locator: "Atlas study notes", content: p.content.replace(INDEX_LINE, "").replace(/^Passage evidence \([^)]*\):/gm, "Sentence found by software:").trim() }
    : { title: p.title, locator: p.locator, content: p.content };
