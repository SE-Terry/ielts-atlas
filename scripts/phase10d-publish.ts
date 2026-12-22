/**
 * Publication of the learning companion's private material, one repeatable step for one named database: the
 * educational package, the held-out records, the 43 reviewed descriptions of Atlas pictures and, by source, the
 * recovered practice charts. Everything is verified against pinned fingerprints first and checked again inside the
 * transaction: any difference leaves the database as it was. A second run changes nothing.
 *
 *   DATABASE_URL=… ASSET_ROOT=… EDUCATION_PACKAGE_ROOT=… EDUCATION_OFFSETS_FILE=… PHASE10_VISUALS_V1=… PHASE10C1_PACKAGE_ROOT=… \
 *     node --import tsx scripts/phase10d-publish.ts --database <name> [--charts <source>=<state>,…] [--approver <owner id>] [--check] [--report <file>] [--authorization <file>]
 *
 * --check does everything and then rolls back. A database that is not disposable needs a written authorization
 * (scripts/lib/authorised.ts), a report and stopped services.
 *
 * --charts states how far each source may go; what is not named keeps the first state of its row. The database is
 * brought to exactly this, so leaving a source out withdraws it. Nothing here switches a reviewer on:
 * AI_PRACTICE_VISUAL_LOCAL_ENABLED and AI_ATLAS_VISUAL_CLOUD_ENABLED do, and the learner's consent.
 *   world_bank_wdi, gapminder   withheld | imported | local
 *   atlas_illustrative          withheld | imported | local | cloud
 *   atlas_academic              local | cloud
 * withheld: only in the private package. imported: stored as delivered ("staged"), which every reviewer is refused.
 * local: for the reviewer on this server. cloud: also approved by the owner for Gemini. The nine charts with a
 * disputed licence are written in no state.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { catalogueVersion, chunkId, educationFingerprint, offsetsFingerprint, sha256 } from "../packages/ai/education-access";
import { readPackage } from "../packages/ai/education-package";
import { visualV1 } from "../packages/contracts/ai";
import { visualV2 } from "../packages/contracts/visual-v2";
import { db, pool, rows, sql } from "../packages/database";
import { checkedAsset } from "../packages/database/assets";
import { assertStopped, authorise, reasonOf, recordAct } from "./lib/authorised";
import { loadAndVerifyPackage, QUARANTINED_INDICATORS } from "./phase10c1-publish";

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

const STATES = {
  world_bank_wdi: ["withheld", "imported", "local"],
  gapminder: ["withheld", "imported", "local"],
  atlas_illustrative: ["withheld", "imported", "local", "cloud"],
  atlas_academic: ["local", "cloud"],
} as const;
type Source = keyof typeof STATES;
type State = "withheld" | "imported" | "local" | "cloud";
export function chartPolicy(text: string | undefined): Record<Source, State> {
  const out = Object.fromEntries(Object.entries(STATES).map(([s, all]) => [s, all[0]])) as Record<Source, State>;
  for (const part of (text ?? "").split(",").filter(Boolean)) {
    const [source, state] = part.split("=") as [Source, State];
    if (!Object.hasOwn(STATES, source) || !(STATES[source] as readonly string[]).includes(state)) throw new Error(`--charts: ${part} is not possible`);
    out[source] = state;
  }
  return out;
}
const POLICY = {
  imported: { processing: "staged", cloudImage: false, cloudStructured: false, localOnly: true },
  local: { processing: "local", cloudImage: false, cloudStructured: false, localOnly: true },
  cloud: { processing: "approved", cloudImage: false, cloudStructured: true, localOnly: false },
} as const;

async function main() {
  const charts = chartPolicy(arg("--charts"));
  const approver = arg("--approver");
  const forCloud = Object.values(charts).includes("cloud");
  if (forCloud !== Boolean(approver)) throw new Error("--approver goes with a source that is approved for Gemini, and only then");
  const inputs = { catalogue: catalogueVersion, education: educationFingerprint, offsets: offsetsFingerprint, visualsV1: VISUALS_V1, visualsV2: VISUALS_V2, charts: JSON.stringify(charts), approver: approver ?? "none" };
  const grant = await authorise("publish-education", { named: arg("--database"), file: arg("--authorization"), root: new URL("..", import.meta.url).pathname, inputs });
  const [{ name }] = await rows<{ name: string }>(sql`select current_database() name`);
  if (grant && !arg("--report")) throw new Error("An authorized publication needs --report");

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

  const usable = recovered.records.filter((r) => !r.source.indicators.some((i) => QUARANTINED_INDICATORS.has(i)));
  const practice = usable.flatMap((r) => { const state = charts[r.source.dataset]; return state === "withheld" ? [] : [visualV2.parse({ ...r, policy: POLICY[state] })]; });
  const cloudOf = (r: { v: number; policy?: { processing: string } }) => (r.v === 1 ? charts.atlas_academic === "cloud" : r.policy?.processing === "approved") ? approver : null;

  const written = { chunks: 0, removed: 0, heldOut: 0, visuals: 0, charts: 0, chartsWithdrawn: 0 };
  let before = {} as Awaited<ReturnType<typeof state>>, after = before;
  let counts: Record<string, number> = {};
  const check = process.argv.includes("--check");
  try {
    await db.transaction(async (tx) => {
      await rows(sql`select pg_advisory_xact_lock(hashtext('phase10d-publish'))`, tx);
      if (grant) await assertStopped(tx);
      if (approver && !(await rows(sql`select 1 from "user" where id = ${approver} and role = 'owner' and status = 'active' for share`, tx)).length) throw new Error("The approver is not an active owner");
      const [{ v }] = await rows<{ v: string }>(sql`select v from publication for share`, tx);
      if (v !== catalogueVersion) throw new Error("Another catalogue is published");
      before = await state(tx);
      const store = async (r: { v: number; version: string; promptId: string; sha256: string; policy?: { processing: string } }) =>
        (await rows(sql`insert into ai_visual_evidence as e(v, prompt_id, asset, sha256, metadata, cloud_approved_by) values(${r.version}, ${r.promptId}, ${r.sha256}, ${r.sha256}, ${JSON.stringify(r)}, ${cloudOf(r)})
          on conflict (v, prompt_id) do update set asset = excluded.asset, sha256 = excluded.sha256, metadata = excluded.metadata, cloud_approved_by = excluded.cloud_approved_by
          where (e.asset, e.sha256, e.metadata, e.cloud_approved_by) is distinct from (excluded.asset, excluded.sha256, excluded.metadata, excluded.cloud_approved_by) returning 1`, tx)).length;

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
        written.visuals += await store(r);
      }
      for (const r of practice) {
        const [asset] = await rows<{ path: string }>(sql`select a.path from prompts p join assets a on a.v = p.v and a.id = p.asset
          where p.id = ${r.promptId} and p.v = ${r.version} and p.v = ${v} and p.canonical_id = ${r.canonicalId} and p.ready and p.source = 'atlas-practice' and p.area = 'Academic Writing Task 1'
            and p.visual = ${r.data.kind === "mixed" ? "multiple" : r.data.kind} and a.delivery = 'file' and a.mime like 'image/%' and a.id = ${r.sha256}`, tx);
        if (!asset || !checkedAsset(r.sha256, asset.path).data.length) throw new Error("Chart data does not belong to its picture");
        written.charts += await store(r);
      }
      written.chartsWithdrawn = (await rows(sql`delete from ai_visual_evidence where (metadata->>'v')::int = 2 and not prompt_id = any(${`{${practice.map((r) => JSON.stringify(r.promptId)).join(",")}}`}::text[]) returning 1`, tx)).length;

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
        (select count(*)::int from ai_visual_evidence where (metadata->>'v')::int = 2 and metadata->'policy'->>'processing' <> 'staged') "visualsV2Authorized",
        (select count(*)::int from ai_visual_evidence where metadata->'source'->'indicators' ?| array[${sql.join([...QUARANTINED_INDICATORS].map((i) => sql`${i}`), sql`, `)}]) "quarantinedWritten",
        (select count(*)::int from ai_visual_evidence where cloud_approved_by is not null) "visualsForCloud"`, tx);
      const expected = { total: EXPECTED.baseline + EXPECTED.package, baseline: EXPECTED.baseline, package: EXPECTED.package, localOnly: EXPECTED.localOnly, cloudCandidates: EXPECTED.cloudCandidates, heldOut: EXPECTED.heldOut, heldOutInPackage: 0, visualsV1: EXPECTED.visualsV1, visualsV2Imported: practice.length, visualsV2Authorized: practice.filter((r) => r.policy.processing !== "staged").length, quarantinedWritten: 0, visualsForCloud: [...visuals, ...practice].filter(cloudOf).length };
      for (const [k, n] of Object.entries(expected)) if (counts[k] !== n) throw new Error(`${k}: expected ${n}, found ${counts[k]}`);
      for (const k of ["baseline", "policy", "embeddings"] as const) if (before[k] !== after[k]) throw new Error(`${k} changed`);
      if (check) throw new Checked();
      if (grant) await recordAct(tx, { action: "education.publish", type: "release", target: grant.release, by: grant.approvedBy, summary: { inputs, written, counts } });
    });
  } catch (e) {
    if (!(e instanceof Checked)) throw e;
  }
  const report = {
    database: name, applied: !check, catalogue: catalogueVersion, education: lessons.version, grants: lessons.grants.size, exactPositions: lessons.positions.size,
    counts, written, digests: { before, after },
    recoveredCharts: { package: recovered.manifest.packageFingerprint, recovered: recovered.records.length, quarantined: recovered.rederivedCounts.quarantinedCount, nonQuarantined: recovered.records.length - recovered.rederivedCounts.quarantinedCount, dualUnitMixed: recovered.rederivedCounts.dualUnitMixed, withoutQuarantine: usable.length, imported: practice.length,
      states: charts, bySource: Object.fromEntries((Object.keys(STATES) as Source[]).map((s) => [s, s === "atlas_academic" ? visuals.length : practice.filter((r) => r.source.dataset === s).length])),
      tooLongForOneRequest: practice.filter((r) => JSON.stringify(r.data).length > 6000).length },
    authorization: grant,
  };
  const out = arg("--report");
  if (out) writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });
  console.log(JSON.stringify(report, null, 2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main()
    .catch((e) => {
      console.error(reasonOf(e));
      process.exitCode = 1;
    })
    .finally(() => pool.end());
