/**
 * Admin portal integration tests (Phase 6D). They run only against the dedicated admin test
 * database (127.0.0.1:55481/atlas_admin_test), seeded by scripts/admin-seed.ts:
 *   pnpm test:admin
 * Mock AI only (AI_ENABLED=false); nothing here calls a model or the learner production stack.
 */
import { readFileSync } from "node:fs";
import type { Server } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminTestTarget } from "../../../packages/database/admin-test-target";

const testDb = adminTestTarget(process.env.DATABASE_URL).pathname.slice(1);
const { db, rows, sql, pool } = await import("../../../packages/database");
const { adminApp } = await import("../src/admin/server");
const { adminEnv } = await import("../src/admin/env");

type Account = { email: string; password: string };
const creds: Record<"owner" | "learner" | "second", Account> = JSON.parse(
  readFileSync(join(homedir(), ".config/ielts-atlas-admin", `${testDb}-credentials.json`), "utf8"),
);
const ORIGIN = adminEnv.ADMIN_ORIGIN;
let server: Server;
let base = "";

/** A tiny client that keeps the admin cookie and sends the headers a browser on the portal would. */
class Client {
  cookie = "";
  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const write = method !== "GET";
    const res = await fetch(`${base}/api/admin${path}`, {
      method,
      redirect: "manual",
      headers: {
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...(write ? { origin: ORIGIN, "x-atlas-admin": "1" } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === "string" || body instanceof Uint8Array ? (body as BodyInit) : JSON.stringify(body),
    });
    const set = res.headers.getSetCookie().filter((c) => !/Max-Age=0/i.test(c));
    if (set.length) this.cookie = set.map((c) => c.split(";")[0]).join("; ");
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: res.status, json, cookies: res.headers.getSetCookie() };
  }
  signIn(a: Account) {
    return this.req("POST", "/auth/sign-in/email", { email: a.email, password: a.password });
  }
}

const owner = new Client();

beforeAll(async () => {
  server = adminApp().listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
  expect((await owner.signIn(creds.owner)).status).toBe(200);
});
afterAll(async () => {
  server?.close();
  await pool.end();
});

describe("authentication and authorization", () => {
  it("refuses unauthenticated requests on every router", async () => {
    const anon = new Client();
    for (const p of ["/overview", "/users", "/textbooks", "/catalog/writing", "/catalog-coverage", "/courses", "/imports", "/ai/jobs", "/system/health", "/audit", "/me"])
      expect((await anon.req("GET", p)).status, p).toBe(401);
  });

  it("refuses a learner at sign-in and leaves no usable cookie", async () => {
    const learner = new Client();
    const r = await learner.signIn(creds.learner);
    expect(r.status).toBe(403);
    expect(r.cookies.every((c) => /Max-Age=0/i.test(c) || !/session_token/.test(c))).toBe(true);
    expect((await learner.req("GET", "/overview")).status).toBe(401);
    const [row] = await rows<{ action: string; outcome: string }>(sql`select action,outcome from admin_audit where outcome='denied' order by id desc limit 1`);
    expect(row.outcome).toBe("denied");
  });

  it("ignores forged identity headers from clients", async () => {
    const anon = new Client();
    const forged: Record<string, string>[] = [{ "tailscale-user-login": creds.owner.email }, { "x-forwarded-user": creds.owner.email }, { "x-atlas-client-ip": "127.0.0.1" }, { "x-forwarded-for": "127.0.0.1" }];
    for (const h of forged)
      expect((await anon.req("GET", "/overview", undefined, h)).status).toBe(401);
  });

  it("refuses public client addresses even with a valid owner session", async () => {
    for (const ip of ["203.0.113.9", "8.8.8.8, 127.0.0.1", "2001:db8::1"])
      expect((await owner.req("GET", "/overview", undefined, { "x-forwarded-for": ip })).status, ip).toBe(403);
    for (const ip of ["100.101.102.103", "100.101.102.103, 127.0.0.1", "fd7a:115c:a1e0::1", "127.0.0.1"])
      expect((await owner.req("GET", "/overview", undefined, { "x-forwarded-for": ip })).status, ip).toBe(200);
  });

  it("does not accept a learner session token as an admin session", async () => {
    const [s] = await rows<{ token: string }>(sql`select s.token from session s left join admin_sessions a on a.session_id=s.id where a.session_id is null limit 1`);
    const anon = new Client();
    anon.cookie = `atlas-admin.session_token=${s?.token ?? "none"}; better-auth.session_token=${s?.token ?? "none"}`;
    expect((await anon.req("GET", "/overview")).status).toBe(401);
  });

  it("requires the portal origin and the admin header on writes", async () => {
    const body = { name: "CSRF", email: "csrf@atlas.test" };
    expect((await owner.req("POST", "/users", body, { "x-atlas-admin": "" })).status).toBe(403);
    expect((await owner.req("POST", "/users", body, { origin: "https://evil.example" })).status).toBe(403);
    expect((await owner.req("POST", "/users", body, { origin: "" })).status).toBe(403);
  });

  it("sends no-store and security headers", async () => {
    const res = await fetch(`${base}/api/admin/overview`, { headers: { cookie: owner.cookie } });
    expect(res.headers.get("cache-control")).toMatch(/no-store/);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-request-id")).toBeTruthy();
  });
});

