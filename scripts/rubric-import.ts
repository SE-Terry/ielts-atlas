// Import the reconstructed band descriptors (from `python -m ielts_kb.rubric`) into the
// registry tables and make them the active version. Idempotent: re-importing the same
// content is a no-op; different content for the same rubric id is refused.
// Usage: node --env-file=.env --import tsx scripts/rubric-import.ts <extracted.json> <validation.json>
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { z } from "zod";
import { db, pool, rows, sql } from "../packages/database";

const paragraph = z.object({ text: z.string().min(1), bold: z.array(z.string()), module: z.enum(["academic", "general_training"]).nullable() });
const descriptor = z.object({
  skill: z.enum(["writing", "speaking"]),
  task: z.enum(["task1", "task2"]).nullable(),
  criterion: z.string(),
  band: z.number().int().min(0).max(9),
  spansAllCriteria: z.boolean(),
  paragraphs: z.array(paragraph).min(1),
  page: z.number().int().positive(),
  bbox: z.array(z.number()).length(4),
});
const extracted = z.object({
  extractor: z.string(),
  rubrics: z.array(z.object({ rubric: z.string(), skill: z.enum(["writing", "speaking"]), version: z.string(), document: z.string(), sourceSha256: z.string().length(64), assetPath: z.string(), descriptors: z.array(descriptor) })),
});
const validation = z.object({ extractedFileSha256: z.string().length(64), passed: z.boolean(), checks: z.array(z.object({ check: z.string(), ok: z.boolean() }).passthrough()), rubrics: z.array(z.object({ rubric: z.string(), contentSha256: z.string() }).passthrough()) });

const [file, reportFile] = process.argv.slice(2);
if (!file || !reportFile) throw new Error("usage: rubric-import.ts <extracted.json> <validation.json>");
const bytes = readFileSync(file);
const data = extracted.parse(JSON.parse(bytes.toString("utf8")));
const report = validation.parse(JSON.parse(readFileSync(reportFile, "utf8")));
if (!report.passed) throw new Error("Validation did not pass; refusing to import");
if (createHash("sha256").update(bytes).digest("hex") !== report.extractedFileSha256) throw new Error("This file is not the extraction that was validated");

const reviewed = new Set(["writing|task2|2|task_response", "writing|task2|1|task_response", "speaking|null|7|fluency_coherence"]);
await db.transaction(async (tx) => {
  for (const r of data.rubrics) {
    const content = report.rubrics.find((x) => x.rubric === r.rubric)?.contentSha256;
    if (!content) throw new Error(`${r.rubric}: not in the validation report`);
    const [existing] = await rows<{ content_sha256: string }>(sql`select content_sha256 from rubric_versions where id = ${r.rubric}`, tx);
    if (existing && existing.content_sha256 !== content) throw new Error(`${r.rubric}: already imported with different content; give the new extraction a new rubric id`);
    if (!existing) {
      await tx.execute(sql`insert into rubric_versions(id, skill, version, source_document, source_sha256, extractor, content_sha256, validation)
        values(${r.rubric}, ${r.skill}, ${r.version}, ${r.document}, ${r.sourceSha256}, ${data.extractor}, ${content}, ${JSON.stringify(report.checks.filter((c) => c.check.startsWith(r.rubric) || !c.check.includes("band-descriptors")).map(({ check, ok }) => ({ check, ok })))})`);
      for (const d of r.descriptors) {
        const verification = reviewed.has(`${d.skill}|${d.task}|${d.band}|${d.criterion}`)
          ? "layout-extracted; region cross-check difference reviewed on the rendered page"
          : "layout-extracted; region cross-check exact";
        await tx.execute(sql`insert into rubric_descriptors(rubric_id, task, criterion, band, paragraphs, spans_all_criteria, page, bbox, verification)
          values(${r.rubric}, ${d.task ?? "speaking"}, ${d.criterion}, ${d.band}, ${JSON.stringify(d.paragraphs)}, ${d.spansAllCriteria}, ${d.page}, ${`{${d.bbox.join(",")}}`}::real[], ${verification})`);
      }
    }
    await tx.execute(sql`update rubric_versions set active = (id = ${r.rubric}) where skill = ${r.skill}`);
    const [{ n }] = await rows<{ n: number }>(sql`select count(*)::int n from rubric_descriptors where rubric_id = ${r.rubric}`, tx);
    console.log(`${r.rubric}: ${existing ? "already imported" : "imported"}, ${n} descriptors, active`);
  }
});
await pool.end();

