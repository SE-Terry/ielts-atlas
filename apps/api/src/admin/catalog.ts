import { Router } from "express";
import { z } from "zod";
import { db, rows, sql, type Connection } from "../../../../packages/database";
import { first, handle, none, Problem, textArray } from "./http";
import { checkedAsset } from "../../../../packages/database/assets";
import { whyHidden } from "./unready";

/**
 * Question bank and vocabulary administration.
 *
 * The catalogue is versioned (`versions`, `publication`): every practice records the version it was
 * started on. Acquired records are never edited in place. The owner records curated edits
 * (catalog_edits); "Publish revision" copies the published version, applies every active edit in
 * order, and switches publication to the copy. Historical practices keep their own version, and the
 * edits stay on record, so they can be applied again on top of a later dataset import.
 */
export const catalog = Router();

const kinds = ["writing", "speaking", "reading", "listening", "vocabulary"] as const;
const kindParam = z.object({ kind: z.enum(kinds) });
const text = z.string().trim().min(1).max(20000);
const short = z.string().trim().min(1).max(300);
const strings = z.array(short).max(40);

/** Which fields an edit may change, per entity. Everything else stays as acquired. */
export const editable = {
  prompt: z.strictObject({
    body: text.optional(),
    topic: short.nullable().optional(),
    cue: text.nullable().optional(),
    questions: z.array(text).max(30).nullable().optional(),
    category: short.nullable().optional(),
    themes: strings.nullable().optional(),
    ready: z.boolean().optional(),
  }),
  section: z.strictObject({ passage: text.nullable().optional(), transcript: text.nullable().optional() }),
  block: z.strictObject({ instructions_and_items: text.optional(), kind: short.nullable().optional(), ready: z.boolean().optional() }),
  item: z.strictObject({ answer: z.string().trim().min(1).max(500).optional(), explanation: text.nullable().optional() }),
  vocabulary: z.strictObject({
    level: z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]).nullable().optional(),
    guideword: short.nullable().optional(),
    part_of_speech: short.nullable().optional(),
    topics: strings.nullable().optional(),
  }),
} as const;
const newPrompt = z.strictObject({
  skill: z.enum(["writing", "speaking"]),
  area: z.enum([
    "Academic Writing Task 1",
    "Academic Writing Task 2",
    "General Training Writing Task 1",
    "General Training Writing Task 2",
    "Speaking Part 1",
    "Speaking Part 2",
    "Speaking Part 3",
  ]),
  body: text,
  topic: short.nullable().optional(),
  cue: text.nullable().optional(),
  questions: z.array(text).max(30).nullable().optional(),
  reference: short.nullable().optional(),
});
type EditKind = keyof typeof editable;

const published = sql`(select v from publication)`;
const pendingFor = (kind: EditKind, id: ReturnType<typeof sql>) =>
  sql`(select count(*)::int from catalog_edits e where e.kind=${kind} and e.entity=${id} and e.state='pending')`;
const withdrawn = (kind: EditKind, id: ReturnType<typeof sql>) =>
  sql`exists(select 1 from catalog_edits e where e.kind=${kind} and e.entity=${id} and e.op='withdraw' and e.state<>'discarded')`;