describe("user management", () => {
  let id = "";
  let temp = "";
  const email = `itest-${Date.now()}@atlas.test`;

  it("creates a learner with a one-time password that is never stored in plain text or audited", async () => {
    const r = await owner.req("POST", "/users", { name: "Integration Learner", email });
    expect(r.status).toBe(200);
    id = r.json.id;
    temp = r.json.temporaryPassword;
    expect(temp.length).toBeGreaterThanOrEqual(12);
    const [acc] = await rows<{ password: string }>(sql`select password from account where "userId"=${id}`);
    expect(acc.password).not.toContain(temp);
    const audit = await rows<{ s: string }>(sql`select coalesce(summary::text,'') s from admin_audit where target_id=${id}`);
    expect(audit.some((a) => a.s.includes(temp))).toBe(false);
    expect((await owner.req("POST", "/users", { name: "Dup", email })).status).toBe(409);
  });

  it("disables, restores and resets a learner, revoking sessions each time", async () => {
    expect((await owner.req("POST", `/users/${id}/status`, { status: "disabled" })).status).toBe(200);
    const [u] = await rows<{ status: string }>(sql`select status from "user" where id=${id}`);
    expect(u.status).toBe("disabled");
    // History survives: the row and its account remain.
    expect((await rows(sql`select 1 from account where "userId"=${id}`)).length).toBe(1);
    expect((await owner.req("POST", `/users/${id}/status`, { status: "active" })).status).toBe(200);
    const reset = await owner.req("POST", `/users/${id}/password`, {});
    expect(reset.status).toBe(200);
    expect(reset.json.temporaryPassword).not.toBe(temp);
  });

  it("refuses learner self-promotion through unknown fields", async () => {
    expect((await owner.req("PATCH", `/users/${id}`, { isAdmin: true })).status).toBe(400);
  });

  it("does not let a learner set their own role or status through the learner auth API", async () => {
    const { auth } = await import("../../../packages/database");
    const signIn = await auth.api.signInEmail({ body: { email: creds.second.email, password: creds.second.password }, asResponse: true });
    expect(signIn.status).toBe(200);
    const cookie = signIn.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const headers = new Headers({ cookie, origin: process.env.AUTH_BASE_URL ?? "" });
    const name = `Second Learner ${Date.now()}`;
    const res = await auth.api.updateUser({ body: { name, role: "owner", status: "active" } as never, headers, asResponse: true });
    const [u] = await rows<{ role: string; name: string }>(sql`select role,name from "user" where email=${creds.second.email}`);
    // Either the update is refused outright or the name changes and role is ignored; never a promotion.
    if (res.status === 200) expect(u.name).toBe(name);
    expect(u.role).toBe("learner");
    const r = await new Client().signIn(creds.second);
    expect(r.status).toBe(403);
  });

  it("protects the last active owner", async () => {
    const me = (await owner.req("GET", "/me")).json;
    expect((await owner.req("PATCH", `/users/${me.id}`, { role: "learner" })).status).toBeGreaterThanOrEqual(400);
    expect((await owner.req("POST", `/users/${me.id}/status`, { status: "disabled" })).status).toBeGreaterThanOrEqual(400);
    const [o] = await rows<{ n: number }>(sql`select count(*)::int n from "user" where role='owner' and status='active'`);
    expect(o.n).toBeGreaterThanOrEqual(1);
  });

  it("deletes only a disabled learner, with the email typed back", async () => {
    expect((await owner.req("DELETE", `/users/${id}`, { confirmEmail: email, acknowledgeHistory: true })).status).toBe(409);
    await owner.req("POST", `/users/${id}/status`, { status: "archived" });
    // A textbook attempt made inside a practice: attempts cannot be changed, only deleted.
    const exercise = `delete-test-${Date.now()}`;
    await rows(sql`insert into wb_textbook_exercises(id,v,asset,book_id,unit_key,edition,section,exercise_number,title,page_start,page_end,skill,academic_relevance,question_type,instructions,content,answer_spec,learning_objective,estimated_minutes,validation_state,interactive_mode)
      select ${exercise},v,asset,book,'u1','1','Test','1','Invented exercise',1,1,'reading','shared_ielts','short_answer','Answer.','{}'::jsonb,'{}'::jsonb,'Test',5,'verified','objective' from wb_resources where book is not null limit 1`);
    const [practice] = await rows<{ id: string }>(sql`insert into practices(owner,v,skill,mode,status) select ${id},v,'reading','practice','completed' from publication returning id`);
    await rows(sql`insert into wb_exercise_attempts(owner,exercise_id,response,practice_id) values(${id},${exercise},'{}'::jsonb,${practice.id})`);
    // A word of their own, with its card.
    await rows(sql`insert into identities(id,kind) values('own-delete-test','own_word')`);
    await rows(sql`insert into own_words(id,owner,word,meaning) values('own-delete-test',${id},'upskill','To learn new skills.')`);
    await rows(sql`insert into cards(owner,id,state,due) values(${id},'own-delete-test','{}'::jsonb,now())`);
    expect((await owner.req("DELETE", `/users/${id}`, { confirmEmail: "wrong@atlas.test", acknowledgeHistory: true })).status).toBe(400);
    expect((await owner.req("DELETE", `/users/${id}`, { confirmEmail: email, acknowledgeHistory: true })).status).toBe(200);
    expect((await rows(sql`select 1 from "user" where id=${id}`)).length).toBe(0);
    expect((await rows(sql`select 1 from own_words where owner=${id} union all select 1 from identities where id='own-delete-test'`)).length).toBe(0);
    await rows(sql`delete from wb_textbook_exercises where id=${exercise}`);
  });
});

