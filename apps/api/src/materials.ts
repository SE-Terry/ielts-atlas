import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { rows, sql } from "../../../packages/database";
import { checkedAsset, checkedFile } from "../../../packages/database/assets";
import { route, limit, one, Problem } from "./routes";
import * as c from "../../../packages/contracts";
const { empty, page, byId } = c;
const section = sql`select s.id,s.source,s.area,s.asset,s.page,s.end_page,s.audio,s.test_id,s.passage,s.transcript is not null has_transcript,
 array(select n from assets a cross join lateral unnest(a.pages) n where a.id=s.asset and a.v=s.v and a.delivery='pages' and n between s.page and s.end_page order by n) allowed_pages,
 array(select distinct kind from blocks where v=s.v and section_id=s.id and kind is not null order by kind) kinds,
 (select count(*)::int from blocks b join items i on i.v=b.v and i.group_id=b.id where b.v=s.v and b.section_id=s.id) positions,
 ((s.passage is not null or s.audio is not null) and exists(select from blocks b where b.section_id=s.id and b.v=s.v) and not exists(select from blocks b where b.section_id=s.id and b.v=s.v and not ready)) ready from sections s`;
export async function sections(v: string, ids: string[]) {
  const result =
    await rows(sql`select t.*, (select json_agg(json_build_object('id',b.id,'kind',kind,'instructions_and_items',instructions_and_items,'first',first,'last',last,'items',
 (select json_agg(json_build_object('id',i.id,'number',number) order by number) from items i where i.v=b.v and i.group_id=b.id)) order by first,b.id) from blocks b where b.v=${v} and b.section_id=t.id) groups from
 (${section} where s.v=${v} and (s.id=any(${`{${ids.join(",")}}`}::text[]) or s.test_id=any(${`{${ids.join(",")}}`}::text[]))) t order by t.page,t.id`);
  return c.sectionDetail.array().parse(result);
}
const filters = page.extend({ module: c.moduleName.optional() });
route("GET", "reading/tests", empty, filters, c.paper.array(), ({ v, q }) =>
  rows(
    sql`select * from papers where v=${v} and area like ${`${q.module ?? "%"} Reading`} order by id ${limit(q)}`,
  ),
);
route(
  "GET",
  "reading/tests/:id",
  byId,
  empty,
  c.paperDetail,
  async ({ v, p }) => ({
    ...(await one(sql`select * from papers where v=${v} and id=${p.id} and area like '%Reading'`)),
    sections: await sections(v, [p.id]),
  }),
);
for (const [path, audio] of [
  ["listening/exercises", true],
  ["reading/passages", false],
] as const) {
  route("GET", path, empty, filters, c.section.array(), ({ v, q }) =>
    rows(
      sql`${section} where s.v=${v} and (s.audio is not null)=${audio} ${q.module ? sql`and s.area=${`${q.module} Reading`}` : sql``} order by s.id ${limit(q)}`,
    ),
  );
  route("GET", `${path}/:id`, byId, empty, c.sectionDetail, async ({ v, p }) => {
    const found = (await sections(v, [p.id])).find((s) => s.id === p.id && !!s.audio === audio);
    if (!found) throw new Problem(404, "Unknown section");
    return found;
  });
}
const metadata = sql`select a.id,a.mime,a.duration,a.size::int,a.delivery,a.pages,a.path,d.source,d.filename from assets a join documents d on d.asset=a.id and d.v=a.v where a.delivery!='blocked'`;
type Stored = { id: string; path: string; delivery: string; mime: string; pages: number[] };
const run = promisify(execFile);
/** A file's id is the checksum of its content, so its number of pages never changes. */
const counted = new Map<string, number>();
/** The pages that may be drawn: the approved ones, or all of a PDF that learners may open whole. None if it cannot be read. */
async function drawable(a: Stored) {
  if (a.delivery === "pages") return a.pages;
  if (a.mime !== "application/pdf") return [];
  if (!counted.has(a.id))
    try {
      const { stdout } = await run("pdfinfo", [await checkedFile(a.id, a.path)], { timeout: 15000 });
      counted.set(a.id, Number(/^Pages:\s+(\d+)/m.exec(stdout)?.[1] ?? 0));
    } catch {
      return [];
    }
  return Array.from({ length: counted.get(a.id) ?? 0 }, (_, i) => i + 1);
}
/** An exam keeps the catalogue version it was created on, so its pages and recordings stay readable to its owner. */
const pinned = (owner: string) => sql`a.v in (select e.v from exams e where e.owner=${owner})`;
route("GET", "assets/:id", byId, empty, c.asset, async ({ v, p, owner }) => {
  const asset = await one<Stored>(sql`${metadata} and a.id=${p.id} and (a.v=${v} or exists (
    select 1 from wb_resources wr where wr.asset=a.id and wr.v=a.v and wr.published
  ) or ${pinned(owner)}) order by (a.v=${v}) desc limit 1`);
  return { ...asset, pages: await drawable(asset) };
});
route(
  "GET",
  "assets/:id/content",
  byId,
  z.strictObject({ page: z.coerce.number().int().positive().optional() }),
  null,
  async ({ v, p, q, res, req, owner }) => {
    const asset = await one<Stored>(
      sql`${metadata} and a.id=${p.id} and (a.v=${v} or exists (
    select 1 from wb_resources wr where wr.asset=a.id and wr.v=a.v and wr.published
  ) or ${pinned(owner)}) order by (a.v=${v}) desc limit 1`,
    );
    if (q.page === undefined ? asset.delivery === "pages" : !(await drawable(asset)).includes(q.page))
      throw new Problem(404, "Page unavailable");
    const found = async <T>(open: () => T | Promise<T>) => {
      try {
        return await open();
      } catch {
        throw new Problem(404, "Asset unavailable");
      }
    };
    const headers = () => res.set({ "Cache-Control": asset.delivery === "pages" || asset.path.startsWith("textbooks/")?"private, no-store":"private, max-age=300", "X-Content-Type-Options": "nosniff" });
    if (q.page !== undefined) {
      const n = String(q.page);
      const file = await found(() => checkedFile(p.id, asset.path));
      if (res.destroyed) return;
      const { stdout } = await run(
        "pdftoppm",
        ["-png", "-scale-to", "1600", "-singlefile", "-f", n, "-l", n, file],
        { encoding: "buffer", maxBuffer: 12e6, timeout: 15000 },
      );
      if (res.destroyed) return; // the reader turned the page while this one was being drawn
      headers();
      return res.type("png").send(stdout);
    }
    const { data } = await found(() => checkedAsset(p.id, asset.path));
    headers();
    res.type(asset.mime).set("Accept-Ranges", "bytes");
    if (!req.headers.range) return res.send(data);
    const ranges = req.range(data.length);
    if (!ranges || typeof ranges === "number" || ranges.type !== "bytes" || ranges.length !== 1)
      return res.status(416).set("Content-Range", `bytes */${data.length}`).end();
    const { start, end } = ranges[0];
    return res
      .status(206)
      .set("Content-Range", `bytes ${start}-${end}/${data.length}`)
      .send(data.subarray(start, end + 1));
  },
);