handle(
  catalog,
  "get",
  "/catalog/:kind",
  kindParam,
  z.object({
    q: z.string().trim().max(200).optional(),
    area: z.string().max(80).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  }),
  async ({ p, q }) => {
    const like = q.q ? `%${q.q}%` : null;
    if (p.kind === "writing" || p.kind === "speaking") {
      const items = await rows(sql`
        select p.id,p.area,p.module,p.part,p.topic,p.ready,p.source,left(c.body,220) excerpt,
          ${pendingFor("prompt", sql`p.id`)} pending, ${withdrawn("prompt", sql`p.id`)} withdrawn, count(*) over() total
        from prompts p join canonical c on c.v=p.v and c.id=p.canonical_id
        where p.v=${published} and p.skill=${p.kind}
          and (${like}::text is null or c.body ilike ${like} or p.topic ilike ${like} or p.id ilike ${like})
          and (${q.area ?? null}::text is null or p.area=${q.area ?? ""})
        order by p.area,p.id limit ${q.limit} offset ${q.offset}`);
      const created = await rows(sql`select e.id edit,e.entity id,e.changes->>'area' area,left(e.changes->>'body',220) excerpt,e.state
        from catalog_edits e where e.kind='prompt' and e.op='create' and e.state='pending' and e.changes->>'skill'=${p.kind}`);
      return { items, total: Number(items[0]?.total ?? 0), created };
    }
    if (p.kind === "vocabulary") {
      const items = await rows(sql`
        select v.id,v.word,v.level,v.part_of_speech,v.guideword,v.status,v.topics,v.source,
          ${pendingFor("vocabulary", sql`v.id`)} pending, ${withdrawn("vocabulary", sql`v.id`)} withdrawn,
          exists(select 1 from vocabulary_enrichments x where x.entry=v.id) enriched, count(*) over() total
        from vocabulary v where v.v=${published} and (${like}::text is null or v.word ilike ${like})
          and (${q.area ?? null}::text is null or v.level=${q.area ?? ""})
        order by lower(v.word),v.id limit ${q.limit} offset ${q.offset}`);
      return { items, total: Number(items[0]?.total ?? 0), created: [] };
    }
    const area = p.kind === "listening" ? sql`s.area='Listening'` : sql`s.area like '%Reading'`;
    const items = await rows(sql`
      select s.id,s.area,s.test_id,s.page,s.audio is not null has_audio,left(coalesce(s.passage,s.transcript,''),220) excerpt,
        (select count(*)::int from blocks b where b.v=s.v and b.section_id=s.id) blocks,
        (select count(*)::int from items i join blocks b on b.v=i.v and b.id=i.group_id where b.v=s.v and b.section_id=s.id) items,
        (select count(*)::int from blocks b where b.v=s.v and b.section_id=s.id and b.ready) ready_blocks,
        ${pendingFor("section", sql`s.id`)} pending, ${withdrawn("section", sql`s.id`)} withdrawn, count(*) over() total
      from sections s where s.v=${published} and ${area}
        and (${like}::text is null or s.id ilike ${like} or s.passage ilike ${like})
      order by s.area,s.id limit ${q.limit} offset ${q.offset}`);
    return { items, total: Number(items[0]?.total ?? 0), created: [] };
  },
);

const history = (kind: EditKind, id: string) =>
  rows(sql`select e.id,e.kind,e.entity,e.op,e.changes,e.note,e.state,e.created,e.published_v,u.name actor
    from catalog_edits e left join "user" u on u.id=e.actor where e.kind=${kind} and e.entity=${id} order by e.id desc`);

const isPicture = sql`a.delivery='file' and a.mime like 'image/%'`;
/** The picture of a Writing Task 1, so the owner can correct its text beside it. */
handle(catalog, "get", "/catalog-picture/:id", z.object({ id: z.string().regex(/^[a-f0-9]{64}$/) }), none, async ({ p, res }) => {
  const a = await first<{ path: string; mime: string }>(sql`select a.path,a.mime from assets a where a.v=${published} and a.id=${p.id} and ${isPicture}
    and exists(select 1 from prompts x where x.v=a.v and x.asset=a.id)`);
  const { data } = checkedAsset(p.id, a.path);
  res.set({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }).type(a.mime).send(data);
});