describe("question coverage", () => {
  it("lists every question learners cannot see, with a reason, and follows a repair", async () => {
    const [{ v }] = await rows<{ v: string }>(sql`select v from publication`);
    const [p] = await rows<{ id: string; area: string }>(sql`select id,area from prompts p where v=${v} and ready and skill='writing' and part=2
      and not exists(select 1 from prompts x where x.v=p.v and x.canonical_id=p.canonical_id and x.id<>p.id) order by id limit 1`);
    const before = (await owner.req("GET", "/catalog-coverage")).json;
    const row = (d: any) => d.datasets.find((x: any) => x.area === p.area);
    await rows(sql`update prompts set ready=false where v=${v} and id=${p.id}`);
    try {
      const hidden = (await owner.req("GET", "/catalog-coverage")).json;
      expect(row(hidden)).toMatchObject({ total: row(before).total, ready: row(before).ready - 1 });
      const item = hidden.items.find((x: any) => x.id === p.id);
      expect(item).toMatchObject({ kind: "writing", area: p.area, state: "hidden" });
      expect(item.problem.length).toBeGreaterThan(10);
      expect(item.text.length).toBeGreaterThan(10);
      expect(hidden.items.length).toBe(hidden.datasets.reduce((n: number, d: any) => n + d.total - d.ready, 0));

      const edit = await owner.req("POST", "/catalog-edits", { op: "update", kind: "prompt", entity: p.id, changes: { ready: true } });
      expect(edit.status).toBe(200);
      const fixed = (await owner.req("GET", "/catalog-coverage")).json.items.find((x: any) => x.id === p.id);
      expect(fixed.state).toBe("repaired");
      expect((await owner.req("DELETE", `/catalog-edits/${edit.json.id}`)).status).toBe(200);

      const gone = await owner.req("POST", "/catalog-edits", { op: "withdraw", kind: "prompt", entity: p.id, note: "Coverage test" });
      expect((await owner.req("GET", "/catalog-coverage")).json.items.find((x: any) => x.id === p.id).state).toBe("withdrawn");
      expect((await owner.req("DELETE", `/catalog-edits/${gone.json.id}`)).status).toBe(200);
    } finally {
      await rows(sql`update prompts set ready=true where v=${v} and id=${p.id}`);
    }
  });
});

