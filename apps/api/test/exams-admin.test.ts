/**
 * Admin portal: exam readiness, approvals and activity, on a disposable clone of the Phase 8
 * fixture with synthetic material. No model is called.
 */
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hashPassword } from "better-auth/crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Fixtures } from "../../../scripts/exam-fixtures";
import { phase8Target } from "./phase8-target";

describe.skipIf(!process.env.PHASE8_TEST_DATABASE_URL)("exam administration", () => {
  let store: typeof import("../../../packages/database");
  let admin: Pool, server: Server, base = "", cookie = "", f: Fixtures;
  const database = `atlas_test_p8_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
  const origin = "http://127.0.0.1:3672";
  const password = randomUUID();
  async function call(method: string, path: string, body?: unknown, status = 200, as = cookie) {
    const r = await fetch(`${base}/api/admin${path}`, { method, headers: { cookie: as, origin, "x-atlas-admin": "1", "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const json = await r.json().catch(() => null);
    expect(r.status, `${method} ${path} ${JSON.stringify(json).slice(0, 300)}`).toBe(status);
    return json;
  }
  const q = (text: string, values: unknown[] = []) => store.pool.query(text, values).then((r) => r.rows);
  const candidate = async (kind: string, entity: string, state = "all") => (await call("GET", `/exams/candidates/${kind}?state=${state}&limit=100&q=${entity}`)).items.find((c: { entity: string }) => c.entity === entity);
  const readiness = () => call("GET", "/exams/readiness");
  const mode = async (kind: string) => (await readiness()).modes.find((m: { kind: string; tier: string }) => m.kind === kind && m.tier === "exam");

  beforeAll(async () => {
    const url = phase8Target(process.env.PHASE8_TEST_DATABASE_URL);
    // Not the template itself: a template with an open connection cannot be cloned.
    admin = new Pool({ connectionString: new URL("/postgres", url).href });
    await admin.query(`create database ${database} template atlas_p8_fixture`);
    url.pathname = `/${database}`;
    const assets = mkdtempSync(join(tmpdir(), "atlas-p8-assets-"));
    Object.assign(process.env, { DATABASE_URL: url.href, ASSET_ROOT: assets, EXAM_SYNTHETIC: "true", AI_ENABLED: "false", ADMIN_API_PORT: "3673", ADMIN_ORIGIN: origin, ADMIN_AUTH_SECRET: `${randomUUID()}${randomUUID()}`, ADMIN_STAGING_ROOT: mkdtempSync(join(tmpdir(), "atlas-p8-staging-")) });
    store = await import("../../../packages/database");
    expect((await q("select current_database() db"))[0].db).toBe(database);
    await (await import("../../../packages/database/migrate")).migrate();
    f = await (await import("../../../scripts/exam-fixtures")).seedExamFixtures(store.pool, assets);
    for (const [id, role] of [["p8-owner", "owner"], ["p8-learner", "learner"]]) {
      await q(`insert into "user"(id,name,email,"emailVerified",role) values($1,$1,$2,true,$3)`, [id, `${id}@example.test`, role]);
      await q(`insert into account(id,"accountId","providerId","userId",password,"createdAt","updatedAt") values($1,$2,'credential',$2,$3,now(),now())`, [randomUUID(), id, await hashPassword(password)]);
    }
    server = (await import("../src/admin/server")).adminApp().listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const r = await fetch(`${base}/api/admin/auth/sign-in/email`, { method: "POST", headers: { origin, "x-atlas-admin": "1", "content-type": "application/json" }, body: JSON.stringify({ email: "p8-owner@example.test", password }) });
    expect(r.status, await r.clone().text()).toBe(200);
    cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  });
  afterAll(async () => {
    store?.pool.on("error", () => {});
    server?.close();
    await store?.pool.end();
    if (admin) {
      await admin.query(`drop database if exists ${database} with (force)`);
      await admin.end();
    }
  });

  it("is closed without an owner session", async () => {
    for (const p of ["/exams/readiness", "/exams/candidates/reading_paper", "/exams/activity"]) await call("GET", p, undefined, 401, "");
    await call("POST", "/exams/approvals", { kind: "reading_paper", entity: "x", checks: [], note: "none" }, 401, "");
    expect(await q("select 1 from exam_certifications")).toHaveLength(0);
  });

  it("shows what is missing, and approves one exact revision only after every check", async () => {
    expect(await mode("reading")).toMatchObject({ available: false });
    const c = await candidate("reading_paper", f.readingA);
    expect(c).toMatchObject({ issues: [], certified: null });
    expect(c.review).toHaveLength(3);
    const all = ["original", "text", "key"];
    const body = { kind: "reading_paper", entity: f.readingA, digest: c.digest, checks: all, note: "Compared with the synthetic source" };
    await call("POST", "/exams/approvals", { ...body, checks: ["text"] }, 422);
    await call("POST", "/exams/approvals", { ...body, digest: "0".repeat(64) }, 409);
    await call("POST", "/exams/approvals", { ...body, entity: "nothing" }, 404);
    const made = await call("POST", "/exams/approvals", body);
    await call("POST", "/exams/approvals", body, 409);
    expect(await mode("reading")).toMatchObject({ available: true });
    expect((await readiness()).counts.find((x: { kind: string }) => x.kind === "reading_paper")).toMatchObject({ approved: 1, synthetic: 0 });
    expect(await q("select basis, module, approved_by, evidence from exam_certifications where id=$1", [made.id])).toEqual([{ basis: "editorial", module: "Academic", approved_by: "p8-owner", evidence: { checks: all, note: body.note } }]);
    expect(await q("select outcome, target_id from admin_audit where action='exam.approve'")).toEqual([{ outcome: "success", target_id: f.readingA }]);

    // A changed key needs a new review: the old approval stops counting and is listed.
    const [item] = await q("select i.id, i.answer from items i join blocks b on b.v=i.v and b.id=i.group_id join sections s on s.v=b.v and s.id=b.section_id where s.v=$1 and s.test_id=$2 limit 1", [f.v, f.readingA]);
    await q("begin; set local session_replication_role=replica; update items set answer='changed' where id='" + item.id + "'; commit");
    const after = await readiness();
    expect(after.stale.map((s: { entity: string }) => s.entity)).toContain(f.readingA);
    expect(after.counts.find((x: { kind: string }) => x.kind === "reading_paper").approved).toBe(0);
    await q("begin; set local session_replication_role=replica; update items set answer='" + item.answer + "' where id='" + item.id + "'; commit");

    await call("POST", `/exams/approvals/${made.id}/revoke`, { reason: "Wrong key" });
    await call("POST", `/exams/approvals/${made.id}/revoke`, { reason: "Wrong key" }, 404);
    expect(await mode("reading")).toMatchObject({ available: false });
    await call("POST", "/exams/approvals", body); // reviewed again after a withdrawal
    expect(await q("select action from admin_audit where action like 'exam.%' order by id")).toEqual([{ action: "exam.approve" }, { action: "exam.revoke" }, { action: "exam.approve" }]);
  });

  it("checks recording limits and the order of a Speaking scenario", async () => {
    const part = await candidate("listening_part", f.parts[0]);
    const body = { kind: "listening_part", entity: part.entity, digest: part.digest, checks: ["bounds", "audio", "key", "delivery"], note: "Listened to the whole part" };
    await call("POST", "/exams/approvals", { ...body, bounds: { startMs: 0, endMs: Math.round(part.seconds * 1000) + 60_000 } }, 422);
    await call("POST", "/exams/approvals", { ...body, bounds: { startMs: 0, endMs: Math.round(part.seconds * 1000) } });
    const [p1, p2, p3] = f.scenarios[0];
    const s = { kind: "speaking_scenario", topic: "Harbours", checks: ["coherent", "text"], note: "Part 3 follows the cue card" };
    await call("POST", "/exams/approvals", { ...s, members: [p2, p1, p3] }, 422);
    const { entity } = await call("POST", "/exams/approvals", { ...s, members: [p1, p2, p3] });
    expect(await candidate("speaking_scenario", entity)).toMatchObject({ title: "Harbours", certified: { basis: "editorial" } });
    expect(await mode("speaking")).toMatchObject({ available: true });
  });

  it("approves an exact list of verified revisions together, or none of them", async () => {
    const evidence = (c: { kind: string; entity: string; digest: string }, checks: string[], o: Record<string, unknown> = {}) =>
      q("insert into exam_evidence(kind,entity,digest,v,edition,checks,limitations,recommended,manifest) values($1,$2,$3,$4,'Synthetic edition',$5,$6,$7,'test-manifest')", [c.kind, c.entity, o.digest ?? c.digest, f.v, JSON.stringify(Object.fromEntries(checks.map((k) => [k, { method: "Compared", detail: "Synthetic" }]))), ["Made up for a test"], o.recommended ?? true]);
    const listening = await candidate("listening_paper", f.listening[0]);
    const [t1, t2, bare] = [await candidate("writing_task", f.task1[0]), await candidate("writing_task", f.task2[0]), await candidate("writing_task", f.task2[1])];
    expect(listening).toMatchObject({ evidence: null, complete: true, module: "Shared", outdated: false });
    expect(await candidate("listening_part", f.parts[1])).toMatchObject({ complete: false });
    await evidence(listening, ["audio", "key", "transcript"]);
    // Reviewed, but kept for practice, like the Cambridge 19 recordings.
    const kept = await candidate("listening_paper", f.listening[1]);
    await evidence(kept, ["key"], { recommended: false });
    const listed = async () => (await readiness()).counts.find((x: { kind: string }) => x.kind === "listening_paper");
    expect(await listed()).toMatchObject({ approved: 0, proposed: 1, practice: f.listening.length - 1 });
    expect((await mode("listening")).reason).toBe(`1 complete Listening paper is waiting for approval, and ${f.listening.length - 1} more ${f.listening.length === 2 ? "is" : "are"} for practice only. None can be used under test conditions yet.`);
    await evidence(t1, ["academic", "text", "visual"]);
    await evidence(t2, ["academic", "text", "visual"], { digest: "0".repeat(64) }); // verified before a correction
    await evidence(bare, ["academic"]);
    const before = await q("select count(*)::int n from exam_certifications where revoked is null");
    const p = await call("GET", "/exams/proposal");
    expect(p.items.map((i: { entity: string }) => i.entity).sort()).toEqual([listening.entity, t1.entity].sort());
    expect(p.changed).toBe(1);
    expect(p.items[0].evidence).toMatchObject({ edition: "Synthetic edition", limitations: ["Made up for a test"], manifest: "test-manifest" });
    expect(p.opens.find((m: { kind: string }) => m.kind === "listening")).toMatchObject({ now: false, after: true });
    expect(p.opens.find((m: { kind: string }) => m.kind === "writing")).toMatchObject({ now: false, after: false });
    expect(await mode("listening")).toMatchObject({ available: false }); // looking approves nothing
    expect((await candidate("writing_task", t1.entity, "verified"))?.certified).toBeNull();
    expect(await candidate("writing_task", bare.entity, "verified")).toBeUndefined();
    expect(await candidate("writing_task", t2.entity)).toMatchObject({ outdated: true, missing: expect.arrayContaining([expect.any(String)]) });

    const pick = (...c: { kind: string; entity: string; digest: string }[]) => c.map(({ kind, entity, digest }) => ({ kind, entity, digest }));
    const send = (items: unknown[], status: number, count = items.length) => call("POST", "/exams/approvals/batch", { items, count, note: "Approve the test set" }, status);
    await call("POST", "/exams/approvals/batch", { items: pick(t1), count: 1, note: "x y" }, 401, "");
    await send(pick(listening, t1), 422, 3); // not the number that was shown
    await send(pick(listening, listening), 422);
    await send(pick(listening, bare), 409); // incomplete evidence
    await send(pick(listening, t2), 409); // evidence for an older revision
    await send(pick(listening, { ...t1, digest: "1".repeat(64) }), 409);
    expect(await q("select count(*)::int n from exam_certifications where revoked is null")).toEqual(before); // all or nothing

    expect(await send(pick(listening, t1), 200)).toEqual({ approved: 2 });
    await send(pick(listening, t1), 409);
    expect(await mode("listening")).toMatchObject({ available: true });
    for (const c of (await readiness()).counts) expect(c.approved + c.synthetic + c.proposed + c.practice + c.withheld, c.kind).toBe(c.total);
    expect(await listed()).toMatchObject({ approved: 1, proposed: 0, practice: f.listening.length - 1 });
    expect(await q("select kind, basis, approved_by, evidence->>'manifest' manifest, digest from exam_certifications where entity=$1", [listening.entity])).toEqual([{ kind: "listening_paper", basis: "editorial", approved_by: "p8-owner", manifest: "test-manifest", digest: listening.digest }]);
    const [log] = await q("select summary from admin_audit where action='exam.approve_batch' and outcome='success'");
    expect(log.summary).toMatchObject({ total: 2, items: { listening_paper: [`${listening.entity}@${listening.digest.slice(0, 12)}`] } });

    // A replaced transcript ends the approval and the evidence alike.
    await q("begin; set local session_replication_role=replica; update sections set transcript=transcript||' changed' where coalesce(test_id,id)='" + listening.entity + "'; commit");
    const changed = await candidate("listening_paper", listening.entity);
    expect(changed).toMatchObject({ certified: null, outdated: true });
    await send(pick(changed), 409);
    const now = await readiness();
    expect(now.counts.find((x: { kind: string }) => x.kind === "listening_paper").approved).toBe(0);
    expect(now.stale.map((x: { entity: string }) => x.entity)).toContain(listening.entity);
  });

  it("reports attempts and failures without any learner answers", async () => {
    await q("insert into exam_generation_failures(owner,kind,tier,v,reasons) values('p8-learner','full','exam',$1,$2)", [f.v, JSON.stringify([{ text: "No approved Listening test." }])]);
    const a = await call("GET", "/exams/activity");
    expect(a.failures[0]).toMatchObject({ kind: "full", n: 1 });
    expect(a.recent).toEqual([]);
    expect(JSON.stringify(a)).not.toMatch(/payload|answers/);
  });
});
