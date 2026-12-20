/** Local operator command. No server route accepts course packages or files. */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, sep } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { activities, parsePackage } from "../apps/api/src/course-package";
import { book, bookResource as resource } from "../packages/contracts/learn";
import { db, pool, rows, sql } from "../packages/database";
import { hash } from "../packages/database/assets";

const dry = process.argv.includes("--dry-run");
const publish = process.argv.includes("--publish-reviewed");
const adminJob = process.argv.find((arg) => arg.startsWith("--admin-import="))?.split("=")[1];
if (adminJob !== undefined && (!publish || !z.uuid().safeParse(adminJob).success))
  throw Error("Use --admin-import=<uuid> with --publish-reviewed");
const v = "atlas-learning-v1";
const root = realpathSync(z.string().min(1).parse(process.env.TEXTBOOK_ROOT));
const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
function safe(path: string) {
  const file = realpathSync(path);
  if (!file.startsWith(root + sep)) throw Error("Path outside textbook storage");
  return file;
}
const original = (file: string) => safe(join(root, "original", file));
const recommendations: Record<string, string> = {
  "mindset-foundation": "foundation",
  "mindset-1": "developing",
  "mindset-2": "intermediate",
  "mindset-3": "advanced",
  "complete-4": "developing",
  "complete-5": "intermediate",
  "complete-6": "advanced",
};
const books = z
  .array(book)
  .parse(json("config/textbooks.json"))
  .map((b) => ({ ...b, programme: recommendations[b.id] }));
books.push({
  id: "field-guide",
  title: "A field guide to evidence",
  publisher: "IELTS Atlas",
  series: "Atlas originals",
  edition: "First edition",
  level: "Study guide",
  description:
    "Three short lessons on finding evidence, listening for corrections and qualifying conclusions.",
  programme: "intermediate",
});
const packages = readdirSync("courses")
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => parsePackage(json(join("courses", f))));
function unique(values: string[]) {
  if (new Set(values).size !== values.length) throw Error("Duplicate identifier");
}
unique(books.map((b) => b.id));
unique(packages.map((c) => c.id));
for (const b of books)
  if (!packages.some((p) => p.id === b.programme)) throw Error("Missing companion programme");
type Media = {
  bookId?: string;
  source: string;
  path: string;
  size: number;
  meta: z.infer<typeof resource>;
  texts: string[];
};
const files = new Map<string, Media>();
function add(
  path: string,
  category: string,
  title: string,
  bookId?: string,
  pages: number[] = [],
  texts: string[] = [],
  info: Record<string, unknown> = {},
) {
  const data = readFileSync(safe(path));
  const id = hash(data);
  const pdf = category !== "audio";
  const mime = pdf ? "application/pdf" : String(info.mime ?? "audio/mpeg");
  if (pdf && (!pages.length || !data.subarray(0, 1024).includes("%PDF-"))) throw Error("Invalid PDF");
  if (!pdf && !/^audio\/(mpeg|mp4|wav|ogg|flac|aac)$/.test(mime)) throw Error("Invalid audio");
  const duration = pdf
    ? null
    : typeof info.duration === "number"
      ? info.duration
      : Number(
          execFileSync(
            "ffprobe",
            ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
            {
              timeout: 15000,
            },
          )
            .toString()
            .trim(),
        );
  if (!pdf && !(duration && duration > 0)) throw Error("Unplayable audio");
  const meta = resource.parse({
    title,
    category,
    id,
    mime,
    pages,
    duration,
    editionIsbn: info.isbn ?? undefined,
    sections: info.sections,
    linkedAudio: info.linkedAudio,
    track: info.track,
    unit: info.unit,
    transcript: info.transcript,
  });
  if (files.has(id) && (files.get(id)?.bookId !== bookId || !isDeepStrictEqual(files.get(id)?.meta, meta)))
    throw Error("Conflicting resource permissions");
  files.set(id, { bookId, source: bookId ?? "atlas-original", path, size: data.length, meta, texts });
  return id;
}
const guide = original("field-guide.pdf");
const guideText = execFileSync("pdftotext", ["-layout", guide, "-"])
  .toString()
  .split("\f")
  .filter((s) => s.trim());