describe("the picture of a Writing Task 1", () => {
  it("is served to the owner only, and only when it belongs to a question", async () => {
    const [a] = await rows<{ id: string; mime: string }>(sql`select a.id,a.mime from assets a join prompts p on p.v=a.v and p.asset=a.id
      where a.v=(select v from publication) and a.delivery='file' and a.mime like 'image/%' order by a.id limit 1`);
    expect(a, "the dataset has pictures").toBeTruthy();
    expect((await new Client().req("GET", `/catalog-picture/${a.id}`)).status).toBe(401);
    expect((await owner.req("GET", `/catalog-picture/${a.id}`)).status).toBe(200);
    expect((await owner.req("GET", `/catalog-picture/${"0".repeat(64)}`)).status).toBe(404);
    const [other] = await rows<{ id: string }>(sql`select a.id from assets a where a.v=(select v from publication) and a.mime not like 'image/%' order by a.id limit 1`);
    expect((await owner.req("GET", `/catalog-picture/${other.id}`)).status).toBe(404);
  });
});

describe("catalogue revisions", () => {
  it("publishes edits as a new version and leaves the acquired version unchanged", async () => {
    const before = (await owner.req("GET", "/catalog-revision")).json.v as string;
    const list = (await owner.req("GET", "/catalog/writing?limit=1")).json.items;
    const pid = list[0].id as string;
    const [orig] = await rows<{ body: string }>(sql`select c.body from prompts p join canonical c on c.v=p.v and c.id=p.canonical_id where p.v=${before} and p.id=${pid}`);
    const body = `${orig.body} [edited in integration test]`;
    expect((await owner.req("POST", "/catalog-edits", { op: "update", kind: "prompt", entity: pid, changes: { body } })).status).toBe(200);
    expect((await owner.req("POST", "/catalog-edits", { op: "update", kind: "prompt", entity: pid, changes: { notAField: 1 } })).status).toBe(400);
    const [section] = await rows<{id:string; asset:string; page:number; test_id:string}>(sql`
      select id,asset,page,test_id from sections where v=${before} and test_id is not null order by id limit 1`);
    expect((await owner.req("POST","/catalog-edits",{op:"withdraw",kind:"section",entity:section.id,note:"Isolated withdrawal check"})).status).toBe(200);
    const pub = await owner.req("POST", "/catalog-revision/publish", {});
    expect(pub.status).toBe(200);
    const after = (await owner.req("GET", "/catalog-revision")).json.v as string;
    expect(after).not.toBe(before);
    // What was reviewed against the import (lesson notes, chart descriptions) is found through these two names.
    const [{ curated }] = await rows<{ curated: object }>(sql`select manifest->'curated' curated from versions where v=${after}`);
    expect(curated).toMatchObject({ origin: before, base: before });
    const [removed] = await rows(sql`select
      exists(select from sections where v=${before} and id=${section.id}) historical,
      exists(select from sections where v=${after} and id=${section.id}) published,
      exists(select from papers where v=${after} and id=${section.test_id} and complete) complete,
      exists(select from assets where v=${after} and id=${section.asset} and ${section.page}=any(pages)) exposed`);
    expect(removed).toEqual({historical:true,published:false,complete:false,exposed:false});
    const coverage = (await owner.req("GET","/overview")).json.coverage;
    expect(coverage.candidates.some((c:{id:string})=>c.id===section.test_id)).toBe(false);
    const [now] = await rows<{ body: string }>(sql`select c.body from prompts p join canonical c on c.v=p.v and c.id=p.canonical_id where p.v=${after} and p.id=${pid}`);
    expect(now.body).toBe(body);
    const [old] = await rows<{ body: string }>(sql`select c.body from prompts p join canonical c on c.v=p.v and c.id=p.canonical_id where p.v=${before} and p.id=${pid}`);
    expect(old.body).toBe(orig.body);
  }, 120_000);
});

