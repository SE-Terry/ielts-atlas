/**
 * The operator tools of Phase 10E on a disposable copy of the catalogue whose name is not a disposable one, so that
 * they meet it as they would meet production: written authorization, the privacy step before an earlier release, the
 * gate systemd asks before a start, and spending recorded once. Synthetic rows; no model and no paid call.
 */
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { phase10Target } from "./phase10-target";

const repo = resolve(import.meta.dirname, "../../..");
const RELEASE = randomBytes(20).toString("hex"), EARLIER = randomBytes(20).toString("hex"), SECOND = randomBytes(20).toString("hex");
const SECRET = randomBytes(32).toString("hex");
const tag = randomBytes(4).toString("hex"), named = `atlas_phase10e_guard_${tag}`;
let admin: Pool, url: URL, dir: string, release: string, earlier: string;

/** One statement batch on its own connection, closed at once: the tools refuse while anybody is connected. */
async function q<T = Record<string, unknown>>(text: string, values: unknown[] = []) {
  const p = new Pool({ connectionString: url.href, max: 1 });
  try { return (await p.query(text, values)).rows as T[]; } finally { await p.end(); }
}
const env = () => ({ PATH: process.env.PATH, HOME: process.env.HOME, DATABASE_URL: url.href, API_PORT: "3799", AUTH_SECRET: SECRET, AUTH_BASE_URL: "http://127.0.0.1:3799", ALLOWED_ORIGINS: "http://127.0.0.1:3799", DATASET_ROOT: "/nonexistent", ASSET_ROOT: "/nonexistent" }) as unknown as NodeJS.ProcessEnv;
const tool = (script: string, ...args: string[]) => {
  const r = spawnSync(process.execPath, ["--import", "tsx", script, ...args], { cwd: release, encoding: "utf8", env: env() });
  return { ok: r.status === 0, out: r.stdout, why: r.stderr.trim() };
};
const gate = (cwd: string, more: Record<string, string> = {}) => {
  const r = spawnSync(process.execPath, [join(release, "deploy/privacy-gate.mjs")], { cwd, encoding: "utf8", env: { ...env(), ...more } });
  return { ok: r.status === 0, why: r.stderr.trim() };
};
let database: { name: string; system: string; oid: number };
function permit(operation: string, inputs: Record<string, string>, change: Record<string, unknown> = {}, mode = 0o600) {
  const file = join(dir, `authorization-${randomUUID()}.json`);
  const now = Date.now();
  writeFileSync(file, JSON.stringify({ v: 1, operation, database, release: RELEASE, inputs, approvedBy: "synthetic owner", approvedAt: new Date(now - 60_000).toISOString(), expires: new Date(now + 3_600_000).toISOString(), ...change }));
  chmodSync(file, mode);
  return file;
}
/** The files a built release has, without a build. */
function build(at: string, id: string, like?: string) {
  if (like) cpSync(like, at, { recursive: true, verbatimSymlinks: true });
  for (const f of ["api/dist/main.js", "api/dist/admin.js", "worker/dist/main.js", ...["web", "admin"].flatMap((a) => [`${a}/node_modules/next/package.json`, `${a}/.next/server/page.js`, `${a}/.next/routes-manifest.json`, `${a}/.next/build-manifest.json`, `${a}/.next/required-server-files.json`])]) {
    mkdirSync(join(at, "apps", f, ".."), { recursive: true });
    writeFileSync(join(at, "apps", f), "");
  }
  for (const a of ["web", "admin"]) {
    const next = join(at, "apps", a, ".next");
    rmSync(join(next, "static"), { recursive: true, force: true });
    mkdirSync(join(next, "static/chunks"), { recursive: true });
    writeFileSync(join(next, "BUILD_ID"), id);
    writeFileSync(join(next, `static/chunks/${id}.js`), id);
  }
  writeFileSync(join(at, "pnpm-lock.yaml"), "");
}
const gates = (units: string) => { for (const s of ["atlas-api", "atlas-admin-api", "atlas-assessment-worker"]) { mkdirSync(join(units, `${s}.service.d`), { recursive: true }); cpSync(join(release, "deploy/systemd/privacy-gate.conf"), join(units, `${s}.service.d/70-privacy-gate.conf`)); } };
/** The site answers unless the release that is current is the broken one. */
let site: Server, broken = "", current = "";
/** Its own services folder, with a systemctl that asks the gate as systemd would, in the directory that is current then. */
function desk(name: string) {
  const base = join(dir, name), home = join(base, "home"), units = join(base, "units"), log = join(base, "systemctl.log"), ctl = join(base, "systemctl");
  mkdirSync(join(home, "bin"), { recursive: true });
  cpSync(join(release, "deploy/privacy-gate.mjs"), join(home, "bin/privacy-gate.mjs"));
  symlinkSync(release, join(home, "current"));
  current = join(home, "current");
  writeFileSync(join(base, ".env"), Object.entries(env()).filter(([k]) => !["PATH", "HOME"].includes(k)).map(([k, v]) => `${k}=${v}`).join("\n"), { mode: 0o600 });
  writeFileSync(ctl, `#!/bin/sh\necho "$*" >> ${log}\n[ "$*" = "$(cat ${base}/fails 2>/dev/null)" ] && exit 1\n[ "$*" = "$(cat ${base}/interrupts 2>/dev/null)" ] && rm ${base}/interrupts && kill -TERM $PPID\nif [ "$1" = start ]; then cd ${home}/current && node --env-file=${base}/.env ${home}/bin/privacy-gate.mjs; fi\n`, { mode: 0o700 });
  const run = (script: string, args: string[], more: Record<string, string> = {}) => new Promise<{ code: number; out: string; err: string }>((done) =>
    execFile(join(release, "deploy", script), args, { encoding: "utf8", env: { PATH: process.env.PATH, HOME: process.env.HOME, ATLAS_HOME: home, ATLAS_ENV: join(base, ".env"), ATLAS_SYSTEMCTL: ctl, ATLAS_UNITS: units, ATLAS_DATABASE: named, ATLAS_DRAIN_CHECKS: "1", ATLAS_DRAIN_SECONDS: "0", ATLAS_BACKUP: "echo", ATLAS_HEALTH: `http://127.0.0.1:${(site.address() as AddressInfo).port}/`, ...more } },
      (e, out, err) => done({ code: e ? Number(e.code) : 0, out, err })));
  return { base, home, units, log, run };
}
const sha = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");

