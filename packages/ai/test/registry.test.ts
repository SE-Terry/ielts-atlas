import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Throwaway database with synthetic descriptor rows (the official text is not in Git).
const admin = new Pool({ connectionString: process.env.DATABASE_URL });
const url = new URL(String(process.env.DATABASE_URL));
if (!["127.0.0.1", "localhost"].includes(url.hostname)) throw Error("Use local PostgreSQL");
const database = `atlas_test_${randomUUID().replaceAll("-", "")}`;
url.pathname = `/${database}`;
process.env.DATABASE_URL = url.href;

let store: typeof import("../../database");
let reg: typeof import("../assessment/registry");

const W1 = ["task_achievement", "coherence_cohesion", "lexical_resource", "grammatical_range_accuracy"];
const W2 = ["task_response", "coherence_cohesion", "lexical_resource", "grammatical_range_accuracy"];
const SP = ["fluency_coherence", "lexical_resource", "grammatical_range_accuracy", "pronunciation"];

async function seed(id: string, skill: "writing" | "speaking", active: boolean, tasks: [string, string[]][], skip?: [string, string, number]) {
  const { sql, rows } = store;
  await rows(sql`insert into rubric_versions(id, skill, version, source_document, source_sha256, extractor, content_sha256, validation, active)
    values(${id}, ${skill}, ${`v-${id}`}, 'doc', 'sha', 'test', 'c', '[]', ${active})`);
  for (const [task, crits] of tasks)
    for (const criterion of crits)
      for (let band = 0; band <= 9; band++) {
        if (skip && skip[0] === task && skip[1] === criterion && skip[2] === band) continue;
        const paragraphs =
          band === 0
            ? [{ text: "Band zero applies to every criterion.", bold: [], module: null }]
            : [
                { text: `${criterion} ${band} shared line. A limiting feature.`, bold: ["A limiting feature."], module: null },
                { text: `(Academic) ${criterion} ${band} academic line.`, bold: [], module: "academic" },
                { text: `(General Training) ${criterion} ${band} letter line.`, bold: [], module: "general_training" },
              ];
        await rows(sql`insert into rubric_descriptors(rubric_id, task, criterion, band, paragraphs, spans_all_criteria, page, bbox, verification)
          values(${id}, ${task}, ${criterion}, ${band}, ${JSON.stringify(paragraphs)}, ${band === 0}, 1, '{0,0,1,1}', 'test')`);
      }
}

beforeAll(async () => {
  await admin.query(`create database ${database}`);
  store = await import("../../database");
  await (await import("../../database/migrate")).migrate();
  reg = await import("../assessment/registry");
  await seed("writing-old", "writing", false, [["task1", W1], ["task2", W2]]);
  await seed("writing-new", "writing", true, [["task1", W1], ["task2", W2]]);
  await seed("speaking-new", "speaking", true, [["speaking", SP]], ["speaking", "pronunciation", 3]);
}, 60_000);
afterAll(async () => {
  await store?.pool.end();
  await admin.query(`drop database if exists ${database} with (force)`);
  await admin.end();
});

describe("official rubric registry", () => {
  it("returns the active version only, with the task's own criteria in order and bands 9 to 0", async () => {
    const r = await reg.officialRubric({ skill: "writing", task: 2, module: "Academic" });
    expect(r.id).toBe("writing-new");
    expect(r.criteria.map((c) => c.criterion)).toEqual(W2);
    expect(r.criteria[0].bands.map((b) => b.band)).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
    const t1 = await reg.officialRubric({ skill: "writing", task: 1, module: "Academic" });
    expect(t1.criteria[0].criterion).toBe("task_achievement");
  });

  it("keeps a module's own labelled lines and drops the other module's", async () => {
    const ac = reg.rubricText(await reg.officialRubric({ skill: "writing", task: 1, module: "Academic" }));
    const gt = reg.rubricText(await reg.officialRubric({ skill: "writing", task: 1, module: "General Training" }));
    expect(ac).toContain("academic line");
    expect(ac).not.toContain("letter line");
    expect(gt).toContain("letter line");
    expect(gt).not.toContain("academic line");
    expect(ac).toContain("shared line");
    expect(gt).toContain("shared line");
  });

  it("renders text verbatim with bold runs marked and a merged band 0 shown once", async () => {
    const t = reg.rubricText(await reg.officialRubric({ skill: "writing", task: 2, module: "General Training" }));
    expect(t).toContain("Band 7: task_response 7 shared line. **A limiting feature.**");
    expect(t.match(/Band 0 \(all criteria\)/g)).toHaveLength(1);
    const only = reg.rubricText(await reg.officialRubric({ skill: "writing", task: 2, module: "Academic" }), { criteria: ["lexical_resource"], bands: [6] });
    expect(only).toContain("Band 6: lexical_resource 6");
    expect(only).not.toContain("task_response");
    expect(only).not.toContain("Band 7:");
  });

  it("refuses an incomplete rubric instead of assessing with gaps", async () => {
    await expect(reg.officialRubric({ skill: "speaking" })).rejects.toThrow(/incomplete.*pronunciation 3/);
  });

  it("refuses when nothing is imported", async () => {
    await store.rows(store.sql`update rubric_versions set active = false where skill = 'writing'`);
    await expect(reg.officialRubric({ skill: "writing", task: 2, module: "Academic" })).rejects.toThrow(/none imported/);
    await store.rows(store.sql`update rubric_versions set active = true where id = 'writing-new'`);
  });

  it("allows only one active version per skill", async () => {
    await expect(store.rows(store.sql`update rubric_versions set active = true where id = 'writing-old'`)).rejects.toThrow();
  });
});