describe("textbooks and audio mappings", () => {
  it("refuses publishing teacher material and recordings from another textbook", async () => {
    const book = (await owner.req("GET", "/textbooks/synthetic-course-book")).json;
    const pdf = book.resources.find((r: any) => r.mime === "application/pdf" && !/teacher/i.test(r.metadata.category));
    const teacher = book.resources.find((r: any) => /teacher/i.test(r.metadata.category));
    const ownAudio = book.resources.find((r: any) => r.mime.startsWith("audio/"));
    expect((await owner.req("POST", `/textbook-resources/${teacher.asset}/publication`, { published: true })).status).toBe(409);

    const other = (await owner.req("GET", "/audio?book=synthetic-other-book")).json[0];
    const page = (await owner.req("GET", `/mappings?resource=${pdf.asset}`)).json.pages[0];
    const base = { resource: pdf.asset, page, exercise: "Listening 1", evidence: "Heard it in the test" };
    expect((await owner.req("POST", "/mappings", { ...base, audio: other.asset, state: "verified" })).status).toBe(409);
    expect((await owner.req("POST", "/mappings", { ...base, audio: null, state: "verified" })).status).toBe(400);
    expect((await owner.req("POST", "/mappings", { ...base, page: 9999, audio: ownAudio.asset, state: "verified" })).status).toBe(400);
    expect((await owner.req("POST", "/mappings", { ...base, audio: ownAudio.asset, state: "verified" })).status).toBe(200);
    const [r] = await rows<{ linked: Record<string, string[]> }>(sql`select metadata->'linkedAudio' linked from wb_resources where asset=${pdf.asset}`);
    expect(r.linked[String(page)]).toContain(ownAudio.asset);
    // A probable mapping is recorded but never reaches learners.
    expect((await owner.req("POST", "/mappings", { ...base, exercise: "Listening 2", audio: ownAudio.asset, state: "probable" })).status).toBe(200);
    const [r2] = await rows<{ linked: Record<string, string[]> }>(sql`select metadata->'linkedAudio' linked from wb_resources where asset=${pdf.asset}`);
    expect(r2.linked[String(page)].length).toBe(1);
  });

  it("serves media only to the owner and never outside the textbook root", async () => {
    const anon = new Client();
    const book = (await owner.req("GET", "/textbooks/synthetic-course-book")).json;
    expect((await anon.req("GET", `/media/${book.resources[0].asset}`)).status).toBe(401);
    expect((await owner.req("GET", "/media/..%2F..%2Fetc%2Fpasswd")).status).toBeGreaterThanOrEqual(400);
  });
});

describe("courses", () => {
  it("validates, versions and publishes without changing earlier versions", async () => {
    const c = (await owner.req("GET", "/courses/synthetic-course")).json;
    const body = structuredClone(c.body);
    body.units[0].lessons[0].activities[0].answers = undefined;
    body.units[0].lessons[0].activities[0].kind = "single";
    expect((await owner.req("POST", "/courses/synthetic-course/validate", { body })).status).toBe(400);
    const good = structuredClone(c.body);
    good.title = `${c.body.title} (v-next)`;
    expect((await owner.req("POST", "/courses/synthetic-course/versions", { body: good, basedOn: 0 + c.versions[0].version - 1 || null })).status).toBe(409);
    const saved = await owner.req("POST", "/courses/synthetic-course/versions", { body: good, basedOn: c.versions[0].version });
    expect(saved.status).toBe(200);
    const [prev] = await rows<{ title: string }>(sql`select body->>'title' title from wb_courses where id='synthetic-course' and version=${c.version}`);
    expect(prev.title).toBe(c.body.title);
    expect((await owner.req("POST", `/courses/synthetic-course/versions/${saved.json.version}/publication`, { published: true })).status).toBe(200);
  });
});

