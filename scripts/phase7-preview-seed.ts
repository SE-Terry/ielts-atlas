/**
 * Seeds synthetic learners into the isolated Phase 7 development database through the real API.
 * Refuses anything but the Phase 7 container. The generated password is written only to a
 * mode-600 file outside the repository and is never printed.
 *
 *   node --env-file=.env.phase7-dev --import tsx scripts/phase7-preview-seed.ts
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";

const db = new URL(String(process.env.DATABASE_URL));
if (db.host !== "127.0.0.1:55491" || db.username !== "atlas_p7" || !["/atlas_p7_dev", "/atlas_p7_rc"].includes(db.pathname)) throw new Error("Phase 7 development or release-candidate database only");
const api = `http://127.0.0.1:${process.env.API_PORT}`;
const origin = String(process.env.AUTH_BASE_URL);
if (!/^http:\/\/127\.0\.0\.1:37\d\d$/.test(origin)) throw new Error("Phase 7 loopback preview only");
const pool = new Pool({ connectionString: db.href });
const password = randomBytes(18).toString("base64url");

async function session(name: string) {
  const email = `${name}@example.test`;
  let cookie = "";
  for (const action of ["sign-up", "sign-in"]) {
    const r = await fetch(`${api}/api/auth/${action}/email`, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ name: name.replace("p7-", "Preview "), email, password }) });
    if (!r.ok && !(action === "sign-up" && r.status === 422)) throw new Error(`${action} ${name}: ${r.status}`);
    cookie = String(r.headers.get("set-cookie")).split(";")[0];
  }
  return { email, call: async (path: string, body?: unknown, method = body ? "POST" : "GET") => {
    const r = await fetch(`${api}/api/v1/${path}`, { method, headers: { origin, cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const json = await r.json().catch(() => null);
    if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(json).slice(0, 120)}`);
    return json;
  } };
}

/** Complete a Reading or Listening section, answering a chosen question type wrongly. */
async function practise(call: (p: string, b?: unknown, m?: string) => Promise<any>, skill: "reading" | "listening", section: string, wrong: RegExp) {
  const p = await call("practice", { skill, selection: [{ id: section }] });
  const { rows } = await pool.query(
    `select i.id, i.answer, b.kind from sections s join blocks b on b.v=s.v and b.section_id=s.id join items i on i.v=b.v and i.group_id=b.id
     where s.id=$1 and s.v=(select v from publication)`,
    [section],
  );
  const answers = Object.fromEntries(rows.map((r) => [r.id, { kind: "text", value: wrong.test(String(r.kind)) ? "zzz" : String(r.answer || "zzz").split("|")[0].slice(0, 200) || "zzz" }]));
  await call(`practice/${p.id}/submit`, { kind: "objective", answers });
}

const { rows: reading } = await pool.query(`
  select s.id from sections s where s.v=(select v from publication) and s.passage is not null and s.audio is null and s.test_id is null and s.area='Academic Reading'
    and not exists(select from blocks b where b.v=s.v and b.section_id=s.id and not b.ready)
    and exists(select from blocks b where b.v=s.v and b.section_id=s.id and b.kind ilike '%match%') order by s.id limit 3`);
const { rows: listening } = await pool.query(`
  select s.id from sections s where s.v=(select v from publication) and s.audio is not null
    and not exists(select from blocks b where b.v=s.v and b.section_id=s.id and not b.ready) order by s.id limit 2`);
const { rows: words } = await pool.query("select id from vocabulary where v=(select v from publication) order by id limit 30");
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

const learners: string[] = [];
{
  const s = await session("p7-new");
  learners.push(s.email);
}
{
  const s = await session("p7-foundation");
  await s.call("me/preferences", { timezone: "Asia/Ho_Chi_Minh" }, "PUT");
  await s.call("learning/profile", { objective: "exam", module: "Academic", target: 5, level: "starting", examPlan: "flexible", days: [1, 2, 3, 4, 5], minutes: 30, style: "textbook", emphasis: "vocabulary", onboarding: { status: "completed", step: 5 } }, "PUT");
  for (const w of words.slice(0, 20)) await s.call(`vocabulary/${w.id}/learn`, {});
  await s.call("learning/plan", {});
  learners.push(s.email);
}
{
  const s = await session("p7-experienced");
  await s.call("me/preferences", { timezone: "Asia/Ho_Chi_Minh" }, "PUT");
  await s.call("learning/profile", { objective: "exam", module: "Academic", target: 7, exam: day(45), examPlan: "booked", level: "confident", days: [1, 2, 3, 4, 5, 6], minutes: 60, focus: ["writing"], style: "mixed", emphasis: "focus", onboarding: { status: "completed", step: 5 } }, "PUT");
  for (const r of reading) await practise(s.call, "reading", r.id, /match/i);
  for (const r of listening) await practise(s.call, "listening", r.id, /^$/);
  for (const w of words.slice(0, 30)) await s.call(`vocabulary/${w.id}/learn`, {});
  await s.call("learning/plan", {});
  learners.push(s.email);
}

const dir = join(homedir(), ".config", "ielts-atlas-phase7");
mkdirSync(dir, { recursive: true, mode: 0o700 });
writeFileSync(join(dir, "preview-credentials.txt"), `# Synthetic Phase 7 preview learners (http://127.0.0.1:3700). Not real accounts.\n${learners.map((e) => `${e}\t${password}`).join("\n")}\n`, { mode: 0o600 });
console.log(`Seeded ${learners.length} synthetic learners: ${learners.join(", ")}. Credentials: ${join(dir, "preview-credentials.txt")}`);
await pool.end();
