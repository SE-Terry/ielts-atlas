/**
 * Phase 10D publication, one repeatable step for one named database: the educational package, the held-out
 * records and the 43 reviewed descriptions of Atlas pictures. Everything is verified against pinned
 * fingerprints first and checked again inside the transaction: any difference leaves the database as it was.
 * A second run changes nothing. The 1,014 recovered practice charts are verified and counted, never written.
 *
 *   DATABASE_URL=… ASSET_ROOT=… EDUCATION_PACKAGE_ROOT=… EDUCATION_OFFSETS_FILE=… PHASE10_VISUALS_V1=… PHASE10C1_PACKAGE_ROOT=… \
 *     node --import tsx scripts/phase10d-publish.ts --database <name> [--check] [--report <file>]
 *
 * --check does everything and then rolls back. Production is refused here; it belongs to Phase 10E.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { catalogueVersion, chunkId, sha256 } from "../packages/ai/education-access";
import { readPackage } from "../packages/ai/education-package";
import { visualV1 } from "../packages/contracts/ai";
import { db, pool, rows, sql } from "../packages/database";
import { checkedAsset } from "../packages/database/assets";
import { loadAndVerifyPackage } from "./phase10c1-publish";

const VISUALS_V1 = "f63131ce4078899119d9e9ef367410353ddfd8dfc2d3d512977e43626da9971a";
const VISUALS_V2 = "bc90284068ad01eefca7138075c2bcb521ca08f8b9804a11a45c6e442277bc7b";
const EXPECTED = { baseline: 22709, package: 1108, localOnly: 929, cloudCandidates: 179, heldOut: 20, visualsV1: 43, visualsV2: 1014, quarantined: 9 };

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
};
const need = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
};
class Checked extends Error {}

async function main() {
  const [{ name }] = await rows<{ name: string }>(sql`select current_database() name`);
  if (name !== arg("--database")) throw new Error(`Connected to ${name}: name that database with --database`);
  if (!/^atlas_(test|e2e|rehearsal)_/.test(name)) throw new Error("Only an isolated database. Production publication is Phase 10E.");

  const lessons = await readPackage(need("EDUCATION_PACKAGE_ROOT"), catalogueVersion, need("EDUCATION_OFFSETS_FILE"));
  const file = readFileSync(need("PHASE10_VISUALS_V1"));
  if (sha256(file) !== VISUALS_V1) throw new Error("The descriptions of the Atlas pictures are not the approved file");
  const visuals = z.array(visualV1).length(EXPECTED.visualsV1).parse(JSON.parse(file.toString("utf8")));
  const recovered = loadAndVerifyPackage(need("PHASE10C1_PACKAGE_ROOT"), VISUALS_V2);
  if (lessons.heldOut.length !== EXPECTED.heldOut) throw new Error("Unexpected number of held-out records");

  const digest = async (query: ReturnType<typeof sql>, tx: Parameters<typeof rows>[1]) =>
    (await rows<{ d: string }>(sql`select coalesce(md5(string_agg(md5(t::text), '' order by md5(t::text))), 'empty') d from (${query}) t`, tx))[0].d;
  const state = async (tx: Parameters<typeof rows>[1]) => ({
    baseline: await digest(sql`select * from knowledge_chunks where locator not like 'p10c:%'`, tx),
    package: await digest(sql`select id, v, source, record, kind, skill, module, task, criteria, topic, cefr, locator, origin, title, content, checksum, permission, local_only, quality from knowledge_chunks where locator like 'p10c:%'`, tx),
    policy: await digest(sql`select * from ai_source_policy`, tx),
    heldOut: await digest(sql`select * from ai_holdout`, tx),
    visuals: await digest(sql`select * from ai_visual_evidence`, tx),
    embeddings: await digest(sql`select e.chunk_id from knowledge_embeddings e join knowledge_chunks k on k.id = e.chunk_id where k.locator not like 'p10c:%'`, tx),
  });

  const written = { chunks: 0, removed: 0, heldOut: 0, visuals: 0 };
  let before = {} as Awaited<ReturnType<typeof state>>, after = before;
  let counts: Record<string, number> = {};
  const check = process.argv.includes("--check");
  try {
    await db.transaction(async (tx) => {
      await rows(sql`select pg_advisory_xact_lock(hashtext('phase10d-publish'))`, tx);
      const [{ v }] = await rows<{ v: string }>(sql`select v from publication for share`, tx);
      if (v !== catalogueVersion) throw new Error("Another catalogue is published");
      before = await state(tx);

      for (const record of lessons.heldOut) written.heldOut += (await rows(sql`insert into ai_holdout(record) values(${record}) on conflict do nothing returning 1`, tx)).length;

      const policy = new Set((await rows<{ source: string }>(sql`select source from ai_source_policy where cloud_eligible`, tx)).map((p) => p.source));
      const held = new Set(lessons.heldOut);
      const keep = lessons.chunks.map((c) => {
        if (held.has(c.record)) throw new Error("A held-out record is in the search material");
        // The package can only narrow a source's permission.
        return { ...c, id: chunkId(c), v, checksum: sha256(c.content), localOnly: c.localOnly || !policy.has(c.source) };
      });
      const list = JSON.stringify(keep);
      const wanted = sql`select * from jsonb_to_recordset(${list}::jsonb) as x(id text, v text, source text, record text, kind text, skill text, module text, task text, criteria jsonb, topic text, cefr text, locator text, origin text, title text, content text, checksum text, permission text, "localOnly" boolean, quality real)`;
      written.removed = (await rows(sql`delete from knowledge_chunks k where k.locator like 'p10c:%' and not exists (select 1 from (${wanted}) w where w.id = k.id) returning 1`, tx)).length;
      written.chunks = (await rows(sql`
        insert into knowledge_chunks as k(id, v, source, record, kind, skill, module, task, criteria, topic, cefr, locator, origin, title, content, checksum, permission, local_only, quality)
        select id, v, source, record, kind, skill, module, task, array(select jsonb_array_elements_text(criteria)), topic, cefr, locator, origin, title, content, checksum, permission, "localOnly", quality from (${wanted}) w
        on conflict (id) do update set v = excluded.v, kind = excluded.kind, skill = excluded.skill, module = excluded.module, task = excluded.task, criteria = excluded.criteria, topic = excluded.topic, cefr = excluded.cefr,
          origin = excluded.origin, title = excluded.title, content = excluded.content, checksum = excluded.checksum, permission = excluded.permission, local_only = excluded.local_only, quality = excluded.quality
        where (k.v, k.kind, k.skill, k.module, k.task, k.criteria, k.topic, k.cefr, k.origin, k.title, k.content, k.checksum, k.permission, k.local_only, k.quality)
          is distinct from (excluded.v, excluded.kind, excluded.skill, excluded.module, excluded.task, excluded.criteria, excluded.topic, excluded.cefr, excluded.origin, excluded.title, excluded.content, excluded.checksum, excluded.permission, excluded.local_only, excluded.quality)
        returning 1`, tx)).length;

      for (const r of visuals) {
        const [asset] = await rows<{ path: string }>(sql`select a.path from prompts p join assets a on a.v = p.v and a.id = p.asset
          where p.id = ${r.promptId} and p.v = ${r.version} and p.v = ${v} and p.ready and p.source = 'atlas-academic' and p.area = 'Academic Writing Task 1'
            and p.visual = ${r.data.kind === "mixed" ? "multiple" : r.data.kind} and a.delivery = 'file' and a.mime like 'image/%' and a.id = ${r.sha256}`, tx);
        if (!asset || !checkedAsset(r.sha256, asset.path).data.length) throw new Error("A description does not belong to its picture");
        // No approval for an external provider is written, and an existing one is not touched.
        written.visuals += (await rows(sql`insert into ai_visual_evidence as e(v, prompt_id, asset, sha256, metadata) values(${r.version}, ${r.promptId}, ${r.sha256}, ${r.sha256}, ${JSON.stringify(r)})
          on conflict (v, prompt_id) do update set asset = excluded.asset, sha256 = excluded.sha256, metadata = excluded.metadata
          where (e.asset, e.sha256, e.metadata) is distinct from (excluded.asset, excluded.sha256, excluded.metadata) returning 1`, tx)).length;
      }

      after = await state(tx);
      [counts] = await rows<Record<string, number>>(sql`select
        (select count(*)::int from knowledge_chunks) total,
        (select count(*)::int from knowledge_chunks where locator not like 'p10c:%') baseline,
        (select count(*)::int from knowledge_chunks where locator like 'p10c:%') package,
        (select count(*)::int from knowledge_chunks where locator like 'p10c:%' and local_only) "localOnly",
        (select count(*)::int from knowledge_chunks where locator like 'p10c:%' and not local_only) "cloudCandidates",
        (select count(*)::int from ai_holdout) "heldOut",
        (select count(*)::int from knowledge_chunks k join ai_holdout h on h.record = k.record where k.locator like 'p10c:%') "heldOutInPackage",
        (select count(*)::int from ai_visual_evidence where (metadata->>'v')::int = 1) "visualsV1",
        (select count(*)::int from ai_visual_evidence where (metadata->>'v')::int = 2) "visualsV2Imported",
        (select count(*)::int from ai_visual_evidence where cloud_approved_by is not null) "visualsForCloud"`, tx);
      const expected = { total: EXPECTED.baseline + EXPECTED.package, baseline: EXPECTED.baseline, package: EXPECTED.package, localOnly: EXPECTED.localOnly, cloudCandidates: EXPECTED.cloudCandidates, heldOut: EXPECTED.heldOut, heldOutInPackage: 0, visualsV1: EXPECTED.visualsV1, visualsV2Imported: 0, visualsForCloud: 0 };
      for (const [k, n] of Object.entries(expected)) if (counts[k] !== n) throw new Error(`${k}: expected ${n}, found ${counts[k]}`);
      for (const k of ["baseline", "policy", "embeddings"] as const) if (before[k] !== after[k]) throw new Error(`${k} changed`);
      if (check) throw new Checked();
    });
  } catch (e) {
    if (!(e instanceof Checked)) throw e;
  }
  const report = {
    database: name, applied: !check, catalogue: catalogueVersion, education: lessons.version, grants: lessons.grants.size, exactPositions: lessons.positions.size,
    counts, written, digests: { before, after },
    recoveredCharts: { package: recovered.manifest.packageFingerprint, recovered: recovered.records.length, quarantined: recovered.rederivedCounts.quarantinedCount, nonQuarantined: recovered.records.length - recovered.rederivedCounts.quarantinedCount, dualUnitMixed: recovered.rederivedCounts.dualUnitMixed, imported: 0 },
  };
  const out = arg("--report");
  if (out) writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });
  console.log(JSON.stringify(report, null, 2));
}
main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
