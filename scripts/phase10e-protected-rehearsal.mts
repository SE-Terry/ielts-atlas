/** Started by scripts/phase10e-protected-rehearsal.sh, which explains the rules. Prints counts, states and digests only. */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const need = (n: string) => { const v = process.env[n]; if (!v) throw new Error(`${n} is required`); return v; };
const url = need("DATABASE_URL"), work = need("REHEARSAL_WORK"), released = need("RELEASED_BUILD"), root = new URL("..", import.meta.url).pathname;
const name = /@127\.0\.0\.1:55491\/(atlas_rehearsal_10e_\d{8})$/.exec(url)?.[1];
if (!name) throw new Error("Only the protected copy");
/** Its own connection each time: the tools refuse while anybody is connected. */
// biome-ignore lint/suspicious/noExplicitAny: rows of many shapes, read as counts
const q = async (t: string, v: unknown[] = []): Promise<any[]> => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(t, v)).rows; } finally { await c.end(); } };
const report: Record<string, unknown> = {}, failed: string[] = [];
const check = (what: string, ok: boolean, detail?: unknown) => { report[what] = detail === undefined ? ok : { ok, detail }; if (!ok) failed.push(what); console.log(ok ? "ok  " : "FAIL", what, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600)); };

const inputs = Object.fromEntries(["ASSET_ROOT", "TEXTBOOK_ROOT", "EDUCATION_PACKAGE_ROOT", "EDUCATION_OFFSETS_FILE", "PHASE10_VISUALS_V1", "PHASE10C1_PACKAGE_ROOT"].map((k) => [k, need(k)]));
const origin = "http://127.0.0.1:3790";
// No key and no AI switch: nothing here can reach a model or Google.
const base = { PATH: process.env.PATH, HOME: process.env.HOME, DATABASE_URL: url, AUTH_SECRET: randomBytes(32).toString("hex"), AUTH_BASE_URL: origin, ALLOWED_ORIGINS: origin, ALLOW_SIGNUP: "false", DATASET_ROOT: "/nonexistent", AI_STORAGE_PATH: work, AI_ENABLED: "false", API_PORT: "3799", ...inputs } as unknown as NodeJS.ProcessEnv;
const run = (args: string[]) => { const r = spawnSync(process.execPath, ["--import", "tsx", ...args], { cwd: root, encoding: "utf8", env: base, maxBuffer: 5e7 }); return { ok: r.status === 0, out: r.stdout, why: r.stderr.trim().slice(-300) }; };
const must = (args: string[]) => { const r = run(args); if (!r.ok) throw new Error(`${args[0]}: ${r.why}`); return r.out; };
const gate = (cwd: string) => { const r = spawnSync(process.execPath, [join(root, "deploy/privacy-gate.mjs")], { cwd, encoding: "utf8", env: base }); return { ok: r.status === 0, why: r.stderr.trim() }; };

const columns = new Map<string, string[]>();
for (const r of await q("select c.table_name t, c.column_name n from information_schema.columns c join information_schema.tables x using(table_schema, table_name) where c.table_schema='public' and x.table_type='BASE TABLE' and c.table_name <> 'migrations' order by 1, c.ordinal_position")) columns.set(r.t, [...(columns.get(r.t) ?? []), r.n]);
/** Every table and column that existed before, without the added package rows. */
async function digests() {
  const out: Record<string, string> = {};
  for (const [t, cs] of columns) {
    const where = t === "knowledge_chunks" ? " where locator not like 'p10c:%'" : t === "knowledge_embeddings" ? " where chunk_id in (select id from knowledge_chunks where locator not like 'p10c:%')" : "";
    out[t] = (await q(`select count(*)::int||':'||coalesce(md5(string_agg(md5(x::text),'' order by md5(x::text))),'') d from (select ${cs.map((c) => `"${c}"`).join(",")} from "${t}"${where}) x`))[0].d;
  }
  return out;
}
const changed = (a: Record<string, string>, b: Record<string, string>) => Object.keys(a).filter((t) => a[t] !== b[t]);
const count = (d: Record<string, string>, t: string) => Number(d[t]?.split(":")[0] ?? 0);