describe("import centre", () => {
  it("accepts only supported files with safe names and resumes chunked uploads", async () => {
    const created = await owner.req("POST", "/imports", { label: "Integration import" });
    expect(created.status, JSON.stringify(created.json)).toBe(200);
    const job = created.json;
    const put = (name: string, data: Uint8Array, offset: number, total: number) =>
      owner.req("PUT", `/imports/${job.id}/files/${encodeURIComponent(name)}?offset=${offset}`, data, { "content-type": "application/octet-stream", "x-upload-length": String(total) });
    const exe = await put("tool.exe", new Uint8Array([1, 2, 3]), 0, 3);
    expect(exe.status, JSON.stringify(exe.json)).toBe(415);
    const data = new TextEncoder().encode("Track list\n1.01 Introduction\n");
    const first = await put("notes.txt", data.slice(0, 10), 0, data.length);
    expect(first.status).toBe(200);
    expect((await put("notes.txt", data.slice(0, 10), 0, data.length)).status).toBe(409);
    expect((await put("notes.txt", data.slice(10), 10, data.length)).json.complete).toBe(true);
    const traversal = await put("../../escape.txt", data, 0, data.length);
    const detail = (await owner.req("GET", `/imports/${job.id}`)).json;
    expect(detail.files.map((f: any) => f.name).every((n: string) => !n.includes("/") && !n.startsWith("."))).toBe(true);
    expect([200, 400]).toContain(traversal.status);
    expect((await owner.req("POST", `/imports/${job.id}/cancel`, {})).status).toBe(200);
    expect((await owner.req("DELETE", `/imports/${job.id}/staging`)).status).toBe(200);
  });
});

