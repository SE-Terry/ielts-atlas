/**
 * Sign-up with the owner's approval, from the public form to the first study page: the learner API and the admin API on
 * the seeded admin test database (lane `admin` of scripts/release-tests.sh). Synthetic people only.
 */
import { readFileSync } from "node:fs";
import type { Server } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { adminTestTarget } from "../../../packages/database/admin-test-target";

const testDb = adminTestTarget(process.env.DATABASE_URL).pathname.slice(1);
const { env, pool, rows, sql } = await import("../../../packages/database");
const { adminApp } = await import("../src/admin/server");
const { adminEnv } = await import("../src/admin/env");
const { application } = await import("../src/app");
const { MAX_WAITING } = await import("../src/sign-up");

type Account = { email: string; password: string };
const creds: Record<"owner" | "learner", Account> = JSON.parse(readFileSync(join(homedir(), ".config/ielts-atlas-admin", `${testDb}-credentials.json`), "utf8"));
const ORIGIN = env.ALLOWED_ORIGINS[0];
let site: INestApplication, portal: Server, siteUrl = "", portalUrl = "", cookie = "";

const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(url, { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, ...headers }, body: JSON.stringify(body) });
const ask = (body: unknown, headers = {}) => post(`${siteUrl}/api/auth/sign-up/request`, body, headers);
let visitor = 0; // each sign-in from its own address: Better Auth counts attempts per client
const signIn = (a: Account) => post(`${siteUrl}/api/auth/sign-in/email`, { email: a.email, password: a.password }, { "x-atlas-client-ip": `198.51.100.${++visitor}` });
const admin = async (method: string, path: string, body?: unknown) => {
  const r = await fetch(`${portalUrl}/api/admin${path}`, {
    method,
    headers: { cookie, origin: adminEnv.ADMIN_ORIGIN, "x-atlas-admin": "1", "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, json: await r.json() };
};
const person = () => ({ name: "New Person", email: `ask-${crypto.randomUUID()}@atlas.test`, password: `made-up ${crypto.randomUUID()}` });
const stored = async (email: string) =>
  (await rows<{ id: string; name: string; role: string; status: string; sessions: number }>(sql`select id,name,role,status,(select count(*)::int from session where "userId"=u.id) sessions from "user" u where email=${email}`))[0];

beforeAll(async () => {
  site = await application();
  await site.listen(0, "127.0.0.1");
  siteUrl = await site.getUrl();
  portal = adminApp().listen(0, "127.0.0.1");
  await new Promise((r) => portal.once("listening", r));
  const at = portal.address();
  portalUrl = `http://127.0.0.1:${typeof at === "object" && at ? at.port : 0}`;
  const r = await post(`${portalUrl}/api/admin/auth/sign-in/email`, creds.owner, { origin: adminEnv.ADMIN_ORIGIN });
  expect(r.status).toBe(200);
  cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
});
beforeEach(() => rows(sql`delete from "user" where status='pending'`));
afterAll(async () => {
  await rows(sql`delete from "user" where email like 'ask-%@atlas.test'`);
  await site?.close();
  portal?.close();
  await pool.end();
});

it("a request waits, cannot sign in, and gets in with its own password once the owner approves it", async () => {
  const p = person();
  const asked = await ask({ ...p, name: "  New Person ", email: p.email.toUpperCase() });
  expect([asked.status, await asked.json()]).toEqual([200, { ok: true }]);
  expect(asked.headers.getSetCookie()).toEqual([]);
  const user = await stored(p.email);
  expect(user).toMatchObject({ name: "New Person", role: "learner", status: "pending", sessions: 0 });
  const [{ password }] = await rows<{ password: string }>(sql`select password from account where "userId"=${user.id}`);
  expect(password).not.toContain(p.password);

  const early = await signIn(p);
  expect(early.status).toBe(403);
  expect(await early.json()).toMatchObject({ code: "ACCOUNT_PENDING", message: expect.stringContaining("waiting for approval") });
  expect(early.headers.getSetCookie().join()).not.toMatch(/session_token=[^;]/);
  expect((await stored(p.email)).sessions).toBe(0);

  // Nor in the portal, where the attempt is written down.
  expect((await post(`${portalUrl}/api/admin/auth/sign-in/email`, { email: p.email, password: p.password }, { origin: adminEnv.ADMIN_ORIGIN })).status).toBe(403);
  expect(await rows(sql`select outcome from admin_audit where actor_label=${p.email} and action='admin.sign_in'`)).toEqual([{ outcome: "denied" }]);

  const waiting = (await admin("GET", "/users?status=pending")).json;
  expect(waiting).toEqual([expect.objectContaining({ id: user.id, name: "New Person", email: p.email, status: "pending" })]);
  expect((await admin("GET", "/overview")).json.users.waiting).toBe(1);

  expect((await admin("POST", `/users/${user.id}/approve`, {})).status).toBe(200);
  const first = await signIn(p);
  expect(first.status).toBe(200);
  const mine = first.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const me = await fetch(`${siteUrl}/api/v1/me`, { headers: { cookie: mine } });
  expect([me.status, (await me.json()).name]).toEqual([200, "New Person"]);
  expect((await admin("POST", `/users/${user.id}/approve`, {})).status).toBe(409);
  const log = await rows(sql`select action,outcome,actor_label from admin_audit where target_id=${user.id}`);
  expect(log).toEqual([{ action: "user.approve", outcome: "success", actor_label: creds.owner.email }]);
});

it("says the same for a new address, a waiting one and one that has an account, and changes neither of those", async () => {
  const p = person();
  const answers = [await ask(p), await ask({ ...p, name: "Somebody else", password: "another password" }), await ask({ ...p, email: creds.learner.email })];
  for (const r of answers) expect([r.status, await r.json()]).toEqual([200, { ok: true }]);
  expect(await stored(p.email)).toMatchObject({ name: "New Person", status: "pending" });
  expect(await stored(creds.learner.email)).toMatchObject({ role: "learner", status: "active" });
  // Whoever asks again for an address must not end up with the password of the account that is approved.
  const { id } = await stored(p.email);
  await admin("POST", `/users/${id}/approve`, {});
  expect((await signIn({ ...p, password: "another password" })).status).toBe(401);
  expect((await signIn(p)).status).toBe(200);
  expect((await signIn(creds.learner)).status).toBe(200);
});

it("only the right password learns that an account is waiting or switched off", async () => {
  const p = person();
  await ask(p);
  const { id } = await stored(p.email);
  const wrong = { ...p, password: "not the password" };
  const unknown = await (await signIn(person())).json();
  const waiting = await signIn(wrong);
  expect([waiting.status, await waiting.json()]).toEqual([401, unknown]);
  await admin("POST", `/users/${id}/approve`, {});
  await admin("POST", `/users/${id}/status`, { status: "disabled" });
  const off = await signIn(wrong);
  expect([off.status, await off.json()]).toEqual([401, unknown]);
  const right = await signIn(p);
  expect([right.status, (await right.json()).code]).toEqual([403, "ACCOUNT_INACTIVE"]);
});

it("a declined request leaves nothing behind but the entry in the audit log, and the person may ask again", async () => {
  const p = person();
  await ask(p);
  const { id } = await stored(p.email);
  expect((await admin("POST", `/users/${id}/decline`, {})).status).toBe(200);
  expect(await rows(sql`select 1 from "user" where id=${id} union all select 1 from account where "userId"=${id}`)).toEqual([]);
  expect((await signIn(p)).status).toBe(401);
  expect((await admin("POST", `/users/${id}/decline`, {})).status).toBe(409);
  expect((await admin("POST", `/users/${id}/approve`, {})).status).toBe(409);
  const [entry] = await rows<{ action: string; summary: { email: string } }>(sql`select action,summary from admin_audit where target_id=${id}`);
  expect(entry).toMatchObject({ action: "user.decline", summary: { email: p.email } });
  expect((await ask(p)).status).toBe(200);
  expect(await stored(p.email)).toMatchObject({ status: "pending" });
});

it("approve and decline touch only requests, and a request changes in no other way", async () => {
  const learner = await stored(creds.learner.email);
  for (const action of ["approve", "decline"]) expect((await admin("POST", `/users/${learner.id}/${action}`, {})).status).toBe(409);
  expect(await stored(creds.learner.email)).toMatchObject({ status: "active" });
  const p = person();
  await ask(p);
  const { id } = await stored(p.email);
  for (const status of ["active", "disabled", "archived"]) expect((await admin("POST", `/users/${id}/status`, { status })).status, status).toBe(409);
  expect((await admin("POST", `/users/${id}/status`, { status: "pending" })).status).toBe(400);
  expect((await admin("PATCH", `/users/${id}`, { role: "owner" })).status).toBe(409);
  expect((await admin("PATCH", `/users/${id}`, { name: "Corrected Name" })).status).toBe(200);
  expect(await stored(p.email)).toMatchObject({ name: "Corrected Name", role: "learner", status: "pending" });
  // The database holds the same line by itself.
  await expect(rows(sql`update "user" set role='owner' where id=${id}`)).rejects.toThrow();
  await expect(rows(sql`insert into session(id,token,"userId","expiresAt","createdAt","updatedAt") values(${crypto.randomUUID()},${crypto.randomUUID()},${id},now()+interval '1 day',now(),now())`)).rejects.toThrow();
});

it("takes exactly a name, an address and a password, from this site only", async () => {
  const p = person();
  for (const bad of [
    {}, { ...p, name: " " }, { ...p, name: "x".repeat(101) }, { ...p, name: "New\u202ePerson" }, { ...p, name: "New\nPerson" }, { ...p, email: "nobody" },
    { ...p, password: "123456789" }, { ...p, password: "x".repeat(129) }, { ...p, role: "owner" }, { ...p, status: "active" },
  ]) expect((await ask(bad)).status, JSON.stringify(bad).slice(0, 60)).toBe(400);
  expect((await ask(p, { origin: "https://evil.example" })).status).toBe(403);
  expect((await ask(p, { "content-type": "text/plain" })).status).toBe(400);
  expect(await stored(p.email)).toBeUndefined();
  // Better Auth's own registration, which makes an account that is active at once, stays closed.
  expect((await post(`${siteUrl}/api/auth/sign-up/email`, p)).status).toBe(400);
  expect(await stored(p.email)).toBeUndefined();
});

it("the list of requests has an end, also when many arrive together, and a full list tells nothing about an address", async () => {
  const answers = await Promise.all(Array.from({ length: MAX_WAITING + 3 }, () => ask(person())));
  expect(answers.filter((r) => r.status === 200)).toHaveLength(MAX_WAITING);
  expect((await admin("GET", "/users?status=pending")).json).toHaveLength(MAX_WAITING);
  const bodies = await Promise.all([ask(person()), ask({ ...person(), email: creds.learner.email })].map(async (r) => [(await r).status, await (await r).json()]));
  expect(bodies[0]).toEqual([429, expect.objectContaining({ code: "SIGN_UP_FULL" })]);
  expect(bodies[1]).toEqual(bodies[0]);
}, 60_000);

it("can be closed on the server", async () => {
  env.SIGNUP_REQUESTS = "false";
  try {
    const p = person(), r = await ask(p);
    expect([r.status, (await r.json()).code]).toEqual([403, "SIGN_UP_CLOSED"]);
    expect(await stored(p.email)).toBeUndefined();
  } finally {
    env.SIGNUP_REQUESTS = "true";
  }
});