if (guideText.length !== 3) throw Error("Unexpected guide revision");
add(guide, "student-book", "A field guide to evidence", "field-guide", [1, 2, 3], guideText);
add(original("field-guide.mp3"), "audio", "A change of meeting point", "field-guide", [], [], {
  unit: "Listen for corrections",
  track: "1",
  transcript: "We planned to meet at the theatre, but the entrance is closed. Meet at the bookshop instead.",
});
for (const p of packages) {
  if (p.source !== "Atlas original")
    throw Error("Only reviewed original curriculum can be published by this command");
  for (const a of activities(p))
    if (a.audio) {
      if (!a.audio.endsWith(".mp3")) throw Error("Unresolved track reference");
      a.audio = add(original(a.audio), "audio", a.title);
    }
}
if (publish) {
  const python = process.env.ADMIN_INTAKE_PYTHON;
  const args = python
    ? ["-c", "from ielts_kb.acquisition.textbooks import app; app()"]
    : ["run", "--offline", "ielts-kb", "textbooks"];
  execFileSync(python || "uv", [...args, "validate", "--root", root], {
    env: { ...process.env, PYTHONPATH: join(process.cwd(), "src") },
    timeout: 1200000,
  });
  for (const r of json(safe(join(root, "staging.json")))) {
    if (!r.eligible || r.reviewRequired) continue;
    if (!recommendations[r.bookId] || !r.rightsEvidence) throw Error("Invalid resource provenance");
    const info = json(safe(r.extractionPath));
    if (info.sha256 !== r.sha256 || info.reviewRequired) throw Error("Stale review");
    const texts = r.displayPages.map((n: number) => {
      const p = info.pages.find((item: { page: number }) => item.page === n);
      if (!p || p.reviewRequired) throw Error("Unreviewed page");
      return p.blocks.map((b: { text: string }) => b.text).join("\n");
    });
    if (
      add(r.path, r.category, r.title, r.bookId, r.displayPages, texts, { ...r, duration: info.duration }) !==
      r.sha256
    )
      throw Error("Hash mismatch");
  }
}
try {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(61006)`);
    if (adminJob) {
      // Import Centre decisions narrow an already reviewed manifest. They never grant delivery.
      const [job] = await rows<{
        review: Record<string, { bookId: string | null; exclude: boolean }>;
        result: { items: { sha256: string; validated: boolean }[] };
      }>(
        sql`select review,result from admin_imports where id=${adminJob}
          and status in ('completed','partially_completed') for share`,
        tx,
      );
      if (!job) throw Error("Complete the Import Centre job first");
      const checked = new Set(job.result.items.filter((i) => i.validated).map((i) => i.sha256));
      for (const [id, f] of files) {
        const decision = job.review[id];
        if (!decision || decision.exclude || !checked.has(id)) files.delete(id);
        else if (!f.bookId || decision.bookId !== f.bookId || f.bookId === "field-guide")
          throw Error("Intake decision conflicts with reviewed volume");
      }
      if (!files.size) throw Error("No approved assets match this intake");
    }
    for (const p of packages) {
      const [old] = await rows(
        sql`select body from wb_courses where id=${p.id} and version=${p.version}`,
        tx,
      );
      if (old && !isDeepStrictEqual(old.body, p))
        throw Error("Version already used. Increment the course version.");
    }
    const existing = await rows<{ asset: string; book: string | null }>(
      sql`select asset,book from wb_resources where v=${v}`,
      tx,
    );
    for (const row of existing)
      if (files.has(row.asset) && (files.get(row.asset)?.bookId ?? null) !== row.book)
        throw Error("Ambiguous asset ownership");
    if (dry) return;

    await tx.execute(
      sql`insert into versions(v,manifest) values(${v},'{"type":"learning"}') on conflict do nothing`,
    );
    for (const p of adminJob ? [] : packages)
      await tx.execute(
        sql`insert into wb_courses(id,version,body) values(${p.id},${p.version},${JSON.stringify(p)}) on conflict do nothing`,
      );
    for (const b of adminJob ? [] : books)
      await tx.execute(
        sql`insert into wb_books(id,metadata) values(${b.id},${JSON.stringify(b)}) on conflict(id) do update set metadata=excluded.metadata where not exists (select 1 from admin_revisions where kind='book' and target=excluded.id)`,
      );
    // Only a complete manifest may retire absent assets. A scoped job is incremental.
    if (!adminJob) {
      const ids = [...files.keys()];
      await tx.execute(sql`update assets a set delivery='blocked'
        from wb_resources r where a.v=r.v and r.v=${v} and a.id=r.asset
          and (r.book='field-guide' or (${publish} and r.book is not null))
          and not (r.asset=any(${"{" + ids.join(",") + "}"}::text[]))`);
      await tx.execute(sql`update wb_resources r set published=false from assets a
        where r.v=${v} and a.v=r.v and a.id=r.asset and a.delivery='blocked'`);
    }
    for (const { bookId, source, path: sourcePath, size, meta, texts } of files.values()) {
      const { id, mime, pages, duration } = meta;
      const path = id.slice(0, 2) + "/" + id + "." + mime.split("/")[1];
      const dest = join(root, "attachments", path);
      mkdirSync(dirname(dest), { recursive: true, mode: 0o700 });
      safe(dirname(dest));
      if (!existsSync(dest)) linkSync(sourcePath, dest);
      safe(dest);
      if (hash(readFileSync(dest)) !== id) throw Error("Corrupt stored asset");
      const b = books.find((b) => b.id === bookId);
      await tx.execute(
        sql`insert into sources(v,id,publisher,permission) values(${v},${source},${b?.publisher ?? "IELTS Atlas"},'Approved local study only') on conflict do nothing`,
      );
      await tx.execute(sql`insert into assets(v,id,path,size,mime,duration,delivery,pages)
 values(${v},${id},${"textbooks/" + path},${size},${mime},${duration},${pages.length ? "pages" : "file"},${sql.raw("ARRAY[" + pages.join(",") + "]::integer[]")})
 on conflict(v,id) do update set pages=excluded.pages,path=excluded.path,delivery=excluded.delivery`);
      await tx.execute(sql`insert into documents(v,id,source,category,asset,filename,acquired_at)
 values(${v},${id},${source},'learning',${id},${meta.title},now()) on conflict do nothing`);
      await tx.execute(sql`insert into wb_resources(v,asset,book,metadata,published) values(${v},${id},${bookId ?? null},${JSON.stringify(meta)},true)
 on conflict(v,asset) do update set metadata=case
   when exists(select 1 from admin_revisions where kind='resource' and target=excluded.asset)
   then excluded.metadata || (wb_resources.metadata - 'pages' - 'sections' - 'editionIsbn' - 'mime' - 'duration')
   else excluded.metadata end, book=excluded.book`);
      await tx.execute(
        sql`delete from wb_pages where v=${v} and asset=${id} and page<>all(${"{" + pages.join(",") + "}"}::int[])`,
      );
      for (const [i, n] of pages.entries())
        await tx.execute(
          sql`insert into wb_pages values(${v},${id},${n},${texts[i]}) on conflict(v,asset,page) do update set body=excluded.body`,
        );
    }
  });
  const report = {
    passed: true,
    dryRun: dry,
    reviewedPublication: publish,
    books: books.length,
    assets: files.size,
    courses: packages.map((p) => ({
      id: p.id,
      version: p.version,
      units: p.units.length,
      lessons: p.units.flatMap((u) => u.lessons).length,
      activities: activities(p).length,
      objective: activities(p).filter((a) => a.answers).length,
    })),
  };
  mkdirSync("reports", { recursive: true });
  writeFileSync("reports/phase6a-content-validation.json", JSON.stringify(report, null, 2));
  console.log(report);
} finally {
  await pool.end();
}