describe("import centre intake", () => {
  const wait = async (id: string, states: string[]) => {
    for (let i = 0; i < 240; i++) {
      const j = (await owner.req("GET", `/imports/${id}`)).json;
      if (states.includes(j.status)) return j;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error("The intake did not finish in time");
  };

  it("runs the real intake: finds duplicates and library copies, flags a broken archive, stores without publishing", async () => {
    const pdf = readFileSync(join(adminEnv.TEXTBOOK_ROOT as string, "attachments/48/48dc436a684be789828be6e3cb493b3185fe5f5e11e0ba97bdeee709bf9b81c5.pdf"));
    const job = (await owner.req("POST", "/imports", { label: "Intake test", bookHint: "synthetic-course-book" })).json;
    const put = (name: string, data: Uint8Array) =>
      owner.req("PUT", `/imports/${job.id}/files/${name}?offset=0`, data, { "content-type": "application/octet-stream", "x-upload-length": String(data.length) });
    expect((await put("copy-one.pdf", new Uint8Array(pdf))).status).toBe(200);
    expect((await put("copy-two.pdf", new Uint8Array(pdf))).status).toBe(200);
    expect((await put("broken.zip", new TextEncoder().encode("PK this is not really an archive"))).status).toBe(200);
    expect((await owner.req("POST", `/imports/${job.id}/inspect`, {})).status).toBe(200);
    const reviewed = await wait(job.id, ["reviewing", "failed"]);
    expect(reviewed.status, reviewed.error ?? "").toBe("reviewing");
    const s = reviewed.result.summary;
    expect(s.duplicates).toBeGreaterThanOrEqual(1);
    expect(s.inLibrary).toBeGreaterThanOrEqual(1);
    const broken = reviewed.result.items.find((i: { name: string }) => i.name === "broken.zip");
    expect(broken?.validated).toBe(false);
    // The intake never assigns a textbook on the owner's behalf from the hint alone.
    const sha = reviewed.result.items.find((i: { name: string }) => i.name === "copy-one.pdf").sha256;
    expect((await owner.req("POST", `/imports/${job.id}/review`, { decisions: { [sha]: { bookId: "synthetic-course-book", exclude: false } } })).status).toBe(200);
    const publishedBefore = await rows(sql`select asset from wb_resources where published`);
    expect((await owner.req("POST", `/imports/${job.id}/store`, {})).status).toBe(200);
    const done = await wait(job.id, ["completed", "partially_completed", "failed"]);
    expect(["completed", "partially_completed"]).toContain(done.status);
    expect((await rows(sql`select asset from wb_resources where published`)).length).toBe(publishedBefore.length);
    expect((await owner.req("DELETE", `/imports/${job.id}/staging`)).status).toBe(200);
  }, 180_000);
});

describe("AI administration", () => {
  /** A fresh partially completed job (synthetic text) so the test can run repeatedly. */
  async function partialJob() {
    return db.transaction(async (tx) => {
      const [l] = (await tx.execute<{ id: string }>(sql`select id from "user" where email='admin-learner@atlas.test'`)).rows;
      const [pv] = (await tx.execute<{ v: string }>(sql`select p.v from practices p where p.owner=${l.id} limit 1`)).rows;
      const [pr] = (await tx.execute<{ id: string }>(sql`select id from prompts where v=${pv.v} and skill='writing' order by id limit 1`)).rows;
      const [practice] = (await tx.execute<{ id: string }>(sql`insert into practices(owner,v,skill,mode,status,finished) values(${l.id},${pv.v},'writing','task','completed',now()) returning id`)).rows;
      const text = `Synthetic retry essay ${Date.now()}`;
      const [rev] = (await tx.execute<{ id: string }>(sql`insert into submission_revisions(owner,session_id,ordinal,skill,prompt_id,prompt,response,words,checksum)
        values(${l.id},${practice.id},0,'writing',${pr.id},'{}',${text},4,md5(${text})) returning id`)).rows;
      const [job] = (await tx.execute<{ id: string }>(sql`insert into assessment_jobs(owner,revision_id,skill,mode,status,rubric_version,prompt_version,finished)
        values(${l.id},${rev.id},'writing','dual','partially_completed','test','test',now()) returning id`)).rows;
      await tx.execute(sql`insert into assessment_runs(job_id,role,provider,status,attempts,started,finished) values
        (${job.id},'review:local','local','completed',1,now(),now()),(${job.id},'review:gemini','gemini','failed',3,now(),now())`);
      return job;
    });
  }

  it("retries only the failed review and never repeats a paid one", async () => {
    const job = await partialJob();
    const done = await rows(sql`select role from assessment_runs where job_id=${job.id} and status='completed'`);
    const usage = await rows(sql`select id from ai_usage where job_id=${job.id}`);
    expect((await owner.req("POST", `/ai/jobs/${job.id}/retry`, {})).status).toBe(200);
    expect((await rows(sql`select role from assessment_runs where job_id=${job.id} and status='completed'`)).length).toBe(done.length);
    expect((await rows(sql`select id from ai_usage where job_id=${job.id}`)).length).toBe(usage.length);
    expect((await owner.req("POST", `/ai/jobs/${job.id}/retry`, {})).status).toBe(409);
    expect((await owner.req("POST", `/ai/jobs/${job.id}/cancel`, {})).status).toBe(200);
  });

  it("redacts credentials and addresses from errors and never returns learner text", async () => {
    const list = await owner.req("GET", "/ai/jobs");
    const text = JSON.stringify(list.json);
    expect(text).not.toMatch(/AIza[0-9A-Za-z_-]{10,}|sk-[A-Za-z0-9]{10,}|key=[A-Za-z0-9]{8,}/);
    expect(text).not.toMatch(/"(essay|transcript|answer|response)":/);
    // A yes or no: the portal warns about mock providers whenever this is set, so the word "none" was a false alarm.
    expect((await owner.req("GET", "/ai/providers")).json.testProviders).toBe(false);
    const usage = (await owner.req("GET", "/ai/usage")).json;
    expect(usage.editable).toBe(false);
    const invoice={entry:crypto.randomUUID(),evidence:"synthetic",expense:{provider:"test",purpose:"benchmark",usd:0.310704,occurred:new Date(Date.now()-1000).toISOString()}};
    expect((await owner.req("POST","/ai/expenses",invoice)).json.recorded).toBe(true);
    expect((await owner.req("POST","/ai/expenses",invoice)).json.recorded).toBe(false);
    expect((await owner.req("GET","/ai/usage")).json.operational).toBeCloseTo(0.310704,6);
  });
});

describe("audit and public boundary", () => {
  it("keeps the audit log append-only", async () => {
    await expect(db.execute(sql`update admin_audit set action='tampered' where id=(select min(id) from admin_audit)`)).rejects.toThrow();
    await expect(db.execute(sql`delete from admin_audit`)).rejects.toThrow();
  });

  it("keeps admin code out of the learner API and the public edge", () => {
    const learner = readFileSync("apps/api/src/app.ts", "utf8") + readFileSync("apps/api/src/routes.ts", "utf8");
    expect(learner).not.toMatch(/from ["'][^"']*admin/);
    const edge = JSON.stringify(JSON.parse(readFileSync("apps/edge/package.json", "utf8")));
    expect(edge).not.toMatch(/@atlas\/admin/);
  });
});

describe("shared learner and administration identity", () => {
  it("revokes live learner sessions, blocks new ones and retains private reading state", async () => {
    const { application } = await import("../src/app");
    const api = await application();
    await api.listen(0,"127.0.0.1");
    try {
      const url = await api.getUrl();
      const signIn = (body: Account) => fetch(url+"/api/auth/sign-in/email",{
        method:"POST", headers:{"content-type":"application/json",origin:ORIGIN},body:JSON.stringify(body)
      });
      const getCookie = async (body: Account) => {
        const response = await signIn(body);
        expect(response.status).toBe(200);
        return response.headers.getSetCookie().map(c=>c.split(";")[0]).join("; ");
      };
      const read = (cookie:string,path:string) => fetch(url+"/api/v1/"+path,{headers:{cookie,...(path.includes("/content")?{range:"bytes=0-15"}:{})}});
      const account = {email:crypto.randomUUID()+"@atlas.test",password:crypto.randomUUID()};
      const created = await owner.req("POST","/users",{...account,name:"Status fixture"});
      expect(created.status).toBe(200);
      const status = async (value:string) => {
        expect((await owner.req("POST","/users/"+created.json.id+"/status",{status:value})).status).toBe(200);
      };
      const old = await getCookie(account);
      const shelf = async (cookie:string) => {
        const res = await read(cookie,"textbooks");
        expect(res.status).toBe(200);
        return (await res.json()).find((b:{id:string})=>b.id==="synthetic-course-book");
      };
      expect((await shelf(await getCookie(creds.owner))).resources.length).toBeGreaterThan(0);
      const book = await shelf(old);
      const pdf = book.resources.find((r:{pages:number[]})=>r.pages.length);
      const audio = book.resources.find((r:{mime:string})=>r.mime.startsWith("audio/"));
      const sound = "assets/"+audio.id+"/content";
      expect((await read(old,sound)).status).toBe(206);
      expect((await read("",sound)).status).toBe(401);
      const saved = await fetch(url+"/api/v1/textbooks/"+book.id,{method:"PUT",headers:{cookie:old,origin:ORIGIN,"content-type":"application/json"},body:JSON.stringify({resource:pdf.id,page:2,marks:[2]})});
      expect(saved.status).toBe(200);
      await status("disabled");
      expect((await signIn(account)).status).toBe(403);
      expect((await new Client().req("POST", "/auth/sign-in/email", account, {"x-forwarded-for":"100.64.0.92"})).status).toBe(403);
      for(const path of ["learn","textbooks","assessments",sound,"assets/"+pdf.id+"/content?page=2"])
        expect((await read(old,path)).status,path).toBe(401);
      await status("active");
      expect((await read(old,"learn")).status).toBe(401);
      const restored=await getCookie(account);
      expect((await shelf(restored)).position).toMatchObject({page:2,marks:[2]});
      const publication=async (published:boolean)=>{
        for(const resource of [audio,pdf])
          expect((await owner.req("POST","/textbook-resources/"+resource.id+"/publication",{published})).status).toBe(200);
      };
      try {
        await publication(false);
        expect(JSON.stringify(await shelf(restored))).not.toContain(pdf.id);
        expect((await read(restored,sound)).status).toBe(404);
        expect((await read(restored,"assets/"+pdf.id)).status).toBe(404);
        const search=await read(restored,"textbooks/"+book.id+"/search?asset="+pdf.id+"&q=page");
        expect(await search.json()).toEqual([]);
      } finally {
        await publication(true);
      }
      expect((await shelf(restored)).position.page).toBe(2);
      expect((await read(restored,sound)).status).toBe(206);
      expect((await fetch(url+"/api/admin/users",{headers:{cookie:restored}})).status).toBe(404);
    } finally {
      await api.close();
    }
  });
});
