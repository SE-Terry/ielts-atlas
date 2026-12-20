import { createReadStream, realpathSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import { Router } from "express";
import { z } from "zod";
import { book, bookResource, learnId } from "../../../../packages/contracts/learn";
import { db, env, rows, sql, type Connection } from "../../../../packages/database";
import { first, handle, idParam, none, Problem } from "./http";

/**
 * Textbook library administration over the Phase 6A/6B tables (wb_books, wb_resources, wb_pages).
 * Original files are never moved or rewritten: metadata changes are recorded in admin_revisions,
 * publication is the existing wb_resources.published flag that the learner API already honours.
 */
export const textbooks = Router();
const hash = z.string().regex(/^[a-f0-9]{64}$/);

handle(textbooks, "get", "/textbooks", none, none, async () =>
  rows(sql`select b.id,b.metadata,
      count(r.asset)::int resources, count(r.asset) filter (where r.published)::int published,
      count(r.asset) filter (where a.mime='application/pdf')::int pdfs,
      count(r.asset) filter (where a.mime like 'audio/%')::int audio,
      coalesce(sum(cardinality(a.pages)) filter (where a.mime='application/pdf' and r.published),0)::int pages,
      coalesce(sum(a.duration) filter (where a.mime like 'audio/%'),0)::float8 seconds,
      coalesce(sum(a.size),0)::bigint bytes,
      (select count(*)::int from wb_positions p where p.book=b.id) readers
    from wb_books b left join wb_resources r on r.book=b.id left join assets a on a.v=r.v and a.id=r.asset
    group by b.id order by b.metadata->>'series', b.metadata->>'level'`),
);

handle(textbooks, "get", "/textbooks/:id", idParam, none, async ({ p }) => {
  const b = await first<{ id: string; metadata: unknown }>(sql`select id,metadata from wb_books where id=${p.id}`);
  const resources = await rows(sql`select r.asset,r.v,r.published,r.metadata,a.mime,a.size,a.duration,a.delivery,
      cardinality(a.pages) approved_pages,(select count(*)::int from wb_pages g where g.v=r.v and g.asset=r.asset) text_pages,
      (select count(*)::int from wb_page_practices x where x.v=r.v and x.asset=r.asset) practices
    from wb_resources r join assets a on a.v=r.v and a.id=r.asset where r.book=${p.id}
    order by a.mime, r.metadata->>'category', r.metadata->>'title'`);
  const revisions = await rows(sql`select r.id,r.kind,r.target,r.at,u.name actor from admin_revisions r left join "user" u on u.id=r.actor
    where (r.kind='book' and r.target=${p.id}) or (r.kind='resource' and r.target in (select asset from wb_resources where book=${p.id}))
    order by r.id desc limit 50`);
  const [usage] = await rows(sql`select (select count(*)::int from wb_positions where book=${p.id}) readers`);
  return { ...b, resources, revisions, usage };
});

const bookFields = book.omit({ id: true }).partial();
handle(textbooks, "post", "/textbooks", none, book.strict(), async ({ q, owner, audit }) => {
  if ((await rows(sql`select 1 from wb_books where id=${q.id}`)).length) throw new Problem(409, "A textbook with this identifier exists");
  await rows(sql`insert into wb_books(id,metadata) values(${q.id},${JSON.stringify(q)})`);
  await rows(sql`insert into admin_revisions(kind,target,before,after,actor) values('book',${q.id},null,${JSON.stringify(q)},${owner.id})`);
  await audit({ action: "textbook.create", type: "textbook", target: q.id, summary: { title: q.title, series: q.series } });
  return { id: q.id };
});

handle(textbooks, "patch", "/textbooks/:id", z.object({ id: learnId }), bookFields.strict(), async ({ p, q, owner, audit }) => {
  const b = await first<{ metadata: Record<string, unknown> }>(sql`select metadata from wb_books where id=${p.id}`);
  const next = book.parse({ ...b.metadata, ...q, id: p.id });
  await db.transaction(async (tx) => {
    await tx.execute(sql`update wb_books set metadata=${JSON.stringify(next)} where id=${p.id}`);
    await tx.execute(sql`insert into admin_revisions(kind,target,before,after,actor) values('book',${p.id},${JSON.stringify(b.metadata)},${JSON.stringify(next)},${owner.id})`);
  });
  await audit({ action: "textbook.update", type: "textbook", target: p.id, summary: { fields: Object.keys(q) } });
  return next;
});

const resourceFields = z.strictObject({
  title: bookResource.shape.title.optional(),
  category: bookResource.shape.category.optional(),
  unit: bookResource.shape.unit,
  track: bookResource.shape.track,
  transcript: bookResource.shape.transcript,
  editionIsbn: bookResource.shape.editionIsbn,
});
handle(textbooks, "patch", "/textbook-resources/:id", z.object({ id: hash }), resourceFields, async ({ p, q, owner, audit }) => {
  const r = await first<{ v: string; metadata: Record<string, unknown> }>(sql`select v,metadata from wb_resources where asset=${p.id}`);
  if (q.category && q.category !== r.metadata.category && /teacher|answer[ -]?key|restricted/i.test(String(r.metadata.category)))
    throw new Problem(409, "Restricted categories require a new reviewed intake");
  const next = bookResource.parse({ ...r.metadata, ...q });
  await db.transaction(async (tx) => {
    await tx.execute(sql`update wb_resources set metadata=${JSON.stringify(next)} where asset=${p.id} and v=${r.v}`);
    await tx.execute(sql`insert into admin_revisions(kind,target,before,after,actor) values('resource',${p.id},${JSON.stringify(r.metadata)},${JSON.stringify(next)},${owner.id})`);
  });
  await audit({ action: "resource.update", type: "resource", target: p.id, summary: { fields: Object.keys(q) } });
  return next;
});

/**
 * Publish or withdraw a resource. Withdrawing hides it from learners at once (the learner API reads
 * only published rows); reading positions, page notes and linked practices stay in the database.
 */
handle(
  textbooks,
  "post",
  "/textbook-resources/:id/publication",
  z.object({ id: hash }),
  z.strictObject({ published: z.boolean(), reason: z.string().trim().max(500).optional() }),
  async ({ p, q, audit }) => {
    const r = await first<{ published: boolean; category: string; mime: string }>(sql`select r.published,r.metadata->>'category' category,a.mime
      from wb_resources r join assets a on a.v=r.v and a.id=r.asset where r.asset=${p.id}`);
    if (q.published && /teacher|answer[ -]?key|restricted/i.test(r.category ?? ""))
      throw new Problem(409, "Teacher resources, answer keys and restricted material stay private");
    if (q.published) {
      const [a] = await rows<{ delivery: string }>(sql`select a.delivery from wb_resources r join assets a on a.v=r.v and a.id=r.asset where r.asset=${p.id}`);
      if (a?.delivery === "blocked") throw new Problem(409, "This file is blocked from delivery and cannot be published");
    }
    await rows(sql`update wb_resources set published=${q.published} where asset=${p.id}`);
    await audit({ action: q.published ? "resource.publish" : "resource.withdraw", type: "resource", target: p.id, summary: { from: r.published, reason: q.reason } });
    return { ok: true };
  },
);

handle(
  textbooks,
  "get",
  "/audio",
  none,
  z.object({ book: z.string().max(80).optional(), q: z.string().trim().max(200).optional() }),
  async ({ q }) =>
    rows(sql`select r.asset,r.book,r.published,r.metadata->>'title' title,r.metadata->>'track' track,r.metadata->>'unit' unit,
        d.filename,a.duration,a.size,a.mime
      from wb_resources r join assets a on a.v=r.v and a.id=r.asset left join documents d on d.v=r.v and d.asset=r.asset
      where a.mime like 'audio/%' and (${q.book ?? null}::text is null or r.book=${q.book ?? ""})
        and (${q.q ?? null}::text is null or r.metadata->>'title' ilike '%'||${q.q ?? ""}||'%' or r.metadata->>'track' ilike '%'||${q.q ?? ""}||'%' or d.filename ilike '%'||${q.q ?? ""}||'%')
      order by r.book, r.metadata->>'unit', r.metadata->>'track', r.metadata->>'title' limit 400`),
);

/** Resolve a stored asset to a file inside its storage root, refusing links that escape it. */
function assetFile(path: string) {
  const textbook = path.startsWith("textbooks/");
  const base = textbook ? process.env.TEXTBOOK_ROOT : env.ASSET_ROOT;
  if (!base) throw new Problem(404, "Storage not configured");
  const root = realpathSync(base);
  const file = realpathSync(resolve(root, textbook ? "attachments" : ".", textbook ? path.slice("textbooks/".length) : path));
  if (!file.startsWith(root + sep)) throw new Problem(404, "Not found");
  return file;
}

/** Owner preview of a textbook file (PDF or audio), with byte ranges for seeking. */
textbooks.get("/media/:id", async (req, res, next) => {
  try {
    const { owner } = await import("./http");
    await owner(req);
    const id = hash.parse(req.params.id);
    const [a] = await rows<{ path: string; mime: string }>(sql`select a.path,a.mime from wb_resources r join assets a on a.v=r.v and a.id=r.asset where r.asset=${id}`);
    if (!a) throw new Problem(404, "Not found");
    const file = assetFile(a.path);
    const size = statSync(file).size;
    res.set({ "Content-Type": a.mime, "Accept-Ranges": "bytes", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
    if (m) {
      const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      if (start >= size || start > end) return res.status(416).set("Content-Range", `bytes */${size}`).end();
      res.status(206).set({ "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) });
      return createReadStream(file, { start, end }).pipe(res);
    }
    res.set("Content-Length", String(size));
    createReadStream(file).pipe(res);
  } catch (e) {
    if (e instanceof Problem) return res.status(e.status).json({ status: e.status, error: e.message });
    if (e instanceof z.ZodError) return res.status(400).json({ status: 400, error: "Invalid identifier" });
    next(e);
  }
});

/* ---------- Page-to-recording mappings ---------- */

const states = z.enum(["verified", "probable", "ambiguous", "unresolved"]);

/** Bring the importer's existing links into the evidence table once, so editing never loses them. */
async function adoptExisting(tx: Connection, resource: string, bookId: string, actor: string) {
  const [r] = (await tx.execute<{ metadata: { linkedAudio?: Record<string, string[]> } }>(sql`select metadata from wb_resources where asset=${resource} for update`)).rows;
  if (!r) throw new Problem(404, "Resource not found");
  const adopted = (await tx.execute(sql`select 1 from admin_audio_mappings where resource=${resource} limit 1`)).rowCount;
  if (adopted) return;
  for (const [page, list] of Object.entries(r.metadata.linkedAudio ?? {}))
    for (const audio of list)
      await tx.execute(sql`insert into admin_audio_mappings(book,resource,page,exercise,audio,state,evidence,actor)
        values(${bookId},${resource},${Number(page)},${`page ${page}`},${audio},'verified','Imported from the textbook intake',${actor})`);
}

/** Learners see only verified links: rebuild linkedAudio from the current verified rows. */
async function rebuild(tx: Connection, resource: string, actor: string) {
  const current = (await tx.execute<{ page: number; audio: string }>(sql`select distinct page,audio from admin_audio_mappings
    where resource=${resource} and superseded is null and state='verified' and audio is not null order by page,audio`)).rows;
  const linked: Record<string, string[]> = {};
  for (const m of current) {
    linked[String(m.page)] ??= [];
    linked[String(m.page)].push(m.audio);
  }
  const [r] = (await tx.execute<{ v: string; metadata: Record<string, unknown> }>(sql`select v,metadata from wb_resources where asset=${resource}`)).rows;
  const next = bookResource.parse({ ...r.metadata, linkedAudio: linked });
  await tx.execute(sql`update wb_resources set metadata=${JSON.stringify(next)} where asset=${resource} and v=${r.v}`);
  await tx.execute(sql`insert into admin_revisions(kind,target,before,after,actor) values('resource',${resource},
    ${JSON.stringify({ linkedAudio: r.metadata.linkedAudio ?? {} })},${JSON.stringify({ linkedAudio: linked })},${actor})`);
}

handle(textbooks, "get", "/mappings", none, z.object({ resource: hash }), async ({ q }) => {
  const r = await first<{ metadata: { linkedAudio?: Record<string, string[]> }; book: string; pages: number[] }>(sql`select r.metadata,r.book,a.pages
    from wb_resources r join assets a on a.v=r.v and a.id=r.asset where r.asset=${q.resource}`);
  const rowsNow = await rows(sql`select m.id,m.page,m.exercise,m.audio,m.state,m.evidence,m.at,m.superseded,u.name actor,
      x.metadata->>'title' audio_title,x.metadata->>'track' audio_track
    from admin_audio_mappings m left join "user" u on u.id=m.actor left join wb_resources x on x.asset=m.audio
    where m.resource=${q.resource} order by m.page,m.exercise,m.id desc`);
  return { book: r.book, pages: r.pages, linkedAudio: r.metadata.linkedAudio ?? {}, mappings: rowsNow };
});

handle(
  textbooks,
  "post",
  "/mappings",
  none,
  z.strictObject({
    resource: hash,
    page: z.number().int().positive().max(10000),
    exercise: z.string().trim().min(1).max(120),
    audio: hash.nullable(),
    state: states,
    evidence: z.string().trim().min(3).max(1000),
  }),
  async ({ q, owner, audit }) => {
    const r = await first<{ book: string; pages: number[] }>(sql`select r.book,a.pages from wb_resources r join assets a on a.v=r.v and a.id=r.asset
      where r.asset=${q.resource} and a.mime='application/pdf'`);
    if (!r.book) throw new Problem(409, "The resource has no textbook");
    if (!r.pages?.includes(q.page)) throw new Problem(400, "That page is not an approved page of this file");
    if (q.state === "verified" && !q.audio) throw new Problem(400, "A verified mapping needs a recording");
    if (q.audio) {
      const [a] = await rows<{ book: string }>(sql`select r.book from wb_resources r join assets a on a.v=r.v and a.id=r.asset where r.asset=${q.audio} and a.mime like 'audio/%'`);
      if (!a) throw new Problem(400, "Not a known recording");
      // Linking audio from another edition is how the Complete 6.5-7.5 mix-up happened: refuse it.
      if (a.book !== r.book) throw new Problem(409, "This recording belongs to a different textbook");
    }
    const id = await db.transaction(async (tx) => {
      await adoptExisting(tx, q.resource, r.book, owner.id);
      await tx.execute(sql`update admin_audio_mappings set superseded=now() where resource=${q.resource} and page=${q.page} and exercise=${q.exercise} and superseded is null`);
      const [m] = (await tx.execute<{ id: string }>(sql`insert into admin_audio_mappings(book,resource,page,exercise,audio,state,evidence,actor)
        values(${r.book},${q.resource},${q.page},${q.exercise},${q.audio},${q.state},${q.evidence},${owner.id}) returning id`)).rows;
      await rebuild(tx, q.resource, owner.id);
      return m.id;
    });
    await audit({ action: "mapping.set", type: "resource", target: q.resource, summary: { page: q.page, exercise: q.exercise, state: q.state, audio: q.audio?.slice(0, 12) } });
    return { id };
  },
);

handle(textbooks, "delete", "/mappings/:id", z.object({ id: z.coerce.number().int() }), none, async ({ p, owner, audit }) => {
  const m = await first<{ resource: string; book: string; superseded: string | null }>(sql`select resource,book,superseded from admin_audio_mappings where id=${p.id}`);
  if (m.superseded) throw new Problem(409, "Already replaced");
  await db.transaction(async (tx) => {
    await adoptExisting(tx, m.resource, m.book, owner.id);
    await tx.execute(sql`update admin_audio_mappings set superseded=now() where id=${p.id}`);
    await rebuild(tx, m.resource, owner.id);
  });
  await audit({ action: "mapping.remove", type: "resource", target: m.resource, summary: { mapping: p.id } });
  return { ok: true };
});