handle(catalog, "get", "/catalog/:kind/:id", kindParam.extend({ id: z.string().max(200) }), none, async ({ p }) => {
  if (p.kind === "writing" || p.kind === "speaking") {
    const record = await first(sql`select p.*,c.body,s.publisher source_publisher,s.permission source_permission,
        exists(select 1 from assets a where a.v=p.v and a.id=p.asset and ${isPicture}) picture
      from prompts p join canonical c on c.v=p.v and c.id=p.canonical_id left join sources s on s.v=p.v and s.id=p.source
      where p.v=${published} and p.id=${p.id}`);
    const samples = await rows(sql`select id,author_type,score,words from scripts where v=${published} and question_id=${p.id}`);
    const usage = await rows(sql`select count(*)::int practices from selections where entity=${p.id}`);
    return { kind: "prompt", record, samples, usage: usage[0], edits: await history("prompt", p.id) };
  }
  if (p.kind === "vocabulary") {
    const record = await first(sql`select v.*,s.definitions,s.examples from vocabulary v left join senses s on s.v=v.v and s.id=v.sense_id
      where v.v=${published} and v.id=${p.id}`);
    const usage = await rows(sql`select count(*)::int cards from cards where id=${p.id}`);
    return { kind: "vocabulary", record, usage: usage[0], edits: await history("vocabulary", p.id) };
  }
  const record = await first(sql`select s.* from sections s where s.v=${published} and s.id=${p.id}`);
  // Answer keys are returned here, on the private admin API only.
  const blocks = await rows<{ id: string }>(sql`select b.id,b.kind,b.ready,b.first,b.last,b.instructions_and_items,
      coalesce((select json_agg(json_build_object('id',i.id,'number',i.number,'answer',i.answer,'explanation',i.explanation) order by i.number)
        from items i where i.v=b.v and i.group_id=b.id),'[]') items
    from blocks b where b.v=${published} and b.section_id=${p.id} order by b.first nulls last,b.id`);
  const edits = [
    ...(await history("section", p.id)),
    ...(await rows(sql`select e.id,e.kind,e.entity,e.op,e.changes,e.note,e.state,e.created,e.published_v from catalog_edits e
      where (e.kind='block' and e.entity = any(${textArray(blocks.map((b) => b.id))}))
         or (e.kind='item' and e.entity in (select i.id from items i join blocks b on b.v=i.v and b.id=i.group_id where b.v=${published} and b.section_id=${p.id}))
      order by e.id desc`)),
  ];
  const usage = await rows(sql`select count(*)::int practices from selections where entity=${p.id}`);
  return { kind: "section", record, blocks, usage: usage[0], edits };
});

async function exists(kind: EditKind, id: string) {
  const table = { prompt: "prompts", section: "sections", block: "blocks", item: "items", vocabulary: "vocabulary" }[kind];
  return (await rows(sql`select 1 from ${sql.identifier(table)} where v=${published} and id=${id}`)).length > 0;
}

