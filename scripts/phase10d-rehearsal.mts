/**
 * Release and rollback, rehearsed on an isolated copy that holds synthetic people and their work: the build
 * in production now, the candidate, then the production build again on the migrated database. Started by
 * scripts/phase10d-rehearsal.sh. Counts, states and digests only.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const need = (n: string) => { const v = process.env[n]; if (!v) throw new Error(`${n} is required`); return v; };
const url = need("DATABASE_URL");
if (!/@127\.0\.0\.1:55491\/atlas_e2e_d10_rehearsal$/.test(url)) throw new Error("Only the rehearsal copy");
const root = new URL("..", import.meta.url).pathname, released = need("RELEASED_BUILD");
const pool = new pg.Pool({ connectionString: url, max: 3 });
const q = (t: string, v: unknown[] = []) => pool.query(t, v).then((r) => r.rows);
const report: Record<string, unknown> = {}, failed: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { report[name] = detail === undefined ? ok : { ok, detail }; if (!ok) failed.push(name); console.log(ok ? "ok  " : "FAIL", name, detail === undefined ? "" : JSON.stringify(detail)); };

const people = readFileSync(need("REHEARSAL_PEOPLE"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { who: string; email: string; password: string });
const origin = "http://127.0.0.1:3790", secret = randomBytes(32).toString("hex");
const base = { PATH: process.env.PATH, HOME: process.env.HOME, DATABASE_URL: url, AUTH_SECRET: secret, AUTH_BASE_URL: origin, ALLOWED_ORIGINS: origin, ALLOW_SIGNUP: "false", DATASET_ROOT: "/nonexistent", ASSET_ROOT: need("ASSET_ROOT"), TEXTBOOK_ROOT: need("TEXTBOOK_ROOT"), AI_STORAGE_PATH: need("AI_STORAGE_PATH"), AI_ENABLED: "true", AI_TUTOR_ENABLED: "true", AI_WRITING_ENABLED: "true", AI_SPEAKING_ENABLED: "true", SPEAKING_AUDIO_ENABLED: "true", AI_BETA_USERS: "*", AI_TEST_PROVIDERS: "scripted" };
const running: ChildProcess[] = [];
async function api(dir: string, port: number, more: Record<string, string> = {}) {
  const p = spawn(process.execPath, ["apps/api/dist/main.js"], { cwd: dir, env: { ...base, API_PORT: String(port), ...more } as unknown as NodeJS.ProcessEnv, stdio: ["ignore", "ignore", "inherit"] });
  running.push(p);
  for (let i = 0; i < 60; i++) { try { await fetch(`http://127.0.0.1:${port}/api/v1/me`); return { port, stop: () => new Promise<void>((done) => { p.once("exit", () => done()); p.kill(); }) }; } catch { await new Promise((r) => setTimeout(r, 250)); } }
  throw new Error(`The server on ${port} did not start`);
}
let ip = 0;
const cookies = new Map<string, string>();
async function call(port: number, who: string, path: string, body?: unknown, method = body ? "POST" : "GET") {
  if (!cookies.has(who)) {
    const p = people.find((x) => x.who === who) ?? people[0];
    const r = await fetch(`http://127.0.0.1:${port}/api/auth/sign-in/email`, { method: "POST", headers: { origin, "content-type": "application/json", "x-atlas-client-ip": `192.0.2.${++ip}` }, body: JSON.stringify({ email: p.email, password: p.password }) });
    if (!r.ok) throw new Error(`sign-in ${r.status}`);
    cookies.set(who, r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "));
  }
  const r = await fetch(`http://127.0.0.1:${port}/api/v1/${path}`, { method, headers: { origin, cookie: String(cookies.get(who)), "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
}
const settled = async (port: number, who: string, id: string) => { for (let i = 0; i < 80; i++) { const r = await call(port, who, `tutor/conversations/${id}`); if (r.status !== 200 || !r.body.pending) return r; await new Promise((x) => setTimeout(x, 150)); } throw new Error("No answer"); };

/** Every table that existed before, only the columns that existed before. */
const columns = new Map<string, string[]>();
for (const r of await q("select c.table_name t, c.column_name n from information_schema.columns c join information_schema.tables x using(table_schema, table_name) where c.table_schema='public' and x.table_type='BASE TABLE' and c.table_name not in ('migrations','session') order by 1, c.ordinal_position")) columns.set(r.t, [...(columns.get(r.t) ?? []), r.n]);
async function digests() {
  const out: Record<string, string> = {};
  for (const [t, cs] of columns) {
    const where = t === "knowledge_chunks" ? " where locator not like 'p10c:%'" : t === "knowledge_embeddings" ? " where chunk_id in (select id from knowledge_chunks where locator not like 'p10c:%')" : "";
    out[t] = (await q(`select count(*)::int||':'||coalesce(md5(string_agg(md5(x::text),'' order by md5(x::text))),'') d from (select ${cs.map((c) => `"${c}"`).join(",")} from "${t}"${where}) x`))[0].d;
  }
  return out;
}
const changed = (a: Record<string, string>, b: Record<string, string>) => Object.keys(a).filter((t) => a[t] !== b[t]);
const step = (args: string[], env: Record<string, string> = {}) => {
  const r = spawnSync(process.execPath, ["--import", "tsx", ...args], { cwd: root, encoding: "utf8", env: { ...base, API_PORT: "3799", EDUCATION_PACKAGE_ROOT: need("EDUCATION_PACKAGE_ROOT"), EDUCATION_OFFSETS_FILE: need("EDUCATION_OFFSETS_FILE"), PHASE10_VISUALS_V1: need("PHASE10_VISUALS_V1"), PHASE10C1_PACKAGE_ROOT: need("PHASE10C1_PACKAGE_ROOT"), ...env } as unknown as NodeJS.ProcessEnv });
  if (r.status) throw new Error(`${args[0]}: ${(r.stderr || r.stdout).slice(-600)}`);
  return r.stdout;
};
const migrations = () => q("select * from migrations order by 1").then((r) => r.map((x) => Object.values(x)[0] as string));
const probe = "Item-level audio timestamps are not yet aligned; verified answer and explanation"; // the words of the package's own notes
const open = async (port: number, who: string, ids: string[]) => { const s: string[] = []; for (const id of ids) { const r = await call(port, who, `tutor/conversations/${id}`); s.push(r.status === 200 ? (r.body.messages.at(-1)?.status as string) : String(r.status)); } return s; };
const who = people[0].who;