let database: { name: string; system: string; oid: number };
const release = spawnSync("git", ["-C", root, "rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim();
function permit(operation: string, given: Record<string, string>) {
  const file = join(work, `authorization-${randomUUID()}.json`), now = Date.now();
  writeFileSync(file, JSON.stringify({ v: 1, operation, database, release, inputs: given, approvedBy: "rehearsal", approvedAt: new Date(now - 1000).toISOString(), expires: new Date(now + 600_000).toISOString() }), { mode: 0o600 });
  return file;
}
const sha = (f: string) => createHash("sha256").update(readFileSync(f)).digest("hex");
const running: ChildProcess[] = [];
async function start(dir: string, port: number, more: Record<string, string> = {}) {
  const passed = gate(dir);
  if (!passed.ok) throw new Error(`The gate refused ${dir}: ${passed.why}`);
  const p = spawn(process.execPath, ["apps/api/dist/main.js"], { cwd: dir, env: { ...base, API_PORT: String(port), ...more }, stdio: "ignore" });
  running.push(p);
  for (let i = 0; i < 80; i++) { if (await fetch(`http://127.0.0.1:${port}/api/v1/health`).then((r) => r.ok, () => false)) return () => new Promise<void>((done) => { p.once("exit", () => done()); p.kill(); }); await new Promise((r) => setTimeout(r, 250)); }
  throw new Error(`The server on ${port} did not start`);
}
const person = { email: `rehearsal-${randomBytes(4).toString("hex")}@atlas.invalid`, password: randomBytes(24).toString("hex"), id: "" };
let ip = 0;
async function session(port: number) {
  const r = await fetch(`http://127.0.0.1:${port}/api/auth/sign-in/email`, { method: "POST", headers: { origin, "content-type": "application/json", "x-atlas-client-ip": `192.0.2.${++ip}` }, body: JSON.stringify({ email: person.email, password: person.password }) });
  if (!r.ok) throw new Error(`sign-in ${r.status}`);
  const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  return async (path: string, body?: unknown, method = body ? "POST" : "GET") => { const x = await fetch(`http://127.0.0.1:${port}/api/v1/${path}`, { method, headers: { origin, cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: x.status, body: await x.json().catch(() => null) }; };
}
const PAGES = ["me", "catalog/overview", "progress/skills", "practice", "assessments", "tutor/conversations", "learning/plan", "learning/readiness", "exams", "exams/modes", "textbooks", "learn", "notifications", "vocabulary?prefix=ab"];
const refused = async (call: Awaited<ReturnType<typeof session>>) => { const bad: string[] = []; for (const p of PAGES) { const r = await call(p); if (r.status !== 200) bad.push(`${p}:${r.status}`); } return bad; };

try {
  [database] = await q("select current_database() name, (select system_identifier::text from pg_control_system()) system, (select oid::int from pg_database where datname=current_database()) oid");
  const before = await digests();
  const [facts] = await q(`select (select v from publication) catalogue, (select count(*)::int from migrations) migrations, (select max(file) from migrations) newest, (select count(*)::int from knowledge_chunks) search,
    (select count(*)::int from "user") accounts, (select count(*)::int from "user" where status<>'active') "notActive", (select count(*)::int from assessment_jobs where finished is null) unfinished, (select count(*)::int from tutor_messages) "tutorMessages",
    (select count(*)::int from assessment_jobs where status in ('failed','partially_completed')) "partialReports", (select coalesce(sum(actual_usd),0)::text from ai_usage where status='settled') "aiUsd"`);
  report.copy = { ...database, isProduction: false, backupSha256: need("REHEARSAL_BACKUP_SHA256"), started: need("REHEARSAL_STARTED"), release, ...facts, search: facts.search };
  check("the copy is the production catalogue at 18 migrations, on another database server", facts.migrations === 18 && facts.search === 22709 && database.system !== process.env.PRODUCTION_SYSTEM, facts);
  check("before the migration: the earlier release may start, Phase 10 may not", gate(released).ok && !gate(root).ok);

  must(["packages/database/migrate.ts"]);
  const after = (await q("select file from migrations order by 1")).map((r) => r.file);
  check("migrations 120 and 130 applied, in order", after.length === 20 && after.slice(18).join() === "120_phase10a_companion.sql,130_shared_ai.sql");
  must(["packages/database/migrate.ts"]);
  check("a second run applies nothing", (await q("select count(*)::int n from migrations"))[0].n === 20);
  check("no existing row of any table changed by the migrations", !changed(before, await digests()).length, { tables: columns.size, changed: changed(before, await digests()) });

  // The publication, through the authorization it will need in production, with the first release's chart states.
  const access = await import("../packages/ai/education-access");
  const given = (charts: Record<string, string>) => ({ catalogue: access.catalogueVersion, education: access.educationFingerprint, offsets: access.offsetsFingerprint, visualsV1: sha(inputs.PHASE10_VISUALS_V1), visualsV2: JSON.parse(readFileSync(join(inputs.PHASE10C1_PACKAGE_ROOT, "manifest.json"), "utf8")).packageFingerprint, charts: JSON.stringify(charts), approver: "none" });
  const first = { world_bank_wdi: "withheld", gapminder: "withheld", atlas_illustrative: "withheld", atlas_academic: "local" };
  const publish = (charts: Record<string, string>, ...more: string[]) => run(["scripts/phase10d-publish.ts", "--database", name, "--charts", Object.entries(charts).map((e) => e.join("=")).join(","), "--report", join(work, "publication.json"), "--authorization", permit("publish-education", given(charts)), ...more]);
  const holder = new pg.Client({ connectionString: url }); await holder.connect();
  const whileServing = publish(first); await holder.end();
  check("refused while something is connected", !whileServing.ok && whileServing.why.includes("connection is open"));
  const other = run(["scripts/phase10d-publish.ts", "--database", name, "--charts", "gapminder=local", "--report", join(work, "x.json"), "--authorization", permit("publish-education", given(first))]);
  check("refused when it asks for more than was authorized", !other.ok && other.why === "Not authorized: charts does not match", other.why);
  const one = publish(first), two = publish(first);
  if (!one.ok || !two.ok) throw new Error(one.why || two.why);
  const [p1, p2] = [JSON.parse(one.out), JSON.parse(two.out)];
  check("published: 22,709 + 1,108 = 23,817, 43 descriptions, 20 held out, no chart", p1.written.chunks === 1108 && p1.counts.total === 23817 && p1.counts.baseline === 22709 && p1.counts.visualsV1 === 43 && p1.counts.heldOut === 20 && p1.counts.visualsV2Imported === 0 && p1.counts.visualsForCloud === 0, p1.counts);
  check("the second publication writes nothing", Object.values(p2.written).every((n) => n === 0) && JSON.stringify(p2.digests.after) === JSON.stringify(p1.digests.after), p2.written);
  check("1,014 charts verified against pictures and questions, 9 kept out", p1.recoveredCharts.recovered === 1014 && p1.recoveredCharts.quarantined === 9 && p1.recoveredCharts.withoutQuarantine === 1005 && p1.exactPositions > 0, { exactPositions: p1.exactPositions, charts: p1.recoveredCharts.states });
  const staged = publish({ ...first, world_bank_wdi: "imported", gapminder: "imported", atlas_illustrative: "imported" }), local = publish({ ...first, world_bank_wdi: "local", gapminder: "local", atlas_illustrative: "local" }), back = publish(first);
  if (!staged.ok || !local.ok || !back.ok) throw new Error(staged.why || local.why || back.why);
  check("each chart state can be set and taken back", JSON.parse(staged.out).counts.visualsV2Imported === 1005 && JSON.parse(staged.out).counts.visualsV2Authorized === 0 && JSON.parse(local.out).counts.visualsV2Authorized === 1005 && JSON.parse(local.out).counts.quarantinedWritten === 0 && JSON.parse(back.out).counts.visualsV2Imported === 0);
  const now = await digests();
  // The record of these authorized acts is the one table that may differ.
  check("no existing row of any table changed by the publication, except the added audit entries", changed(before, now).join() === "admin_audit", changed(before, now));
  report.preserved = Object.fromEntries(Object.entries({
    accounts: ["user", "account"], sessions: ["session"], practice: ["practices", "selections", "submissions"], reports: ["submission_revisions", "assessment_jobs", "assessment_runs", "speech_recordings", "speech_transcripts"], plans: ["learning_plans", "learning_activities", "learning_plan_revisions", "profiles"],
    notesAndBookmarks: ["wb_notes", "wb_bookmarks", "notes", "bookmarks"], reviewHistory: ["cards", "reviews"], workbook: ["wb_exercise_attempts"], exams: ["exam_certifications", "exams", "exam_components"], catalogue: ["prompts", "canonical", "sections", "items", "vocabulary", "assets"], permissions: ["ai_source_policy", "learner_ai_preferences"], spending: ["ai_usage"],
  }).map(([k, ts]) => [k, Object.fromEntries(ts.filter((t) => columns.has(t)).map((t) => [t, { rows: count(before, t), same: before[t] === now[t] }]))]));

  // A person made for this rehearsal; nobody else is signed in.
  const made = spawnSync(process.execPath, ["--import", "tsx", "packages/database/provision.ts", person.email, "Synthetic Rehearsal"], { cwd: root, encoding: "utf8", env: base, input: person.password });
  if (made.status) throw new Error("no synthetic account");
  person.id = (await q('select id from "user" where email=$1', [person.email]))[0].id;
  let stop = await start(root, 3796);
  let call = await session(3796);
  let bad = await refused(call);
  check("the candidate serves every page's data with the companion off", !bad.length, bad.length ? bad : PAGES.length);
  check("the new parts are closed", (await call("coaching")).status === 503 && (await call("speaking/examiner")).status === 503 && (await call("tutor/status")).body.companion === false);
  const [sec] = await q("select s.id from sections s join blocks b on b.v=s.v and b.section_id=s.id join items i on i.v=b.v and i.group_id=b.id where s.v=(select v from publication) and s.passage is not null and s.source='ielts' group by 1 order by count(*) limit 1");
  const begun = await call("practice", { skill: "reading", selection: [{ id: sec.id }] });
  const items = await q("select i.id from items i join blocks b on b.v=i.v and b.id=i.group_id where b.section_id=$1 and i.v=(select v from publication)", [sec.id]);
  const handed = await call(`practice/${begun.body?.id}/submit`, { kind: "objective", answers: Object.fromEntries(items.map((i) => [i.id, { kind: "text", value: "not sure" }])) });
  check("a practice can be done and handed in", begun.status < 300 && handed.status < 300, { begun: begun.status, handed: handed.status, why: handed.body?.error });
  await stop();

  // Spending that happened outside: once, with its own date, for no learner.
  const owner = (await q("update \"user\" set role='owner' where id=$1 returning id", [person.id]))[0].id;
  const entries = process.env.REHEARSAL_EXPENSES;
  if (entries) {
    const money = () => run(["scripts/ai-expenses.ts", "--database", name, "--entries", entries, "--actor", owner, "--authorization", permit("record-expenses", { entries: sha(entries), actor: owner })]);
    const [m1, m2] = [money(), money()];
    if (!m1.ok || !m2.ok) throw new Error(m1.why || m2.why);
    const [a, b] = [JSON.parse(m1.out), JSON.parse(m2.out)];
    check("outside spending is entered once and counts towards the month", a.recorded === a.entries && b.recorded === 0 && Math.abs(a.after.month - a.before.month - a.usd) < 1e-9 && b.after.month === a.after.month, { before: a.before, after: a.after });
    check("production's own spending records are untouched", (await digests()).ai_usage === before.ai_usage);
  }

  // Work of Phase 10, then the way back.
  const [{ id: talk }] = await q("insert into tutor_conversations(owner,title) values($1,'Synthetic') returning id", [person.id]);
  for (const [role, provider, localOnly] of [["user", null, false], ["assistant", "gemini", false], ["user", null, false], ["assistant", "local", true]] as const) await q("insert into tutor_messages(conversation_id,role,content,provider,local_only) values($1,$2,'synthetic text',$3,$4)", [talk, role, provider, localOnly]);
  check("without the privacy step the earlier release does not start", !gate(released).ok, gate(released).why);
  const undo = () => run(["scripts/release-privacy.ts", "rollback", "--database", name, "--authorization", permit("release-rollback", { script: sha(join(root, "scripts/phase10d-rollback.sql")) })]);
  const r1 = undo();
  check("the privacy step succeeds and leaves nothing exposed", r1.ok && Object.values(JSON.parse(r1.out).after).every((n) => n === 0), r1.ok ? { before: JSON.parse(r1.out).before, after: JSON.parse(r1.out).after } : r1.why);
  check("it can be repeated", undo().ok);
  check("now the earlier release may start, and Phase 10 may not", gate(released).ok && !gate(root).ok);
  stop = await start(released, 3795);
  call = await session(3795);
  bad = await refused(call);
  check("the earlier release serves every page's data on the migrated database", !bad.length, bad.length ? bad : PAGES.length);
  const shown = await call(`tutor/conversations/${talk}`);
  check("the conversation is shown in full and none of it would be sent", shown.status === 200 && shown.body.messages.length === 4 && shown.body.messages.every((m: { content: string }) => m.content) && (await q("select count(*)::int n from tutor_messages where conversation_id=$1 and status='complete'", [talk]))[0].n === 0);
  await stop();
  const f = run(["scripts/release-privacy.ts", "forward", "--database", name, "--authorization", permit("release-forward", { script: sha(join(root, "scripts/phase10d-forward.sql")) })]);
  const again = publish(first);
  check("forward again: marks removed, published again, Phase 10 starts", f.ok && again.ok && JSON.parse(again.out).written.chunks === 1108 && gate(root).ok && !gate(released).ok);
  stop = await start(root, 3796);
  call = await session(3796);
  check("Phase 10 shows the same conversation as finished", (await call(`tutor/conversations/${talk}`)).body.messages.every((m: { status: string }) => m.status === "complete"));
  await stop();

  // The synthetic person leaves; what is left must be what the family had.
  for (const t of ["submissions", "selections"]) await q(`delete from ${t} where session_id in (select id from practices where owner=$1)`, [person.id]);
  await q("delete from practices where owner=$1", [person.id]);
  await q('delete from "user" where id=$1', [person.id]);
  const end = changed(before, await digests());
  check("at the end only audit entries and sign-in counters differ from the backup", end.every((t) => ["admin_audit", "auth_attempts", "rateLimit"].includes(t)), end);
} catch (e) {
  check("finished", false, e instanceof Error ? e.message.slice(0, 300) : "unknown");
} finally {
  for (const p of running) if (p.exitCode === null) p.kill();
}
writeFileSync(need("REHEARSAL_REPORT"), `${JSON.stringify({ failed, ...report }, null, 2)}\n`, { mode: 0o600 });
console.log(failed.length ? `${failed.length} failed` : "The protected rehearsal passed");
process.exitCode = failed.length ? 1 : 0;