handle(
  catalog,
  "post",
  "/catalog-edits",
  none,
  z.discriminatedUnion("op", [
    z.strictObject({ op: z.literal("update"), kind: z.enum(["prompt", "section", "block", "item", "vocabulary"]), entity: z.string().max(200), changes: z.record(z.string(), z.unknown()), note: z.string().max(1000).optional() }),
    z.strictObject({ op: z.literal("withdraw"), kind: z.enum(["prompt", "section", "vocabulary"]), entity: z.string().max(200), note: z.string().trim().min(3).max(1000) }),
    z.strictObject({ op: z.literal("create"), kind: z.literal("prompt"), changes: newPrompt, note: z.string().max(1000).optional() }),
  ]),
  async ({ q, owner, audit }) => {
    let changes: Record<string, unknown> = {};
    let entity: string;
    if (q.op === "create") {
      changes = q.changes;
      entity = `curated-${q.changes.skill}-${crypto.randomUUID().slice(0, 12)}`;
    } else {
      entity = q.entity;
      if (!(await exists(q.kind, q.entity))) throw new Problem(404, "Not in the published catalogue");
      if (q.op === "update") {
        const parsed = editable[q.kind].safeParse(q.changes);
        if (!parsed.success) throw new Problem(400, "These fields cannot be changed", parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
        if (!Object.keys(parsed.data).length) throw new Problem(400, "Nothing to change");
        changes = parsed.data;
      }
    }
    const [e] = await rows<{ id: string }>(sql`insert into catalog_edits(kind,entity,op,changes,note,actor)
      values(${q.kind},${entity},${q.op},${JSON.stringify(changes)},${q.note ?? null},${owner.id}) returning id`);
    await audit({ action: `catalog.${q.op}`, type: q.kind, target: entity, summary: { edit: e.id, fields: Object.keys(changes) } });
    return { id: e.id, entity };
  },
);

handle(catalog, "delete", "/catalog-edits/:id", z.object({ id: z.coerce.number().int() }), none, async ({ p, audit }) => {
  const e = await first<{ kind: string; entity: string; op: string; state: string }>(sql`select kind,entity,op,state from catalog_edits where id=${p.id}`);
  if (e.state === "discarded") throw new Problem(409, "Already discarded");
  await rows(sql`update catalog_edits set state='discarded' where id=${p.id}`);
  await audit({ action: e.op === "withdraw" ? "catalog.restore" : "catalog.discard_edit", type: e.kind, target: e.entity, summary: { edit: p.id, wasPublished: e.state === "published" } });
  return { ok: true, effective: e.state === "published" ? "next revision" : "now" };
});

/**
 * What learners can use, per dataset, and every item they cannot see. A question counts once however many
 * sources print it, as on the learner's overview, and it is hidden only when no copy of it is ready.
 */
handle(catalog, "get", "/catalog-coverage", none, none, async () => {
  const datasets = await rows<{ area: string; unit: string; total: number; ready: number }>(sql`
    select area,'questions' unit,count(distinct canonical_id)::int total,count(distinct canonical_id) filter(where ready)::int ready
      from prompts where v=${published} group by area
    union all select s.area,'question groups',count(*)::int,count(*) filter(where b.ready)::int
      from sections s join blocks b on b.v=s.v and b.section_id=s.id where s.v=${published} group by s.area order by area`);
  const state = (kind: EditKind, id: ReturnType<typeof sql>) => sql`case when ${withdrawn(kind, id)} then 'withdrawn'
    when exists(select 1 from catalog_edits e where e.kind=${kind} and e.entity=${id} and e.state='pending' and e.changes->>'ready'='true') then 'repaired'
    else 'hidden' end`;
  const prompts = await rows<{ id: string; kind: string; area: string; source: string; text: string; cue: string | null; asset: string | null; state: string }>(sql`
    select distinct on (p.area,p.canonical_id) p.id,p.skill kind,p.area,p.source,c.body text,p.cue,p.asset,${state("prompt", sql`p.id`)} state
      from prompts p join canonical c on c.v=p.v and c.id=p.canonical_id
      where p.v=${published} and not exists(select 1 from prompts x where x.v=p.v and x.canonical_id=p.canonical_id and x.area=p.area and x.ready)
      order by p.area,p.canonical_id,p.id`);
  const groups = await rows<{ row: string; id: string; area: string; source: string; text: string; state: string }>(sql`
    select b.id "row",s.id,s.area,s.source,b.instructions_and_items text,${state("block", sql`b.id`)} state
      from sections s join blocks b on b.v=s.v and b.section_id=s.id where s.v=${published} and not b.ready order by s.area,s.id,b.first`);
  return {
    datasets,
    items: [
      ...prompts.map(({ cue, asset, ...p }) => ({ row: p.id, ...p, ...whyHidden({ area: p.area, body: p.text, cue, asset }) })),
      ...groups.map((g) => ({ ...g, kind: g.area === "Listening" ? "listening" : "reading", problem: "This group is shown but not scored: its answer key is not verified.", usable: false })),
    ],
  };
});

handle(catalog, "get", "/catalog-revision", none, none, async () => {
  const [state] = await rows(sql`select (select v from publication) v,
    (select count(*)::int from catalog_edits where state='pending') pending,
    (select count(*)::int from catalog_edits where state='published') active,
    (select count(*)::int from catalog_edits where state='discarded' and published_v is not null) discarded_after_publish`);
  const pending = await rows(sql`select e.id,e.kind,e.entity,e.op,e.note,e.created,u.name actor from catalog_edits e left join "user" u on u.id=e.actor
    where e.state='pending' order by e.id`);
  const revisions = await rows(sql`select r.v,r.base,r.edits,r.at,u.name actor from catalog_revisions r left join "user" u on u.id=r.actor order by r.at desc limit 20`);
  return { ...state, pendingEdits: pending, revisions };
});

/** FK-safe copy order for the catalogue tables of one version. */
const ORDER = ["sources", "assets", "documents", "canonical", "prompts", "scripts", "assessment", "phrases", "papers", "sections", "blocks", "items", "senses", "lexemes", "vocabulary", "candidates", "forms"];

async function columns(table: string, tx: Connection) {
  const r = await rows<{ column_name: string }>(sql`select column_name from information_schema.columns
    where table_schema='public' and table_name=${table} order by ordinal_position`, tx);
  return r.map((c) => c.column_name);
}

/** Apply one edit to the copy `v`. Every operation is idempotent. */
async function apply(tx: Connection, v: string, e: { id: string; kind: EditKind; entity: string; op: string; changes: Record<string, unknown> }) {
  const set = async (table: string, fields: Record<string, unknown>) => {
    const entries = Object.entries(fields).filter(([k]) => k !== "body");
    for (const [k, value] of entries) {
      const arr = Array.isArray(value);
      await tx.execute(sql`update ${sql.identifier(table)} set ${sql.identifier(k)}=${arr ? sql`${`{${(value as string[]).map((x) => `"${x.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`).join(",")}}`}::text[]` : sql`${value as never}`} where v=${v} and id=${e.entity}`);
    }
  };
  if (e.op === "withdraw") {
    if (e.kind === "prompt") {
      await tx.execute(sql`delete from scripts where v=${v} and question_id=${e.entity}`);
      await tx.execute(sql`delete from prompts where v=${v} and id=${e.entity}`);
    } else if (e.kind === "section") {
      // Remove only pages exclusive to this practice. Keep adjacent papers and history intact.
      await tx.execute(sql`update papers set complete=false where v=${v} and id=(select test_id from sections where v=${v} and id=${e.entity})`);
      await tx.execute(sql`update assets a set delivery='blocked' from sections s
        where s.v=${v} and s.id=${e.entity} and a.v=s.v and a.id=s.audio
          and not exists(select from sections x where x.v=s.v and x.id<>s.id and x.audio=a.id)
          and not exists(select from prompts p where p.v=s.v and p.audio=a.id)`);
      await tx.execute(sql`update assets a set pages=array(select n from unnest(a.pages) n
          where n not between s.page and s.end_page or exists(select from sections x where x.v=s.v
            and x.id<>s.id and x.asset=a.id and n between x.page and x.end_page)
          or exists(select from prompts p where p.v=s.v and p.asset=a.id and p.page=n))
        from sections s where s.v=${v} and s.id=${e.entity} and a.v=s.v and a.id=s.asset and a.delivery='pages'`);
      await tx.execute(sql`update assets set delivery='blocked' where v=${v} and delivery='pages' and cardinality(pages)=0`);
      await tx.execute(sql`delete from items where v=${v} and group_id in (select id from blocks where v=${v} and section_id=${e.entity})`);
      await tx.execute(sql`delete from blocks where v=${v} and section_id=${e.entity}`);
      await tx.execute(sql`delete from sections where v=${v} and id=${e.entity}`);
    } else if (e.kind === "vocabulary") {
      await tx.execute(sql`delete from candidates where v=${v} and entry=${e.entity}`);
      await tx.execute(sql`delete from forms where v=${v} and entry=${e.entity}`);
      await tx.execute(sql`delete from vocabulary where v=${v} and id=${e.entity}`);
    }
    return;
  }
  if (e.op === "create") {
    const c = newPrompt.parse(e.changes);
    const canonical = `curated-${e.id}`;
    await tx.execute(sql`insert into identities(id,kind) values(${e.entity},'prompt') on conflict(id) do nothing`);
    await tx.execute(sql`insert into sources(v,id,publisher,permission) values(${v},'atlas-curated','IELTS Atlas owner','owner') on conflict do nothing`);
    await tx.execute(sql`insert into canonical(v,id,body) values(${v},${canonical},${c.body}) on conflict(v,id) do update set body=excluded.body`);
    const module = c.area.startsWith("Academic") ? "Academic" : c.area.startsWith("General") ? "General Training" : null;
    const part = Number(c.area.at(-1));
    await tx.execute(sql`insert into prompts(v,id,canonical_id,source,original_id,origin,area,skill,module,part,ready,topic,cue,questions,reported)
      values(${v},${e.entity},${canonical},'atlas-curated',null,'admin',${c.area},${c.skill},${module},${part},true,${c.topic ?? null},${c.cue ?? null},
        ${c.questions ? sql`${`{${c.questions.map((x) => `"${x.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`).join(",")}}`}::text[]` : null},${c.reference ?? null})
      on conflict(v,id) do nothing`);
    return;
  }
  const table = { prompt: "prompts", section: "sections", block: "blocks", item: "items", vocabulary: "vocabulary" }[e.kind];
  const fields = editable[e.kind].parse(e.changes) as Record<string, unknown>;
  if (e.kind === "prompt" && typeof fields.body === "string") {
    const canonical = `curated-${e.id}`;
    await tx.execute(sql`insert into canonical(v,id,body) values(${v},${canonical},${fields.body}) on conflict(v,id) do update set body=excluded.body`);
    await tx.execute(sql`update prompts set canonical_id=${canonical} where v=${v} and id=${e.entity}`);
  }
  await set(table, fields);
}

handle(catalog, "post", "/catalog-revision/publish", none, z.strictObject({ note: z.string().max(500).optional() }), async ({ owner, audit }) => {
  const started = Date.now();
  const result = await db.transaction(async (tx) => {
    // Same lock as the dataset importer: never publish while an import runs.
    const [{ ok }] = (await tx.execute<{ ok: boolean }>(sql`select pg_try_advisory_xact_lock(18234) ok`)).rows;
    if (!ok) throw new Problem(409, "A catalogue import or revision is already running");
    const [{ v: base, manifest }] = (await tx.execute<{ v: string; manifest: Record<string, unknown> }>(
      sql`select p.v,v.manifest from publication p join versions v using(v)`)).rows;
    const edits = (await tx.execute<{ id: string; kind: EditKind; entity: string; op: string; changes: Record<string, unknown> }>(
      sql`select id,kind,entity,op,changes from catalog_edits where state in ('pending','published') order by id`)).rows;
    if (!edits.length && !(await tx.execute(sql`select 1 from catalog_edits where state='discarded' and published_v is not null`)).rowCount)
      throw new Problem(409, "There are no edits to publish");
    const v = `curated-${new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14)}-${base.replace(/^curated-\d+-/, "").slice(0, 16)}`;
    // Start from the acquired base, not from an earlier curated copy, so discarded edits disappear.
    const origin = String((manifest as { curated?: { origin?: string } }).curated?.origin ?? base);
    const [{ present }] = (await tx.execute<{ present: boolean }>(sql`select exists(select 1 from versions where v=${origin}) present`)).rows;
    const from = present ? origin : base;
    const [{ manifest: originManifest }] = (await tx.execute<{ manifest: Record<string, unknown> }>(sql`select manifest from versions where v=${from}`)).rows;
    const counts = (originManifest as { counts?: Record<string, number> }).counts ?? {};
    const tables = [...ORDER.filter((t) => t in counts), ...Object.keys(counts).filter((t) => !ORDER.includes(t))];
    await tx.execute(sql`insert into versions(v,manifest) values(${v},${JSON.stringify({ ...originManifest, curated: { origin: from, base, edits: edits.map((e) => e.id) } })})`);
    for (const t of tables) {
      const cols = await columns(t, tx);
      const list = sql.join(cols.map((c) => sql.identifier(c)), sql`,`);
      const values = sql.join(cols.map((c) => (c === "v" ? sql`${v}` : sql.identifier(c))), sql`,`);
      await tx.execute(sql`insert into ${sql.identifier(t)}(${list}) select ${values} from ${sql.identifier(t)} where v=${from}`);
    }
    for (const e of edits) await apply(tx, v, e);
    await tx.execute(sql`insert into identities select id,'topic' from speaking_topics where v=${v} union all select id,'supplement' from supplements where v=${v} on conflict(id) do nothing`);
    await tx.execute(sql`update publication set v=${v}`);
    await tx.execute(sql`update catalog_edits set state='published',published_v=${v} where state='pending'`);
    await tx.execute(sql`insert into catalog_revisions(v,base,edits,actor) values(${v},${from},${edits.length},${owner.id})`);
    return { v, from, edits: edits.length };
  });
  await audit({ action: "catalog.publish_revision", type: "catalogue", target: result.v, summary: { from: result.from, edits: result.edits, ms: Date.now() - started } });
  return result;
});
