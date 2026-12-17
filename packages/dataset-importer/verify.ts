import { writeFileSync } from "node:fs";
import { deepStrictEqual, equal } from "node:assert/strict";
import { pool, db, sql, rows, log } from "../database";
import { stage } from "./index";
try {
  const { v, manifest, tables } = stage();
  const checks = await db.transaction(
    async (tx) => {
      const [active] = await rows(
        sql`select v,manifest,pg_database_size(current_database())::int bytes from publication join versions using(v)`,
        tx,
      );
      equal(active.v, v);
      deepStrictEqual(active.manifest, manifest);
      const counts: Record<string, number> = {};
      for (const [name, count] of Object.entries(manifest.counts)) {
        const [actual] = await rows(
          sql`select count(*)::int total from ${sql.identifier(name)} where v=${v}`,
          tx,
        );
        equal(actual.total, count, name);
        counts[name] = count;
      }
      const prompts = await rows(
        sql`select skill,count(*)::int source_rows,count(distinct canonical_id)::int canonical,count(*) filter(where not ready)::int incomplete_rows,count(distinct canonical_id) filter(where ready)::int ready_canonical from prompts where v=${v} group by skill order by skill`,
        tx,
      );
      const positions = await rows(
        sql`select area,count(distinct s.id)::int sections,count(i.id)::int positions,count(distinct s.test_id)::int papers from sections s join blocks b on b.section_id=s.id and b.v=s.v join items i on i.v=b.v and i.group_id=b.id where s.v=${v} group by area order by area`,
        tx,
      );
      const matches = await rows(
        sql`select status,count(*)::int entries from vocabulary where v=${v} group by status order by status`,
        tx,
      );
      const assets = await rows(
        sql`select delivery,count(*)::int files,sum(size)::int bytes from assets where v=${v} group by delivery order by delivery`,
        tx,
      );
      const refs = await rows(
        sql`select id,canonical_id,source,asset,original_id from prompts where v=${v}`,
        tx,
      );
      const indexed = new Map(refs.map((r) => [r.id, r]));
      for (const { id, canonical_id, source, asset, original_id } of tables.prompts)
        deepStrictEqual(indexed.get(id), { id, canonical_id, source, asset, original_id });
      const [integrity] = await rows(
        sql`select
 (select count(*)::int from pg_constraint where contype='f' and not convalidated) invalid_fks,
 (select count(*)::int from documents where v=${v} and source='legacy-msg' and (filename is not null or origin is not null)) local_paths,
 (select count(*)::int from sources where v=${v} and id='ielts-passport') restricted_sources,
 (select count(*)::int from prompts where v=${v} and area='Academic Writing Task 1' and ready and asset is null) missing_visuals`,
        tx,
      );
      for (const check of Object.values(integrity)) equal(check, 0);
      return {
        v,
        counts,
        database_bytes: active.bytes,
        prompts,
        positions,
        matches,
        assets,
        integrity,
        verified_prompt_links: refs.length,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
  writeFileSync(
    "reports/phase3-validation-report.json",
    JSON.stringify({ passed: true, ...checks }, null, 2),
  );
  log.info({ v }, "Validation passed");
} catch {
  writeFileSync("reports/phase3-validation-report.json", JSON.stringify({ passed: false }));
  log.error(
    "Catalog validation failed. Check the published manifest, source files and relational constraints.",
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
