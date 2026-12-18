import { type Connection, rows, sql } from "../../database";
import { CRITERION_NAMES, SPEAKING_CRITERIA, WRITING_CRITERIA } from "./rubric";

/**
 * Official band descriptors, looked up deterministically from the registry (migration 006,
 * imported by scripts/rubric-import.ts from the layout-aware extraction). Never from search:
 * the rubric is mandatory context and must not depend on the embedding service, ranking, or
 * the token budget for optional material.
 */

export type Module = "Academic" | "General Training";
export type RubricRequest = { skill: "writing"; task: 1 | 2; module: Module } | { skill: "speaking" };

export type OfficialRubric = {
  id: string;
  version: string;
  sourceDocument: string;
  sourceSha256: string;
  skill: "writing" | "speaking";
  task: "task1" | "task2" | "speaking";
  module: Module | null;
  criteria: { criterion: string; name: string; bands: { band: number; paragraphs: { text: string; bold: string[] }[]; spansAll: boolean }[] }[];
};

export class RubricUnavailable extends Error {}

type Row = { rubric_id: string; version: string; source_document: string; source_sha256: string; criterion: string; band: number; paragraphs: { text: string; bold: string[]; module: string | null }[]; spans_all_criteria: boolean };

export async function officialRubric(req: RubricRequest, c?: Connection): Promise<OfficialRubric> {
  const task = req.skill === "speaking" ? "speaking" : req.task === 1 ? "task1" : "task2";
  const found = await rows<Row>(
    sql`select d.rubric_id, v.version, v.source_document, v.source_sha256, d.criterion, d.band, d.paragraphs, d.spans_all_criteria
        from rubric_descriptors d join rubric_versions v on v.id = d.rubric_id
        where v.active and v.skill = ${req.skill} and d.task = ${task}
        order by d.criterion, d.band desc`,
    c,
  );
  const expected = req.skill === "speaking" ? SPEAKING_CRITERIA : WRITING_CRITERIA[req.task];
  const missing = expected.flatMap((cr) => Array.from({ length: 10 }, (_, b) => b).filter((b) => !found.some((r) => r.criterion === cr && r.band === b)).map((b) => `${cr} ${b}`));
  if (!found.length) throw new RubricUnavailable(`Official ${req.skill} descriptors are not in the registry (none imported or none active)`);
  if (missing.length) throw new RubricUnavailable(`Official ${req.skill} descriptors are incomplete in the registry (missing ${missing.slice(0, 4).join(", ")})`);
  // Lines the PDF labels "(Academic)" or "(General Training)" apply to that module only; unlabelled lines apply to both.
  const other = req.skill === "writing" ? (req.module === "Academic" ? "general_training" : "academic") : null;
  return {
    id: found[0].rubric_id,
    version: found[0].version,
    sourceDocument: found[0].source_document,
    sourceSha256: found[0].source_sha256,
    skill: req.skill,
    task,
    module: req.skill === "writing" ? req.module : null,
    criteria: expected.map((criterion) => ({
      criterion,
      name: CRITERION_NAMES[criterion],
      bands: found
        .filter((r) => r.criterion === criterion)
        .map((r) => ({ band: r.band, spansAll: r.spans_all_criteria, paragraphs: r.paragraphs.filter((p) => !other || p.module !== other).map(({ text, bold }) => ({ text, bold })) })),
    })),
  };
}

/** Mark the PDF's bold runs (negative features that limit a rating) as **...**. */
function withBold(p: { text: string; bold: string[] }) {
  let out = p.text;
  for (const b of p.bold) {
    const at = out.indexOf(b);
    if (at >= 0 && !out.slice(Math.max(0, at - 2), at).includes("**")) out = `${out.slice(0, at)}**${b}**${out.slice(at + b.length)}`;
  }
  return out;
}

/**
 * Prompt text for the descriptors, verbatim, one criterion at a time. `bands` limits the
 * bands shown (default: all); `criteria` limits the criteria (for criterion-level passes).
 */
export function rubricText(r: OfficialRubric, opts: { criteria?: string[]; bands?: number[] } = {}) {
  const lines = [
    `Official IELTS ${r.skill === "writing" ? `Writing ${r.task === "task1" ? "Task 1" : "Task 2"}${r.module ? ` (${r.module})` : ""}` : "Speaking"} band descriptors, ${r.version}. Verbatim. A response must fully fit the positive features of a band to be awarded it. **Bold** text marks negative features that limit a rating.`,
  ];
  let merged: string | null = null;
  for (const c of r.criteria.filter((x) => !opts.criteria || opts.criteria.includes(x.criterion))) {
    lines.push(`\n## ${c.name} (${c.criterion})`);
    for (const b of c.bands.filter((x) => !opts.bands || opts.bands.includes(x.band))) {
      const text = b.paragraphs.map(withBold).join(" ");
      if (b.spansAll) {
        merged = `Band ${b.band} (all criteria): ${text}`;
        continue;
      }
      lines.push(`Band ${b.band}: ${text}`);
    }
  }
  if (merged) lines.push(`\n${merged}`);
  return lines.join("\n");
}

export const rubricRef = (r: OfficialRubric) => ({ id: r.id, version: r.version, sourceDocument: r.sourceDocument, sourceSha256: r.sourceSha256, task: r.task, module: r.module });
