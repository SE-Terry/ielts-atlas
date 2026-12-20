/**
 * Synthetic data for the admin portal's development and test databases (Phase 6D).
 * Refuses any database except the dedicated admin test container. Never reads learner data.
 *   node --env-file=.env.admin-test --import tsx scripts/admin-seed.ts
 * Writes generated sign-in details to ~/.config/ielts-atlas-admin/<db>-credentials.json (mode 600).
 */
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { hashPassword } from "better-auth/crypto";
import { adminTestTarget } from "../packages/database/admin-test-target";

const target = adminTestTarget(process.env.DATABASE_URL);
const { db, pool, sql } = await import("../packages/database");
const { parsePackage } = await import("../apps/api/src/course-package");

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const password = () => randomBytes(12).toString("base64url");

/** A small valid PDF with one line of text per page. */
function pdf(title: string, pages: number) {
  const objects: string[] = [];
  const kids: number[] = [];
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push("PAGES");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  for (let i = 1; i <= pages; i++) {
    const text = `BT /F1 18 Tf 72 720 Td (${title} - synthetic page ${i}) Tj ET`;
    objects.push(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objects.length} 0 R >>`);
    kids.push(objects.length);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${pages} >>`;
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
function tone(seconds: number, hz: number) {
  return execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", `sine=frequency=${hz}:duration=${seconds}`, "-ac", "1", "-b:a", "32k", "-f", "mp3", "-"]);
}

const root = String(process.env.TEXTBOOK_ROOT);
function store(data: Buffer, ext: string) {
  const id = sha(data);
  const dir = join(root, "attachments", id.slice(0, 2));
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(join(dir, `${id}.${ext}`), data, { mode: 0o600 });
  return { id, path: `textbooks/${id.slice(0, 2)}/${id}.${ext}`, size: data.length };
}

const v = "atlas-learning-v1";
const credentials: Record<string, { email: string; password: string }> = {};
await db.transaction(async (tx) => {
  // Accounts
  for (const [key, name, role] of [
    ["owner", "Synthetic Owner", "owner"],
    ["learner", "Synthetic Learner", "learner"],
    ["second", "Second Learner", "learner"],
  ] as const) {
    const email = `admin-${key}@atlas.test`;
    const secret = password();
    credentials[key] = { email, password: secret };
    const [existing] = (await tx.execute<{ id: string }>(sql`select id from "user" where email=${email}`)).rows;
    const id = existing?.id ?? crypto.randomUUID();
    if (!existing)
      await tx.execute(sql`insert into "user"(id,name,email,"emailVerified","createdAt","updatedAt",role) values(${id},${name},${email},true,now(),now(),${role})`);
    await tx.execute(sql`update "user" set role=${role},status='active' where id=${id}`);
    await tx.execute(sql`delete from account where "userId"=${id}`);
    await tx.execute(sql`insert into account(id,"accountId","providerId","userId",password,"createdAt","updatedAt")
      values(${crypto.randomUUID()},${id},'credential',${id},${await hashPassword(secret)},now(),now())`);
  }

  // Synthetic textbook with a three-page PDF and two recordings
  await tx.execute(sql`insert into versions(v,manifest) values(${v},'{"type":"learning"}') on conflict do nothing`);
  const book = {
    id: "synthetic-course-book",
    series: "Synthetic Series",
    title: "Synthetic Course Book",
    level: "Level 1",
    publisher: "Atlas test fixtures",
    edition: "First edition",
    description: "Invented material for admin portal tests. Not a real textbook.",
  };
  await tx.execute(sql`insert into wb_books(id,metadata) values(${book.id},${JSON.stringify(book)}) on conflict(id) do update set metadata=excluded.metadata`);
  await tx.execute(sql`insert into wb_books(id,metadata) values('synthetic-other-book',${JSON.stringify({ ...book, id: "synthetic-other-book", title: "Synthetic Other Book", level: "Level 2" })}) on conflict(id) do nothing`);
  const files = [
    { data: pdf("Synthetic Course Book", 3), ext: "pdf", mime: "application/pdf", book: book.id, meta: { title: "Student's Book", category: "Student's Book", pages: [1, 2, 3], duration: null }, published: true },
    { data: tone(3, 440), ext: "mp3", mime: "audio/mpeg", book: book.id, meta: { title: "Track 1.01", category: "Class audio", pages: [], duration: 3, track: "1.01", unit: "1" }, published: true },
    { data: tone(2, 660), ext: "mp3", mime: "audio/mpeg", book: book.id, meta: { title: "Track 1.02", category: "Class audio", pages: [], duration: 2, track: "1.02", unit: "1" }, published: false },
    { data: tone(2, 880), ext: "mp3", mime: "audio/mpeg", book: "synthetic-other-book", meta: { title: "Other book track", category: "Class audio", pages: [], duration: 2, track: "2.01" }, published: true },
    { data: pdf("Synthetic Teacher Notes", 1), ext: "pdf", mime: "application/pdf", book: book.id, meta: { title: "Teacher notes", category: "Teacher resource", pages: [1], duration: null }, published: false },
  ];
  for (const f of files) {
    const s = store(f.data, f.ext);
    await tx.execute(sql`insert into assets(v,id,path,size,mime,duration,delivery,pages) values(${v},${s.id},${s.path},${s.size},${f.mime},${f.meta.duration},${f.mime==='application/pdf'?'pages':'file'},${`{${f.meta.pages.join(",")}}`}::int[]) on conflict(v,id) do update set delivery=excluded.delivery`);
    await tx.execute(sql`insert into sources(v,id,publisher,permission) values(${v},${f.book},'Atlas fixtures','Synthetic') on conflict do nothing`);
    await tx.execute(sql`insert into documents(v,id,source,category,asset,filename,acquired_at)
        values(${v},${s.id},${f.book},'learning',${s.id},${f.meta.title},now()) on conflict do nothing`);
    await tx.execute(sql`insert into wb_resources(v,asset,book,metadata,published) values(${v},${s.id},${f.book},${JSON.stringify({ id: s.id, mime: f.mime, ...f.meta })},${f.published})
      on conflict(v,asset) do update set metadata=excluded.metadata,published=excluded.published`);
    if (f.mime === "application/pdf")
      for (const page of f.meta.pages)
        await tx.execute(sql`insert into wb_pages(v,asset,page,body) values(${v},${s.id},${page},${`Synthetic page ${page} text`}) on conflict do nothing`);
  }

  // One synthetic course, version 1, published
  const course = parsePackage(JSON.parse(readFileSync("courses/foundation.json", "utf8")));
  const body = { ...course, id: "synthetic-course", title: "Synthetic course", version: 1, source: "Atlas test fixture" };
  await tx.execute(sql`insert into wb_courses(id,version,body,published) values('synthetic-course',1,${JSON.stringify(parsePackage(body))},true) on conflict do nothing`);

  // A failed and a partially completed assessment (no real learner text)
  const [learner] = (await tx.execute<{ id: string }>(sql`select id from "user" where email='admin-learner@atlas.test'`)).rows;
  const [pv] = (await tx.execute<{ v: string }>(sql`select v from publication`)).rows;
  const [prompt] = (await tx.execute<{ id: string }>(sql`select id from prompts where v=${pv.v} and skill='writing' order by id limit 1`)).rows;
  if (!(await tx.execute(sql`select 1 from assessment_jobs where owner=${learner.id}`)).rowCount) {
    for (const status of ["failed", "partially_completed"]) {
      const [practice] = (await tx.execute<{ id: string }>(sql`insert into practices(owner,v,skill,mode,status,finished) values(${learner.id},${pv.v},'writing','task','completed',now()) returning id`)).rows;
      await tx.execute(sql`insert into selections(session_id,v,entity,ordinal) values(${practice.id},${pv.v},${prompt.id},0)`);
      const text = "Synthetic essay used only by admin portal tests.";
      const [rev] = (await tx.execute<{ id: string }>(sql`insert into submission_revisions(owner,session_id,ordinal,skill,prompt_id,prompt,response,words,checksum)
        values(${learner.id},${practice.id},0,'writing',${prompt.id},'{}',${text},8,${sha(Buffer.from(text + status))}) returning id`)).rows;
      const [job] = (await tx.execute<{ id: string }>(sql`insert into assessment_jobs(owner,revision_id,skill,mode,status,rubric_version,prompt_version,error,finished)
        values(${learner.id},${rev.id},'writing','dual',${status},'test','test',${status === "failed" ? "Gemini timed out after 120 s" : null},now()) returning id`)).rows;
      await tx.execute(sql`insert into assessment_runs(job_id,role,provider,status,attempts,error,started,finished) values
        (${job.id},'review:local','local','completed',1,null,now()-interval '3 minutes',now()-interval '1 minute'),
        (${job.id},'review:gemini','gemini','failed',3,'Request timed out (key=AIzaFAKEFAKEFAKEFAKEFAKE1234) at https://example.invalid/v1',now()-interval '3 minutes',now())`);
      await tx.execute(sql`insert into assessment_events(job_id,stage,status,detail) values(${job.id},'review:gemini','failed','The cloud reviewer did not answer')`);
    }
  }
});

const file = join(homedir(), ".config", "ielts-atlas-admin", `${target.pathname.slice(1)}-credentials.json`);
mkdirSync(join(homedir(), ".config", "ielts-atlas-admin"), { recursive: true, mode: 0o700 });
writeFileSync(file, `${JSON.stringify(credentials, null, 2)}\n`, { mode: 0o600 });
console.log(`Seeded ${target.pathname.slice(1)}. Sign-in details: ${file}`);
await pool.end();