describe("release tools", () => {
  beforeAll(async () => {
    url = phase10Target(process.env.PHASE10_TEST_DATABASE_URL);
    admin = new Pool({ connectionString: new URL("/postgres", url).href, max: 1 });
    await admin.query(`create database ${named} template atlas_p9_catalogue`);
    url.pathname = `/${named}`;
    dir = realpathSync(mkdtempSync(join(tmpdir(), "atlas-10e-")));
    // A release directory as it is on the server: named by its commit and without Git.
    release = join(dir, "releases", RELEASE); earlier = join(dir, "releases", EARLIER);
    mkdirSync(release, { recursive: true });
    for (const part of ["packages", "scripts", "deploy", "package.json", "tsconfig.json"]) cpSync(join(repo, part), join(release, part), { recursive: true, filter: (f) => !f.includes("node_modules") && !f.includes("__pycache__") });
    symlinkSync(join(repo, "node_modules"), join(release, "node_modules"));
    mkdirSync(join(earlier, "packages/database/migrations"), { recursive: true });
    writeFileSync(join(earlier, "packages/database/package.json"), "{}");
    symlinkSync(join(repo, "node_modules"), join(earlier, "node_modules"));
    [database] = await q<typeof database>("select current_database() name, (select system_identifier::text from pg_control_system()) system, (select oid::int from pg_database where datname=current_database()) oid");
  });
  beforeAll(async () => {
    site = createServer((_, res) => { res.statusCode = realpathSync(current) === broken ? 503 : 200; res.end("ok"); });
    await new Promise<void>((ok) => site.listen(0, "127.0.0.1", ok));
  });
  afterAll(async () => {
    site.close();
    await admin.query(`drop database if exists ${named} with (force)`);
    await admin.end();
    rmSync(dir, { recursive: true, force: true });
  });

  it("asks the gate: an earlier release starts before the migration, Phase 10 only after it", async () => {
    expect(gate(earlier).ok).toBe(true);
    expect(gate(release)).toMatchObject({ ok: false, why: expect.stringContaining("has not been migrated") });
    expect(tool("packages/database/migrate.ts").ok).toBe(true);
    expect(gate(release).ok).toBe(true);
    expect(gate(earlier)).toMatchObject({ ok: false, why: expect.stringContaining("rollback first") });
    expect(gate(earlier, { DATABASE_URL: "postgresql://nobody@127.0.0.1:1/none" })).toMatchObject({ ok: false, why: expect.stringContaining("could not be checked") });
  });

  it("refuses to publish without an authorization that fits exactly", async () => {
    const publish = (...more: string[]) => tool("scripts/phase10d-publish.ts", "--database", named, ...more);
    expect(publish().why).toContain("needs --authorization");
    expect(tool("scripts/phase10d-publish.ts", "--database", "atlas").why).toContain(`Connected to ${named}`);
    expect(publish("--authorization", permit("publish-education", {}, {}, 0o644)).why).toContain("mode 600");
    expect(publish("--authorization", permit("release-rollback", {})).why).toMatch(/^Not authorized: operation, catalogue, education, offsets, visualsV1, visualsV2, charts, approver do/);
    const day = 86_400_000, at = (n: number) => new Date(Date.now() + n).toISOString();
    for (const [change, word] of [
      [{ release: EARLIER }, "release"], [{ database: { ...database, system: "1" } }, "database system"], [{ database: { ...database, oid: 1 } }, "database oid"], [{ database: { ...database, name: "atlas" } }, "database name"],
      [{ approvedAt: at(-2 * day), expires: at(-day) }, "time"], [{ approvedAt: at(-day), expires: at(day) }, "time"],
    ] as const) expect(publish("--authorization", permit("publish-education", {}, change)).why).toContain(word);
    expect(publish("--charts", "world_bank_wdi=cloud").why).toContain("not possible");
    expect(publish("--charts", "atlas_academic=cloud").why).toContain("--approver");
    expect((await q<{ n: number }>("select count(*)::int n from ai_visual_evidence"))[0].n).toBe(0);
  });

  it("records spending once, for an owner, without a learner", async () => {
    await q(`insert into "user"(id,name,email,"emailVerified","createdAt","updatedAt",role) values('owner','Synthetic','owner@example.test',true,now(),now(),'owner'),('kid','Synthetic','kid@example.test',true,now(),now(),'learner')`);
    const file = join(dir, "entries.json"), entry = randomUUID();
    const write = (usd: number) => writeFileSync(file, JSON.stringify([{ entry, evidence: "synthetic benchmark", expense: { occurred: new Date(Date.now() - 60_000).toISOString().replace(/\.\d+/, ""), provider: "gemini", purpose: "benchmark", usd } }]));
    write(0.25);
    const args = (actor: string) => ["--database", named, "--entries", file, "--actor", actor, "--authorization", permit("record-expenses", { entries: sha(file), actor })];
    expect(tool("scripts/ai-expenses.ts", "--database", named, "--entries", file, "--actor", "owner").why).toContain("needs --authorization");
    expect(tool("scripts/ai-expenses.ts", ...args("kid")).why).toContain("Owner required");
    const first = tool("scripts/ai-expenses.ts", ...args("owner"));
    expect(first.why).toBe("");
    expect(JSON.parse(first.out)).toMatchObject({ recorded: 1, before: { month: 0 }, after: { month: 0.25 } });
    expect(JSON.parse(tool("scripts/ai-expenses.ts", ...args("owner")).out)).toMatchObject({ alreadyRecorded: 1, recorded: 0, after: { month: 0.25 } });
    const old = permit("record-expenses", { entries: sha(file), actor: "owner" });
    write(0.75); // the file changed after it was approved
    expect(tool("scripts/ai-expenses.ts", "--database", named, "--entries", file, "--actor", "owner", "--authorization", old).why).toContain("entries does not match");
    expect(tool("scripts/ai-expenses.ts", ...args("owner")).why).toContain("not recorded as written"); // the same id for another amount
    const [r] = await q<{ costs: number; uses: number; jobs: number }>("select (select count(*)::int from ai_operational_costs) costs, (select count(*)::int from ai_usage) uses, (select count(*)::int from assessment_jobs) jobs");
    expect(r).toEqual({ costs: 1, uses: 0, jobs: 0 });
  });

  it("lets the earlier release start only after the privacy step, and keeps every text", async () => {
    const talk = async (title: string, answers: [status: string, provider: string | null, local: boolean, error?: string][]) => {
      const [{ id }] = await q<{ id: string }>("insert into tutor_conversations(owner,title) values('kid',$1) returning id", [title]);
      for (const [status, provider, local, error] of answers) {
        await q("insert into tutor_messages(conversation_id,role,content) values($1,'user',$2)", [id, `question in ${title}`]);
        await q("insert into tutor_messages(conversation_id,role,content,status,provider,local_only,error) values($1,'assistant',$2,$3,$4,$5,$6)", [id, `answer in ${title}`, status, provider, local, error ?? null]);
      }
      return id;
    };
    const cloud = await talk("cloud", [["complete", "gemini", false]]);
    const mixed = await talk("mixed", [["complete", "gemini", false], ["complete", "local", true]]);
    const byLocal = await talk("written here", [["complete", "local", false]]);
    const stopped = await talk("stopped here", [["complete", "atlas", false], ["failed", "local", false, "cancelled"]]);
    const phase10a = await talk("stopped by 10A", [["cancelled", "gemini", false]]);
    const writing = await talk("being written", [["pending", "gemini", false]]);
    const sent = async (id: string) => (await q("select 1 from tutor_messages where conversation_id=$1 and status='complete'", [id])).length; // what the earlier release would send
    // Reports: one partial and written from private references, one finished, one half way.
    const [{ v }] = await q<{ v: string }>("select v from publication");
    const report = async (status: string, finished: boolean, context: unknown, local = "completed") => {
      const [{ id: practice }] = await q<{ id: string }>("insert into practices(owner,skill,v,status,mode) values('kid','writing',$1,'completed','practice') returning id", [v]);
      const [{ id: rev }] = await q<{ id: string }>("insert into submission_revisions(owner,session_id,ordinal,skill,prompt_id,prompt,response,words,checksum) values('kid',$1,0,'writing','synthetic','{}','synthetic',1,$2) returning id", [practice, randomBytes(8).toString("hex")]);
      const [{ id }] = await q<{ id: string }>("insert into assessment_jobs(owner,revision_id,skill,mode,status,rubric_version,prompt_version,consent_version,context,result,finished) values('kid',$1,'writing','dual',$2,'r','p','cloud-2026-12-17',$3,'{\"summary\":\"synthetic\"}',$4) returning id", [rev, status, JSON.stringify(context), finished ? new Date() : null]);
      await q("insert into assessment_runs(job_id,role,provider,status) values($1,'review:local','local',$2)", [id, local]);
      return id;
    };
    const hidden = { referenceDifferences: ["one private reference"] };
    const partial = await report("partially_completed", true, hidden);
    const open = await report("partially_completed", true, { referenceDifferences: [] });
    const done = await report("completed", true, hidden);
    const half = await report("evaluating", false, hidden);
    await q("insert into knowledge_chunks(id,v,source,record,kind,locator,title,content,checksum,local_only) values('synthetic-note',$1,'atlas-academic','synthetic','reading_explanation','p10c:synthetic','note','note','x',true)", [v]);

    const script = sha(join(release, "scripts/phase10d-rollback.sql"));
    const rollback = () => tool("scripts/release-privacy.ts", "rollback", "--database", named, "--authorization", permit("release-rollback", { script }));
    expect(tool("scripts/release-privacy.ts", "rollback", "--database", named).why).toContain("needs --authorization");
    // The site still runs.
    const busy = new Pool({ connectionString: url.href, max: 1, idleTimeoutMillis: 0 }); // open for as long as the step takes
    await busy.query("select 1");
    expect(rollback().why).toContain("1 other connection is open");
    await busy.end();
    // A review written here waits to be summarised.
    expect(rollback().why).toContain("half finished");
    expect(await sent(mixed)).toBe(4); // nothing was written by the refused attempts
    expect(gate(earlier).ok).toBe(false);
    await q("update assessment_jobs set status='completed', finished=now() where id=$1", [half]);

    const texts = () => q("select id, content from tutor_messages where conversation_id = any($1) order by id", [[cloud, mixed, byLocal, stopped]]);
    const before = await texts();
    const r = rollback();
    expect(r.why).toBe("");
    expect(JSON.parse(r.out)).toMatchObject({ done: "rollback", otherCostsThisMonthUsd: 0.25, before: { studyNoteRows: 1, privateReports: 1, unreadableAnswers: 1, unfinishedAnswers: 1 }, after: { studyNoteRows: 0, privateTurns: 0, privateReports: 0, unreadableAnswers: 0, unfinishedAnswers: 0 } });
    expect([await sent(cloud), await sent(mixed), await sent(byLocal), await sent(stopped)]).toEqual([2, 0, 0, 0]);
    expect(await texts()).toEqual(before);
    const status = async (id: string) => (await q<{ status: string }>("select status from tutor_messages where conversation_id=$1 and role='assistant'", [id]))[0].status;
    expect([await status(phase10a), await status(writing)]).toEqual(["failed", "failed"]);
    const consent = async (id: string) => (await q<{ consent_version: string | null; result: unknown }>("select consent_version, result from assessment_jobs where id=$1", [id]))[0];
    expect([await consent(partial), await consent(open), await consent(done)]).toEqual([null, "cloud-2026-12-17", "cloud-2026-12-17"].map((consent_version) => ({ consent_version, result: { summary: "synthetic" } })));
    // Now, and only now: the earlier release may start and Phase 10 may not.
    expect(gate(earlier).ok).toBe(true);
    expect(gate(release)).toMatchObject({ ok: false, why: expect.stringContaining("forward") });
    // It keeps running, answers here and restarts; that is its own work and does not close the gate.
    await talk("later", [["complete", "local", false]]);
    expect(gate(earlier).ok).toBe(true);
    expect(rollback().why).toBe(""); // repeatable
    // The private rows come back by mistake.
    await q("insert into knowledge_chunks(id,v,source,record,kind,locator,title,content,checksum,local_only) values('synthetic-note',$1,'atlas-academic','synthetic','reading_explanation','p10c:synthetic','note','note','x',true)", [v]);
    expect(gate(earlier)).toMatchObject({ ok: false, why: expect.stringContaining("private rows are back") });
    // Forward.
    const f = tool("scripts/release-privacy.ts", "forward", "--database", named, "--authorization", permit("release-forward", { script: sha(join(release, "scripts/phase10d-forward.sql")) }));
    expect(f.why).toBe("");
    expect([await sent(mixed), await sent(byLocal)]).toEqual([4, 2]);
    expect(gate(release).ok).toBe(true);
    expect(gate(earlier).ok).toBe(false);
    const acts = await q<{ action: string }>("select action from admin_audit where action like 'release.%' or action='ai.expense' order by id");
    expect(acts.map((a) => a.action)).toEqual(["ai.expense", "release.rollback_privacy", "release.rollback_privacy", "release.forward"]);
  });

  it("rolls back with one command that never starts the earlier release after a failure", async () => {
    const { home, units, log, run } = desk("rollback");
    const back = (authorization: string, to = earlier) => run("rollback.sh", [to, authorization]);
    const good = permit("release-rollback", { script: sha(join(release, "scripts/phase10d-rollback.sql")) });
    expect((await back(good)).err).toContain("is not a complete release");
    build(earlier, "earlier"); build(release, "release"); build(join(dir, "releases", SECOND), "second", release);
    expect((await back(good)).err).toContain("has no privacy gate");
    gates(units);
    // Refused while the site still runs: nothing was stopped by any of these.
    expect((await back(good, release)).err).toContain("is running");
    expect((await back(good, join(dir, "releases", SECOND))).err).toContain("use deploy/switch.sh");
    expect((await back(permit("release-rollback", { script: "0".repeat(64) }))).err).toContain("Not authorized");
    expect((await back(permit("release-forward", {}))).err).toContain("Not authorized");
    expect(existsSync(log)).toBe(false);
    // From here on a failure leaves everything stopped: somebody is still connected when the privacy step begins.
    const busy = new Pool({ connectionString: url.href, max: 1, idleTimeoutMillis: 0 }); // open for as long as the step takes
    await busy.query("select 1");
    const bad = await back(good);
    await busy.end();
    expect([bad.code, bad.err]).toEqual([1, expect.stringContaining("connection is open")]);
    expect((await run("rollback.sh", [earlier, good], { ATLAS_BACKUP: "false" })).code).toBe(1); // no copy, no privacy step
    expect(readFileSync(log, "utf8")).not.toContain("start ");
    expect(realpathSync(join(home, "current"))).toBe(release);
    expect(gate(earlier).ok).toBe(false);
    const ok = await back(good);
    expect([ok.code, ok.err]).toEqual([0, ""]);
    expect(realpathSync(join(home, "current"))).toBe(earlier);
    expect(readFileSync(log, "utf8").trim().split("\n").at(-1)).toBe("start atlas-assessment-worker");
    expect(execFileSync("node", [join(home, "bin/privacy-gate.mjs")], { cwd: earlier, encoding: "utf8", env: env() })).toContain("an earlier release");
    expect(tool("scripts/release-privacy.ts", "forward", "--database", named, "--authorization", permit("release-forward", { script: sha(join(release, "scripts/phase10d-forward.sql")) })).why).toBe("");
  }, 90_000);

  it("switches between two releases with the same database, and comes back when the new one does not answer", async () => {
    const { base, home, units, log, run } = desk("switch"), second = join(dir, "releases", SECOND);
    gates(units);
    const to = (target: string, more: Record<string, string> = {}) => run("switch.sh", [target], more);
    const live = () => realpathSync(join(home, "current"));
    expect((await to(earlier)).err).toContain("use deploy/rollback.sh");
    expect((await to(second)).err).toContain("not sealed");
    expect((await run("switch.sh", ["seal", second])).out).toContain("sealed");
    writeFileSync(join(second, "apps/api/dist/main.js"), "// changed after it was built");
    expect((await to(second)).err).toContain("not as it was built");
    writeFileSync(join(second, "apps/api/dist/main.js"), "");
    const extra = join(second, "packages/database/migrations/999_new.sql");
    writeFileSync(extra, "select 1;");
    expect((await to(second)).err).toContain("same migrations (999_new.sql)");
    // One that says the release before works with it is run after the copy, while the site is up.
    const bring = async (text: string) => { writeFileSync(extra, `-- both ways: a table nobody knows\n${text}`); await run("switch.sh", ["seal", second]); };
    await bring("create table switch_probe(id int); select 1/0;");
    const migrated = async () => (await q<{ n: number }>("select (select count(*) from migrations where file='999_new.sql')::int + (to_regclass('switch_probe') is not null)::int n"))[0].n;
    expect((await to(second)).err).toContain("did not run");
    expect([await migrated(), existsSync(log), live()]).toEqual([0, false, release]);
    await bring("create table switch_probe(id int);");
    const talk = (await q<{ id: string }>("insert into tutor_conversations(owner,title) values('kid','open') returning id"))[0].id;
    await q("insert into tutor_messages(conversation_id,role,content,status) values($1,'assistant','','pending')", [talk]);
    expect((await to(second)).err).toContain("being worked on");
    await q("delete from tutor_conversations where id=$1", [talk]);
    expect((await to(second, { ATLAS_BACKUP: "false" })).err).toContain("could not be copied");
    const closed = join(second, "apps/worker/closed.js"); // read ahead while the site still runs, not after it was stopped
    writeFileSync(closed, "", { mode: 0o000 });
    expect((await to(second)).err).toContain("cannot be read");
    rmSync(closed);
    expect([existsSync(log), live()]).toEqual([false, release]);
    // The page cache of a site that has served is not a change: otherwise no release that was live could come back.
    mkdirSync(join(second, "apps/admin/.next/server/route-cache"), { recursive: true });
    writeFileSync(join(second, "apps/admin/.next/server/route-cache/login.html"), "cached");

    broken = second; // it starts, and does not answer
    const failed = await to(second, { ATLAS_HEALTH_CHECKS: "2" });
    expect([failed.code, failed.err]).toEqual([1, expect.stringContaining(`${RELEASE} is serving again`)]);
    expect(live()).toBe(release);
    broken = "";
    // A service that cannot be stopped, and a terminal that closes half way: both put the release before back.
    for (const [file, line] of [["fails", "stop atlas-assessment-worker"], ["fails", "stop atlas-web atlas-admin-web atlas-api atlas-admin-api"], ["interrupts", "stop atlas-assessment-worker"], ["interrupts", "start atlas-web atlas-admin-web"]]) {
      writeFileSync(join(base, file), line);
      const half = await to(second);
      rmSync(join(base, file), { force: true });
      expect([line, half.code, half.err]).toEqual([line, 1, expect.stringContaining(`${RELEASE} is serving again`)]);
      expect([live(), readFileSync(log, "utf8").trim().split("\n").at(-1)]).toEqual([release, "start atlas-assessment-worker"]);
    }
    const ok = await to(second);
    expect([ok.code, ok.err]).toEqual([0, ""]);
    expect(live()).toBe(second);
    expect(await migrated()).toBe(2);
    expect(existsSync(join(second, "apps/web/.next/static/chunks/release.js"))).toBe(true); // for tabs opened before
    // No privacy step was made on the way: Phase 10 still starts, and the earlier release still does not.
    expect([gate(second).ok, gate(earlier).ok]).toEqual([true, false]);
  }, 90_000);
});