try {
  const [{ id: owner }] = await q('select id from "user" where email=$1', [people[0].email]);
  await q("update exams set status='cancelled', finished=now() where owner=$1 and status in ('ready','in_progress')", [owner]);
  // 1. The build in production, on its own schema.
  let old = await api(released, 3795);
  const first = await call(3795, who, "tutor/messages", { message: "What makes a clear overview?" });
  const a = first.body.id as string;
  await settled(3795, who, a);
  // Three people with work of every kind, made by the released build itself.
  const [{ v }] = await q("select v from publication");
  for (const [n, x] of people.slice(0, 3).entries()) {
    const must = async (path: string, body?: unknown, method?: string) => { const r = await call(3795, x.who, path, body, method); if (r.status >= 300) throw new Error(`activity ${path}: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`); return r.body; };
    const [{ id: person }] = await q('select id from "user" where email=$1', [x.email]);
    await must("learning/profile", { module: n === 2 ? "General Training" : "Academic", target: 7 }, "PUT");
    const [paper] = await q("select s.test_id id from sections s join items i on i.v=s.v join blocks b on b.v=i.v and b.id=i.group_id and b.section_id=s.id where s.v=$1 and s.passage is not null and s.test_id is not null group by 1 order by 1 offset $2 limit 1", [v, n]);
    const reading = await must("practice", { skill: "reading", selection: [{ id: paper.id }] });
    const asked = await q("select i.id from items i join blocks b on b.v=i.v and b.id=i.group_id join sections s on s.v=b.v and s.id=b.section_id where s.test_id=$1 and i.v=$2", [paper.id, v]);
    await must(`practice/${reading.id}/submit`, { kind: "objective", answers: Object.fromEntries(asked.map((i) => [i.id, { kind: "text", value: "not sure" }])) });
    const [task] = await q("select id from prompts where v=$1 and skill='writing' and ready order by id offset $2 limit 1", [v, n]);
    const writing = await must("practice", { skill: "writing", selection: [{ id: task.id }] });
    await must(`practice/${writing.id}/submit`, { kind: "written", responses: ["This is a synthetic essay about an imaginary town. ".repeat(12)] });
    const job = await must("assessments", { session: writing.id, ordinal: 0 });
    await q("update assessment_jobs set status='completed', finished=now(), result=$2 where id=$1", [job.id, JSON.stringify({ estimatedTaskBand: 6, criteria: [], summary: "Synthetic", priorities: [], annotations: [], disagreements: [] })]);
    const words = await q("select id from vocabulary where v=$1 order by id offset $2 limit 3", [v, n * 3]);
    for (const w of words) await must(`vocabulary/${encodeURIComponent(w.id)}/learn`, { notes: "my own note" });
    await must(`vocabulary/${encodeURIComponent(words[0].id)}/review`, { grade: 3, expectedReviews: 0 });
    await must("learning/plan", {});
    await must("learn/note", { scope: "rehearsal:note", body: "A private note" }, "PUT");
    await q("insert into wb_exercise_attempts(owner,exercise_id,response) select $1, id, '{}' from wb_textbook_exercises order by id limit 2", [person]);
  }
  // An unapproved and an approved exam resource, and an account that is switched off, keep their states.
  await q("insert into exam_certifications(kind,entity,module,v,digest,basis,evidence,approved_by) select k, 'synthetic', 'Academic', $1, md5(k)||md5(k), 'synthetic', '{}', b from (values ('reading_section', null), ('reading_paper', 'synthetic-owner')) t(k,b)", [v]);
  await old.stop();
  await q(`update "user" set status='disabled' where email=$1`, [people.at(-1)?.email]);
  const before = await digests();
  const held = await q("select (select count(*)::int from practices) practices, (select count(*)::int from assessment_jobs) assessments, (select count(*)::int from cards) cards, (select count(*)::int from reviews) reviews, (select count(*)::int from wb_notes) notes, (select count(*)::int from learning_activities) activities, (select count(*)::int from wb_exercise_attempts) attempts, (select count(*)::int from exam_certifications) certifications");
  check("the copy holds work of every kind", Object.values(held[0]).filter((n) => Number(n) > 0).length >= 7, held[0]);
  check("18 migrations before", (await migrations()).length === 18);

  // 2. Migrations 120 and 130, twice; then the publication, twice.
  step(["packages/database/migrate.ts"]);
  const after = await migrations();
  check("migrations 120 and 130 applied in order", after.slice(18).join() === "120_phase10a_companion.sql,130_shared_ai.sql", after.slice(18));
  step(["packages/database/migrate.ts"]);
  check("a second run applies nothing", (await migrations()).length === 20);
  check("no existing row changed by the migrations", !changed(before, await digests()).length, { tables: columns.size, changed: changed(before, await digests()) });
  const publish = () => JSON.parse(step(["scripts/phase10d-publish.ts", "--database", "atlas_e2e_d10_rehearsal"])) as { counts: { total: number }; written: Record<string, number> };
  const p1 = publish(), p2 = publish();
  check("published once, the second time nothing to do", p1.written.chunks === 1108 && Object.values(p2.written).every((n) => n === 0), { first: p1.written, second: p2.written, total: p2.counts.total });
  check("no existing row changed by the publication", !changed(before, await digests()).length, changed(before, await digests()));

  // 3. The candidate, first with the companion off (as it would be deployed), then on.
  let next = await api(root, 3796, { EDUCATION_PACKAGE_ROOT: need("EDUCATION_PACKAGE_ROOT"), EDUCATION_OFFSETS_FILE: need("EDUCATION_OFFSETS_FILE") });
  check("candidate, companion off: the earlier conversation opens", (await open(3796, who, [a])).join() === "complete");
  check("candidate, companion off: new parts are closed", (await call(3796, who, "coaching")).status === 503);
  const b = (await call(3796, who, "tutor/messages", { message: "How long should my essay be?" })).body.id as string;
  check("candidate, companion off: a question is answered", (await settled(3796, who, b)).body.messages.at(-1).status === "complete");
  await next.stop();
  next = await api(root, 3796, { COMPANION_ENABLED: "true", COMPANION_USERS: "*", COMPANION_SCRIPT_MS: "1500", EDUCATION_PACKAGE_ROOT: need("EDUCATION_PACKAGE_ROOT"), EDUCATION_OFFSETS_FILE: need("EDUCATION_OFFSETS_FILE") });
  const c = (await call(3796, who, "tutor/messages", { message: "Explain topic sentences.", requestId: randomUUID() })).body.id as string;
  await call(3796, who, `tutor/conversations/${c}/cancel`, {});
  const d = (await call(3796, who, "tutor/messages", { message: "What matters most this week?", context: { type: "plan", id: "current" }, requestId: randomUUID() })).body.id as string;
  await settled(3796, who, d);
  const interview = await call(3796, who, "speaking/interviews", { mode: "guided" });
  check("candidate, companion on: an answer, a stopped answer, an interview", (await open(3796, who, [a, b, c, d])).join() === "complete,complete,cancelled,complete" && interview.status === 200, await open(3796, who, [a, b, c, d]));
  check("a stopped answer is stored in words every release knows", (await q("select 1 from tutor_messages where status='cancelled'")).length === 0);
  // An answer stopped by a build of Phase 10A itself, before the compatible form.
  await q("insert into tutor_messages(conversation_id,role,status,content,error) values($1,'assistant','cancelled','','cancelled')", [b]);
  await next.stop();

  // 4. Back to the production build on the migrated database. No migration is undone and nothing of a learner is deleted.
  old = await api(released, 3795);
  const raw = await open(3795, who, [a, b, c, d]);
  check("rollback finding: a row with the new word closes its conversation", raw.join() === "complete,500,failed,complete", raw);
  const search = async () => { // what the earlier search would hand to its tutor, for a learner who has done nothing
    const r = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `const {searchProfile}=await import(${JSON.stringify(join(released, "packages/ai/retrieval.ts"))});const {pool}=await import(${JSON.stringify(join(released, "packages/database/index.ts"))});const h=await searchProfile("general_tutor",${JSON.stringify(probe)},{module:"Academic",external:false},8);const {rows}=await pool.query("select count(*)::int n from knowledge_chunks where locator like 'p10c:%' and id=any($1)",[h.map(x=>x.id)]);console.log(rows[0].n);await pool.end();`], { cwd: released, encoding: "utf8", env: { ...base, API_PORT: "3798" } as unknown as NodeJS.ProcessEnv });
    if (r.status) throw new Error(r.stderr.slice(-400));
    return Number(r.stdout.trim().split("\n").at(-1));
  };
  const seen = await search();
  check("rollback finding: the earlier release would search the package without its gate", seen > 0, { packageRowsFound: seen });
  const undo = readFileSync(join(root, "scripts/phase10d-rollback.sql"), "utf8");
  await pool.query(undo);
  await pool.query(undo); // repeatable
  // "failed" here is the mark that keeps a turn on this server; its text is still shown (checked below). All four were
  // answered by the local model, the first one before Phase 10, so all four are kept.
  check("after the rollback step every conversation opens", (await open(3795, who, [a, b, c, d])).join() === "failed,failed,failed,failed", await open(3795, who, [a, b, c, d]));
  const turns = await q("select count(*)::int n from tutor_messages where conversation_id=$1 and status='complete'", [d]);
  check("after the rollback step the earlier release would send no turn of a conversation kept here", turns[0].n === 0 && (await call(3795, who, `tutor/conversations/${d}`)).body.messages.every((m: { content: string }) => m.content), { turns: turns[0].n });
  check("after the rollback step the earlier release finds no package row", (await search()) === 0);
  const e = (await call(3795, who, "tutor/messages", { message: "Does the earlier release still answer?" })).body.id as string;
  check("the earlier release answers a new question", (await settled(3795, who, e)).body.messages.at(-1).status === "complete");
  const paths = ["me", "catalog/overview", "progress/skills", "practice", "assessments", "tutor/conversations", "learning/plan", "learning/readiness", "exams", "textbooks", "learn", "notifications", "vocabulary?prefix=ab"];
  const bad: string[] = [];
  for (const p of paths) { const r = await call(3795, who, p); if (r.status !== 200) bad.push(`${p}:${r.status}`); }
  check("the earlier release serves its pages' data", !bad.length, bad.length ? bad : paths.length);
  await old.stop();

  // 5. Forward again.
  await pool.query(readFileSync(join(root, "scripts/phase10d-forward.sql"), "utf8"));
  const p3 = publish();
  check("published again after the rollback", p3.written.chunks === 1108 && p3.counts.total === p1.counts.total, p3.written);
  next = await api(root, 3796, { COMPANION_ENABLED: "true", COMPANION_USERS: "*", EDUCATION_PACKAGE_ROOT: need("EDUCATION_PACKAGE_ROOT"), EDUCATION_OFFSETS_FILE: need("EDUCATION_OFFSETS_FILE") });
  check("forward again: every conversation opens", (await open(3796, who, [a, b, c, d, e])).join() === "complete,cancelled,cancelled,complete,complete", await open(3796, who, [a, b, c, d, e]));
  await next.stop();
  const touched = changed(before, await digests());
  // The questions, interview and plan view of this rehearsal are new rows of one learner; nothing else may differ.
  const expected = new Set(["tutor_conversations", "tutor_messages", "practices", "selections", "ai_usage", "ai_structured_attempts", "learning_activities", "learning_plans", "learning_plan_revisions", "learning_diagnostics", "auth_attempts", "rateLimit", "exams"]);
  check("only the rehearsal's own tables differ at the end", touched.every((t) => expected.has(t)), touched);
} finally {
  for (const p of running) if (p.exitCode === null) p.kill();
  await pool.end();
}
if (process.env.REHEARSAL_REPORT) writeFileSync(process.env.REHEARSAL_REPORT, `${JSON.stringify({ failed, ...report }, null, 2)}\n`, { mode: 0o600 });
console.log(failed.length ? `${failed.length} failed` : "The rehearsal passed");
process.exitCode = failed.length ? 1 : 0;
