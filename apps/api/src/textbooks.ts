import { z } from "zod";
import * as c from "../../../packages/contracts";
import { db, rows, sql } from "../../../packages/database";
import { one, Problem, route } from "./routes";

route("GET", "textbooks", c.empty, c.empty, c.bookshelf, async ({ owner }) => {
  const list = await rows<{
    metadata: Record<string, unknown>;
    position: c.ReadingPosition;
    resources: c.Book["resources"];
  }>(sql`
 select b.metadata,coalesce(p.position,'{}') position,
 coalesce((select json_agg(r.metadata order by r.metadata->>'title') from wb_resources r where r.book=b.id and published),'[]') resources
 from wb_books b left join wb_positions p on p.book=b.id and p.owner=${owner}
 order by case b.metadata->>'series' when 'Mindset for IELTS' then 1 when 'Complete IELTS' then 2 else 3 end,
 b.metadata->>'level'`);
  return list.map(({ metadata, resources, position }) => {
    const available = new Set(resources.map((r) => r.id));
    for (const r of resources) {
      if (r.linkedAudio) {
        for (const [page, ids] of Object.entries(r.linkedAudio)) {
          const visible = ids.filter((id) => available.has(id));
          if (visible.length) r.linkedAudio[page] = visible;
          else delete r.linkedAudio[page];
        }
      }
    }
    if (position.documents)
      for (const id of Object.keys(position.documents)) if (!available.has(id)) delete position.documents[id];
    if (position.resource && !available.has(position.resource)) {
      delete position.resource;
      delete position.page;
      delete position.marks;
    }
    return { ...metadata, resources, position };
  });
});
route("PUT", "textbooks/:id", c.byId, c.positionChange, c.readingPosition, async ({ owner, p, q }) => {
  await one(sql`select id from wb_books where id=${p.id}`);
  if (q.resource) {
    const { metadata } = await one<{ metadata: z.infer<typeof c.bookResource> }>(
      sql`select metadata from wb_resources where book=${p.id} and asset=${q.resource} and published`,
    );
    if (!q.page || !metadata.pages.includes(q.page) || q.marks?.some((n) => !metadata.pages.includes(n)))
      throw new Problem(400, "Page unavailable");
  } else if (q.marks || q.page) throw new Problem(400, "Select a resource first");
  // Manual page numbers belong to the learner's copy. A reader uses an approved page reference.
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`insert into wb_positions(owner,book,position) values(${owner},${p.id},'{}') on conflict do nothing`,
    );
    const { position } = await one<{ position: c.ReadingPosition }>(
      sql`select position from wb_positions where owner=${owner} and book=${p.id} for update`,
      tx,
    );
    const next = { ...position, ...q };
    if (q.resource && q.page) {
      const documents = { ...position.documents };
      if (position.resource && position.page)
        documents[position.resource] = { page: position.page, marks: position.marks ?? [] };
      next.marks = q.marks ?? documents[q.resource]?.marks ?? [];
      documents[q.resource] = { page: q.page, marks: next.marks };
      next.documents = documents;
    }
    await tx.execute(
      sql`update wb_positions set position=${JSON.stringify(next)} where owner=${owner} and book=${p.id}`,
    );
    return next;
  });
});
route(
  "GET",
  "textbooks/:id/search",
  c.byId,
  z.strictObject({ asset: z.string().regex(/^[a-f0-9]{64}$/), q: z.string().trim().max(100) }),
  z.array(z.object({ page: z.number(), excerpt: z.string() })),
  ({ p, q }) =>
    rows(sql`
 select p.page,substring(p.body from greatest(1,strpos(lower(p.body),lower(${q.q}))-36) for 150) excerpt
 from wb_pages p join wb_resources r using(v,asset) join assets a on a.id=r.asset and a.v=r.v
 where r.book=${p.id} and r.asset=${q.asset} and r.published and p.page=any(a.pages)
 and strpos(lower(p.body),lower(${q.q}))>0 order by page limit 50`),
);

route(
  "GET",
  "textbooks/:id/page",
  c.byId,
  z.strictObject({ asset: z.string().regex(/^[a-f0-9]{64}$/), page: z.coerce.number().int().positive() }),
  z.object({ body: z.string() }),
  ({ p, q }) =>
    one(sql`
 select p.body from wb_pages p join wb_resources r using(v,asset)
 join assets a on a.id=r.asset and a.v=r.v
 where r.book=${p.id} and r.asset=${q.asset} and r.published and p.page=${q.page} and p.page=any(a.pages)`),
);
