import { testTarget } from "../../../packages/database/test-target";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { afterAll, beforeAll, expect, it } from "vitest";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { mkdirSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { INestApplication } from "@nestjs/common";
import type { Practice, Prompt } from "../../../packages/contracts";
const url = testTarget(process.env.DATABASE_URL);
const admin = new Pool({ connectionString: url.href });
const database = `atlas_test_${randomUUID().replaceAll("-", "")}`;
url.pathname = `/${database}`;
process.env.DATABASE_URL = url.href;
process.env.ALLOW_SIGNUP = "true";
// AI routes are on for these tests; no provider is ever called by the API itself.
process.env.AI_ENABLED = "true";
process.env.LOCAL_AI_ENABLED = "true";
// Never real models in tests: scripted providers (allowed only against atlas_test_* databases).
process.env.AI_TEST_PROVIDERS = "scripted";
process.env.AI_USER_MAX_PENDING_ASSESSMENTS = "2";
process.env.SPEAKING_AUDIO_ENABLED = "true";
process.env.AI_WRITING_ENABLED = "true";
process.env.AI_SPEAKING_ENABLED = "true";
process.env.GEMINI_AUDIO_ENABLED = "true";
process.env.AI_TUTOR_ENABLED = "true";
process.env.AI_VOCABULARY_ENRICHMENT_ENABLED = "true";
// Everyone has AI here, as in production; one test narrows it to check server-side enforcement.
process.env.AI_BETA_USERS = "*";
process.env.AI_STORAGE_PATH = mkdtempSync(join(tmpdir(), "atlas-test-storage-"));
let app: INestApplication, base: string, cookie: string, other: string;
let catalog: typeof import("../../../packages/dataset-importer");
let store: typeof import("../../../packages/database");
let data: ReturnType<typeof catalog.stage>;
const latency: Record<string, number[]> = {};
const origin = String(process.env.AUTH_BASE_URL);
const password = randomUUID();
async function login(name: string) {
  const email = `${name}@example.test`;
  let token = "";
  for (const action of ["sign-up", "sign-in"]) {
    const r = await fetch(`${base}/api/auth/${action}/email`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ name, email, password }),
    });
    expect(r.status, await r.clone().text()).toBe(200);
    token = String(r.headers.get("set-cookie")).split(";")[0];
  }
  return token;
}
async function call(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
  status = 200,
  session = cookie,
) {
  const start = performance.now();
  const r = await fetch(`${base}/api/v1/${path}`, {
    method,
    headers: { origin, cookie: session, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await r.json();
  expect(r.status, `${path} ${JSON.stringify(json).slice(0, 80)}`).toBe(status);
  const samples = latency[path] ?? [];
  samples.push(performance.now() - start);
  latency[path] = samples;
  return json;
}
beforeAll(async () => {
  await admin.query(`create database ${database}`);
  store = await import("../../../packages/database");
  expect((await store.pool.query("select current_database() db")).rows[0].db).toBe(database);
  await (await import("../../../packages/database/migrate")).migrate();
  catalog = await import("../../../packages/dataset-importer");
  data = catalog.stage();
  await catalog.publish(data);
  app = await (await import("../src/app")).application();
  await app.listen(0, "127.0.0.1");
  base = await app.getUrl();
  cookie = await login("alice");
  other = await login("bob");
}, 90000);
afterAll(async () => {
  // Background work (tutor answers, worker heartbeats) can still hold idle connections when the
  // throwaway database is dropped; their "terminating connection" errors are expected here.
  store?.pool.on("error", () => {});
  await app?.close();
  await store?.pool.end();
  await admin.query(`drop database if exists ${database}`);
  await admin.end();
}, 30000);
it("rejects incompatible schemas and checks the live OpenAPI surface", async () => {
  await expect(catalog.publish({ ...data, manifest: { ...data.manifest, schema: 999 } })).rejects.toThrow();
  const spec = await (await fetch(`${base}/docs-json`)).json();
  expect(JSON.stringify(spec)).not.toContain("#/$defs/");
  expect(
    spec.paths["/api/v1/practice/{id}/submit"].post.requestBody.content["application/json"].schema,
  ).toBeTruthy();
  expect(await call("supplements")).toHaveLength(
    data.tables.documents.filter((d) => ["supplementary", "grammar and writing"].includes(d.category)).length,
  );
  const [topic] = await call("speaking/topics");
  await call("bookmarks", { id: topic.id });
  await call(`bookmarks/${topic.id}`, undefined, "DELETE");
});
it("protects catalog and import boundary, publishes real filters and stable pages", async () => {
  await call("catalog/overview", undefined, "GET", 401, "");
  await call("admin/import", {}, "POST", 404);
  const overview = await call("catalog/overview");
  expect(overview.entities).toEqual(data.manifest.counts);
  for (const key of [
    "catalog/sources",
    "catalog/coverage",
    "catalog/themes",
    "catalog/question-types",
    "catalog/modules",
    "catalog/skills",
    "speaking/topics",
    "assessment/resources",
    "assessment/exemplars",
    "phrases",
    "vocabulary/topics",
    "vocabulary/levels",
    "dictionary/search?q=test",
  ])
    expect((await call(key)).length).toBeGreaterThan(0);
  await call("writing/questions?limit=500", undefined, "GET", 400);
  const path = "writing/questions?module=Academic&task=2&ready=true";
  const list: Prompt[] = await call(path);
  expect(list.every((x) => x.ready && x.module === "Academic" && x.part === 2)).toBe(true);
  expect((await call(`${path}&offset=1`))[0].id).toEqual(list[1].id);
  const theme = list.find((x) => x.themes.length)?.themes[0];
  expect((await call(`writing/questions?theme=${encodeURIComponent(String(theme))}`))[0].themes).toContain(
    theme,
  );
  const [sample] = await call("writing/questions?samples=true");
  expect((await call(`writing/questions/${sample.id}/sample-answers`)).length).toBeGreaterThan(0);
  await call(`writing/questions/${sample.id}`);
  const [res] = await call("assessment/resources");
  await call(`assessment/resources/${res.id}`);
});
it("never shows a learner a question that is not ready", async () => {
  const { rows: hidden } = await store.pool.query<{ id: string; skill: string }>(
    "select p.id,p.skill from prompts p where p.v=(select v from publication) and not p.ready order by p.skill,p.id",
  );
  // The dataset always has some; without them this test would prove nothing.
  expect(new Set(hidden.map((x) => x.skill))).toEqual(new Set(["speaking", "writing"]));
  const { rows: [counts] } = await store.pool.query(
    `select count(distinct (area,canonical_id))::int questions, sum(cardinality(questions)+(cue is not null)::int)::int individual
     from prompts where v=(select v from publication) and ready`,
  );
  for (const skill of ["writing", "speaking"]) {
    const seen: string[] = [];
    for (const flag of ["", "&ready=false"])
      for (let offset = 0; ; offset += 100) {
        const page: Prompt[] = await call(`${skill}/questions?limit=100&offset=${offset}${flag}`);
        expect(page.every((x) => x.ready)).toBe(true);
        seen.push(...page.map((x) => x.id));
        if (page.length < 100) break;
      }
    const ids = hidden.filter((x) => x.skill === skill).map((x) => x.id);
    expect(seen.filter((x) => ids.includes(x))).toEqual([]);
    // Neither a direct link, its sample answers nor a new bookmark reveals it.
    await call(`${skill}/questions/${ids[0]}`, undefined, "GET", 404);
    await call("bookmarks", { id: ids[0] }, "POST", 404);
  }
  const writing = hidden.find((x) => x.skill === "writing");
  expect(await call(`writing/questions/${writing?.id}/sample-answers`)).toEqual([]);
  // The counts describe what a learner can practise and do not hint at the rest.
  const coverage: { unit: string; total: number; ready: number }[] = await call("catalog/coverage");
  expect(coverage.every((r) => r.total === r.ready)).toBe(true);
  expect(coverage.filter((r) => r.unit === "canonical prompts").reduce((n, r) => n + r.total, 0)).toBe(counts.questions);
  expect((await call("catalog/overview")).individual_questions).toBe(counts.individual);
});
it("supports real cards, candidate isolation and review conflicts", async () => {
  await call("me/preferences", { target: 7, dailyGoal: 15 }, "PUT");
  expect((await call("me")).preferences.target).toBe(7);
  const [candidate] = await call("vocabulary?status=multiple_candidates&level=B2");
  expect(candidate.level).toBe("B2");
  const senses = await call(`vocabulary/${candidate.id}/senses`);
  expect(senses.length).toBeGreaterThan(1);
  expect(senses.some((s: { confirmed: boolean }) => s.confirmed)).toBe(false);
  await call(`vocabulary/${candidate.id}/learn`, { sense: senses[0].id }, "POST", 404);
  const [unmatched] = await call("vocabulary?status=unmatched");
  expect(await call(`vocabulary/${unmatched.id}/senses`)).toEqual([]);
  const [entry] = await call("vocabulary?status=exact_match");
  expect((await call(`vocabulary/${entry.id}/senses`))[0].confirmed).toBe(true);
  await call(`vocabulary/${entry.id}`);
  const usage = await call(`vocabulary/${entry.id}/usage`);
  for (const q of usage.questions) for (const w of q.words) expect(q.sentence).toContain(w);
  expect(usage.meanings.map((m: { id: string }) => m.id)).not.toContain(entry.id);
  await call(`vocabulary/${entry.id}/learn`, { sense: entry.sense_id });
  expect(await call("vocabulary/reviews/due")).toHaveLength(1);
  const path = `vocabulary/${entry.id}/review`;
  const card = await call(path, { grade: 3, expectedReviews: 0 });
  expect(card.state.reps).toBe(1);
  await call(path, { grade: 3, expectedReviews: 0 }, "POST", 409);
  expect(await call("vocabulary/reviews/history")).toHaveLength(1);
  expect(await call("vocabulary/reviews/history", undefined, "GET", 200, other)).toHaveLength(0);
});
it("keeps drafts private, finalizes once and preserves sessions across revisions", async () => {
  const [w] = await call("writing/questions?ready=true");
  await call("bookmarks", { id: w.id });
  await call("bookmarks", { id: w.id });
  const s: Practice = await call("practice", { skill: "writing", selection: [{ id: w.id }] });
  const path = `practice/${s.id}`;
  await call(path, undefined, "GET", 404, other);
  const answer = { kind: "written", responses: ["My test response"] };
  await call(`${path}/draft`, answer, "PUT");
  await call(`${path}/submit`, answer, "POST", 404, other);
  const result = await call(`${path}/submit`, answer);
  expect(result.words).toBe(3);
  expect(result.evaluation).toBe("unassessed");
  await call(`${path}/submit`, answer, "POST", 409);
  expect((await catalog.publish(data)).reused).toBe(true);
  const modified = structuredClone(data);
  modified.v = "test-update";
  const body = (await call(path)).content[0].body;
  for (const row of modified.tables.canonical) if (row.body === body) row.body = "Changed in isolated test";
  await catalog.publish(modified);
  expect((await call(path)).content[0].body).toBe(body);
  expect((await call(`writing/questions/${w.id}`)).body).not.toBe(body);
  expect(await call("bookmarks")).toHaveLength(1);
  expect(await call("bookmarks", undefined, "GET", 200, other)).toHaveLength(0);
  expect((await call("progress/vocabulary")).reviews).toBe(1);
  const broken = { ...modified, v: "broken" };
  broken.tables.prompts[0].source = "missing";
  await expect(catalog.publish(broken)).rejects.toThrow();
  expect((await call("catalog/overview")).version).toBe(modified.v);
  await catalog.publish(data);
  const [speaker] = await call("speaking/questions?part=1&ready=true");
  const talk = await call("practice", { skill: "speaking", selection: [{ id: speaker.id }] });
  await call(`practice/${talk.id}/submit`, answer);
  expect(await call("progress/skills")).toHaveLength(2);
}, 60000);
it("protects objective answers, serves authorized pages and byte ranges", async () => {
  for (const skill of ["listening", "reading"]) {
    const path = skill === "listening" ? "listening/exercises" : "reading/tests";
    const choices = await call(path);
    const item = skill === "listening" ? choices.find((x: { page: number }) => x.page === 11) : choices[0];
    const detail = await call(`${path}/${item.id}`);
    const s = await call("practice", { skill, selection: [{ id: item.id }] });
    const active = await call(`practice/${s.id}`);
    expect(JSON.stringify(active)).not.toMatch(/"(answer|transcript|key_text|explanation)":/);
    const first = active.content[0];
    const position = first.groups[0].items[0];
    const key = data.tables.items.find((x) => x.id === position.id);
    const input = {
      kind: "objective",
      answers: { [position.id]: { kind: "text", value: skill === "listening" ? "language" : key?.answer } },
    };
    const result = await call(`practice/${s.id}/submit`, input);
    expect(result.result.raw).toBe(1);
    expect(result.result.maximum).toBe(skill === "listening" ? first.groups[0].items.length : 40);
    const url = `${base}/api/v1/assets/${first.asset}/content`;
    const image = await fetch(`${url}?page=${first.page}`, { headers: { cookie } });
    expect(image.headers.get("content-type")).toContain("image/png");
    expect((await image.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    expect((await fetch(url, { headers: { cookie } })).status).toBe(404);
    if (skill === "listening") {
      expect(result.result.transcripts).toHaveLength(1);
      const audio = await fetch(`${base}/api/v1/assets/${detail.audio}/content`, {
        headers: { cookie, range: "bytes=5-12" },
      });
      expect(audio.status).toBe(206);
      expect((await audio.arrayBuffer()).byteLength).toBe(8);
    }
  }
  // A PDF that learners may open whole is also drawn page by page, for the Library's viewer.
  const [guide] = await call("supplements?limit=1");
  const whole = await call(`assets/${guide.asset}`);
  expect(whole).toMatchObject({ delivery: "file", mime: "application/pdf" });
  expect(whole.pages.length).toBeGreaterThan(1);
  expect(whole.pages).toEqual(whole.pages.map((_: number, i: number) => i + 1));
  const drawn = (page: string) => fetch(`${base}/api/v1/assets/${guide.asset}/content${page}`, { headers: { cookie } });
  const last = await drawn(`?page=${whole.pages.length}`);
  expect([last.status, last.headers.get("content-type")]).toEqual([200, "image/png"]);
  expect((await last.arrayBuffer()).byteLength).toBeGreaterThan(1000);
  expect((await drawn(`?page=${whole.pages.length + 1}`)).status).toBe(404);
  expect((await drawn("")).headers.get("content-type")).toContain("application/pdf");
  expect((await fetch(`${base}/api/v1/assets/${guide.asset}/content?page=1`)).status).toBe(401);
  await call("assets/missing", undefined, "GET", 404);
  await call("assets/..%2Fsecret", undefined, "GET", 400);
  const blocked = data.tables.assets.find((x) => x.delivery === "blocked");
  await call(`assets/${blocked?.id}`, undefined, "GET", 404);
}, 20000);
it("provisions through the local operator CLI and revokes login on logout", async () => {
  const email = "operator-test@example.test";
  // Not spawnSync: this process is also the server. Blocked for longer than its keep-alive timeout
  // (5 s, easily reached on a busy machine), it would close the connection the next request reuses.
  const cli = spawn(process.execPath, ["--import", "tsx", "packages/database/provision.ts", email, "Local"], {
    env: { ...process.env, DATABASE_URL: url.href, ALLOW_SIGNUP: "false" }, stdio: ["pipe", "ignore", "inherit"],
  });
  cli.stdin.end(password);
  expect((await once(cli, "exit"))[0]).toBe(0);
  const request = await fetch(`${base}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  expect(request.status).toBe(200);
  const session = String(request.headers.get("set-cookie")).split(";")[0];
  expect((await call("me", undefined, "GET", 200, session)).email).toBe(email);
  const out = await fetch(`${base}/api/auth/sign-out`, {
    method: "POST",
    headers: { origin, cookie: session, "content-type": "application/json" },
    body: "{}",
  });
  expect(out.status).toBe(200);
  await call("me", undefined, "GET", 401, session);
}, 20000);
it("measures authenticated local requests", async () => {
  const stats: Record<string, number> = {};
  for (const path of [
    "catalog/overview",
    "writing/questions?ready=true",
    "vocabulary?prefix=ab",
    "listening/exercises",
    "progress/skills",
  ]) {
    for (let i = 0; i < 11; i++) await call(path);
    stats[path] = Number(
      latency[path]
        .slice(-11)
        .sort((a, b) => a - b)[5]
        .toFixed(2),
    );
  }
  mkdirSync("reports", { recursive: true });
  writeFileSync("reports/phase3-latency.json", JSON.stringify(stats, null, 2));
});
it("isolates every kind of learner data between accounts", async () => {
  // Alice's writing draft, speaking submission, card, review, bookmark and preferences.
  const [w] = await call("writing/questions?ready=true&limit=1&offset=3");
  const draft: Practice = await call("practice", { skill: "writing", selection: [{ id: w.id }] });
  const written = { kind: "written", responses: ["Alice's private draft"] };
  await call(`practice/${draft.id}/draft`, written, "PUT");
  const [sp] = await call("speaking/questions?part=2&ready=true&limit=1");
  const talk: Practice = await call("practice", { skill: "speaking", selection: [{ id: sp.id }] });
  await call(`practice/${talk.id}/submit`, { kind: "written", responses: ["Alice's notes"] });
  const [entry] = await call("vocabulary?status=exact_match&limit=1&offset=5");
  await call(`vocabulary/${entry.id}/learn`, {});
  await call(`vocabulary/${entry.id}/review`, { grade: 3, expectedReviews: 0 });
  const mine = await call("vocabulary/own", { word: "gig economy", meaning: "Alice's private note" });
  await call("bookmarks", { id: w.id });
  await call("me/preferences", { target: 8, exam: "2027-03-01" }, "PUT");

  // Bob can neither read nor change any of it, and his lists never include it.
  for (const s of [draft, talk]) {
    await call(`practice/${s.id}`, undefined, "GET", 404, other);
    await call(`practice/${s.id}/draft`, written, "PUT", 404, other);
    await call(`practice/${s.id}/submit`, written, "POST", 404, other);
    await call(`practice/${s.id}/abandon`, {}, "POST", 404, other);
  }
  const bobHistory: Practice[] = await call("practice?limit=100", undefined, "GET", 200, other);
  expect(bobHistory.some((s) => s.id === draft.id || s.id === talk.id)).toBe(false);
  await call(`vocabulary/${entry.id}/review`, { grade: 1, expectedReviews: 1 }, "POST", 404, other);
  await call(`vocabulary/${entry.id}/suspend`, {}, "POST", 404, other);
  const bobCards = await call("vocabulary/reviews/collection?limit=100", undefined, "GET", 200, other);
  expect(bobCards.some((c: { id: string }) => c.id === entry.id || c.id === mine.id)).toBe(false);
  await call(`vocabulary/own/${mine.id}`, { word: "gig economy", meaning: "Bob's" }, "PUT", 404, other);
  await call(`vocabulary/own/${mine.id}`, {}, "DELETE", 404, other);
  for (const does of ["learn", "suspend"]) await call(`vocabulary/${mine.id}/${does}`, {}, "POST", 404, other);
  const bobReviews = await call("vocabulary/reviews/history?limit=100", undefined, "GET", 200, other);
  expect(bobReviews.some((r: { entry: string }) => r.entry === entry.id)).toBe(false);
  await call(`bookmarks/${w.id}`, undefined, "DELETE", 404, other);
  expect((await call("bookmarks?limit=100")).some((b: { id: string }) => b.id === w.id)).toBe(true);
  expect((await call("me", undefined, "GET", 200, other)).preferences.target).toBeUndefined();
  const bobSkills: { skill: string; started: number }[] = await call("progress/skills", undefined, "GET", 200, other);
  const aliceSkills: { skill: string; started: number }[] = await call("progress/skills");
  const started = (list: typeof bobSkills) => list.reduce((n, s) => n + s.started, 0);
  expect(started(aliceSkills)).toBeGreaterThan(started(bobSkills));

  // Alice's data is intact after Bob's attempts.
  expect((await call(`practice/${draft.id}`)).submission.payload.responses[0]).toBe("Alice's private draft");
  expect((await call("vocabulary/reviews/collection?limit=100")).find((c: { id: string }) => c.id === entry.id).suspended).toBe(false);
  expect((await call("vocabulary/reviews/collection?limit=100")).find((c: { id: string }) => c.id === mine.id).own.meaning).toBe("Alice's private note");
}, 60000);

it("requires a session on every learner and catalogue route", async () => {
  const spec = await (await fetch(`${base}/docs-json`)).json();
  let checked = 0;
  for (const [path, ops] of Object.entries(spec.paths as Record<string, Record<string, unknown>>)) {
    if (path === "/api/v1/health") continue;
    for (const method of Object.keys(ops)) {
      const url = `${base}${path.replace(/\{[^}]+\}/g, "x")}`;
      const r = await fetch(url, {
        method: method.toUpperCase(),
        headers: { origin, "content-type": "application/json" },
        body: method === "get" ? undefined : "{}",
      });
      expect(r.status, `${method} ${path}`).toBe(401);
      checked += 1;
    }
  }
  expect(checked).toBeGreaterThan(30);
});

it("queues AI assessments per learner with consent, idempotency, quotas and isolation", async () => {
  const essay = (n: number) => `Essay ${n}. ${"Public transport reduces congestion and pollution in large cities, so governments should fund it generously. ".repeat(4)}`;
  async function submitted(n: number) {
    const [w] = await call(`writing/questions?ready=true&module=Academic&task=2&limit=1&offset=${10 + n}`);
    const s: Practice = await call("practice", { skill: "writing", selection: [{ id: w.id }] });
    await call(`practice/${s.id}/submit`, { kind: "written", responses: [essay(n)] });
    return s.id;
  }
  // Consent rules: any mode that uses Gemini needs consent.
  await call("me/ai", { mode: "dual", cloudConsent: false }, "PUT", 400);
  const prefs = await call("me/ai", { mode: "dual", cloudConsent: true }, "PUT");
  expect(prefs).toMatchObject({ mode: "dual", cloudConsent: true });
  expect(prefs.consentVersion).toBe(prefs.currentConsentVersion);
  expect(prefs.tutorConsent).toBe(true);
  const local = await call("me/ai", undefined, "GET", 200, other);
  expect(local).toMatchObject({ mode: "local", cloudConsent: false });

  const s1 = await submitted(1);
  const a = await call("assessments", { session: s1 });
  expect(a).toMatchObject({ status: "queued", mode: "dual", skill: "writing" });
  // Idempotent: the same answer gives the same assessment.
  expect((await call("assessments", { session: s1 })).id).toBe(a.id);
  const detail = await call(`assessments/${a.id}`);
  expect(detail.response).toContain("Essay 1.");
  expect(detail.expectedMinutes).toEqual([10, 25]);
  expect(detail.events[0]).toMatchObject({ stage: "saved", status: "completed" });

  // Bob sees nothing of Alice's assessments or notifications and cannot act on them.
  for (const [path, method] of [[`assessments/${a.id}`, "GET"], [`assessments/${a.id}/reviews`, "GET"], [`assessments/${a.id}/cancel`, "POST"], [`assessments/${a.id}/retry`, "POST"]] as const)
    await call(path, method === "POST" ? {} : undefined, method, 404, other);
  expect(await call("assessments", undefined, "GET", 200, other)).toHaveLength(0);
  await store.pool.query("insert into notifications(owner, kind, title, body) select owner, 'assessment_ready', 't', 'b' from assessment_jobs where id = $1", [a.id]);
  expect(await call("notifications", undefined, "GET", 200, other)).toHaveLength(0);
  expect((await call("notifications/unread")).unread).toBe(1);
  expect((await call("notifications/unread", undefined, "GET", 200, other)).unread).toBe(0);

  // Only one more can be pending (limit 2).
  await call("assessments", { session: await submitted(2) });
  await call("assessments", { session: await submitted(3) }, "POST", 429);
  // Cancelling frees a slot; a cancelled job cannot be cancelled twice.
  await call(`assessments/${a.id}/cancel`, {});
  await call(`assessments/${a.id}/cancel`, {}, "POST", 409);
  expect((await call("assessments?open=true")).map((x: { id: string }) => x.id)).not.toContain(a.id);

  // The stored revision is immutable.
  await expect(store.pool.query("update submission_revisions set response = 'x' where id = (select revision_id from assessment_jobs where id = $1)", [a.id])).rejects.toThrow();
}, 60000);

it("stores Speaking recordings privately, validates them and isolates them per learner", async () => {
  const dir = String(process.env.AI_STORAGE_PATH);
  const make = (seconds: number, name: string) => {
    const out = join(dir, name);
    const r = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`, "-c:a", "libopus", "-b:a", "32k", "-y", out]);
    expect(r.status).toBe(0);
    return readFileSync(out);
  };
  const ok = make(3, "ok.webm");
  const short = make(1, "short.webm");
  const [sp] = await call("speaking/questions?part=1&ready=true&limit=1");
  const s: Practice = await call("practice", { skill: "speaking", selection: [{ id: sp.id }] });
  const upload = (body: Buffer, session = s.id, as = cookie, type = "audio/webm") =>
    fetch(`${base}/api/v1/recordings?session=${session}&ordinal=0`, { method: "POST", headers: { origin, cookie: as, "content-type": type }, body: new Uint8Array(body) });

  expect((await fetch(`${base}/api/v1/recordings?session=${s.id}`, { method: "POST", body: new Uint8Array(ok) })).status).toBe(401);
  const created = await upload(ok);
  expect(created.status).toBe(201);
  const rec = await created.json();
  expect(rec).toMatchObject({ mime: "audio/webm", ordinal: 0 });
  expect(rec.duration).toBeGreaterThan(2.5);
  const [{ path }] = (await store.pool.query("select path from speech_recordings where id = $1", [rec.id])).rows;
  expect(path.startsWith("recordings/")).toBe(true);
  expect(existsSync(join(dir, path))).toBe(true);

  // A text file claiming to be audio, a recording that is too short, and one that is too large.
  expect((await upload(Buffer.from("<script>alert(1)</script>".repeat(20)))).status).toBe(415);
  expect((await upload(short)).status).toBe(422);
  expect((await upload(Buffer.concat([ok, Buffer.alloc(3_100_000)]))).status).toBe(413);
  // Only the owner's own Speaking session.
  expect((await upload(ok, s.id, other)).status).toBe(404);
  const [w] = await call("writing/questions?ready=true&limit=1");
  const ws: Practice = await call("practice", { skill: "writing", selection: [{ id: w.id }] });
  expect((await upload(ok, ws.id)).status).toBe(400);

  // Streaming: owner only, with byte ranges.
  const get = (as: string, headers: Record<string, string> = {}) => fetch(`${base}/api/v1/recordings/${rec.id}`, { headers: { cookie: as, ...headers } });
  expect((await get(other)).status).toBe(404);
  expect((await fetch(`${base}/api/v1/recordings/${rec.id}`)).status).toBe(401);
  const full = await get(cookie);
  expect(full.status).toBe(200);
  expect(full.headers.get("content-type")).toBe("audio/webm");
  const part = await get(cookie, { range: "bytes=0-9" });
  expect(part.status).toBe(206);
  expect((await part.arrayBuffer()).byteLength).toBe(10);

  // Deletion: another learner cannot; the owner can, and the file is gone.
  expect((await fetch(`${base}/api/v1/recordings/${rec.id}`, { method: "DELETE", headers: { origin, cookie: other } })).status).toBe(404);
  expect((await fetch(`${base}/api/v1/recordings/${rec.id}`, { method: "DELETE", headers: { origin, cookie } })).status).toBe(200);
  expect(existsSync(join(dir, path))).toBe(false);
  expect((await get(cookie)).status).toBe(404);
});

it("sends a recording to Gemini only with recording-specific consent, never inferred from the Writing consent", async () => {
  const carol = await login("carol");
  const dir = String(process.env.AI_STORAGE_PATH);
  const out = join(dir, "carol.webm");
  expect(spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=330:duration=4", "-c:a", "libopus", "-b:a", "32k", "-y", out]).status).toBe(0);
  // Writing consent given: audio consent stays off.
  const prefs = await call("me/ai", { mode: "dual", cloudConsent: true }, "PUT", 200, carol);
  expect(prefs).toMatchObject({ cloudConsent: true, audioConsent: false, speakingAudio: true });
  expect(prefs.speaking).toMatchObject({ cloudAudio: true, localOnly: true });
  const [sp] = await call("speaking/questions?part=1&ready=true&limit=1", undefined, "GET", 200, carol);
  const s: Practice = await call("practice", { skill: "speaking", selection: [{ id: sp.id, index: 0 }] }, "POST", 200, carol);
  const up = await fetch(`${base}/api/v1/recordings?session=${s.id}&ordinal=0`, { method: "POST", headers: { origin, cookie: carol, "content-type": "audio/webm" }, body: new Uint8Array(readFileSync(out)) });
  expect(up.status).toBe(201);
  await call(`practice/${s.id}/submit`, { kind: "written", responses: [""] }, "POST", 200, carol);
  const consentOf = async (id: string) => (await store.pool.query("select consent_version from assessment_jobs where id = $1", [id])).rows[0].consent_version;

  const local = await call("assessments", { session: s.id }, "POST", 200, carol);
  expect(local).toMatchObject({ skill: "speaking", mode: "local" });
  expect(await consentOf(local.id)).toBeNull();

  const agreed = await call("me/ai/audio", { audioConsent: true }, "PUT", 200, carol);
  expect(agreed).toMatchObject({ audioConsent: true, cloudConsent: true });
  expect(agreed.audioConsentAt).not.toBeNull();
  const dual = await call("assessments", { session: s.id }, "POST", 200, carol);
  expect(dual).toMatchObject({ mode: "dual" });
  expect(await consentOf(dual.id)).toBe(agreed.currentAudioConsentVersion);
  const detail = await call(`assessments/${dual.id}`, undefined, "GET", 200, carol);
  expect(detail.expectedMinutes).toEqual(agreed.speaking.expectedMinutes);
  await call(`assessments/${dual.id}`, undefined, "GET", 404, other);

  // A learner can keep one recording local even with consent.
  const kept = await call("assessments", { session: s.id, localOnly: true }, "POST", 200, carol);
  expect(kept).toMatchObject({ mode: "local", id: local.id });

  // Withdrawing audio consent leaves the Writing consent alone.
  expect(await call("me/ai/audio", { audioConsent: false }, "PUT", 200, carol)).toMatchObject({ audioConsent: false, audioConsentAt: null, cloudConsent: true });
  for (const id of [dual.id, local.id]) await call(`assessments/${id}/cancel`, {}, "POST", 200, carol);
}, 60000);

it("answers tutor questions in the background with validated citations and per-learner isolation", async () => {
  const requestId=randomUUID();
  const asked = await call("tutor/messages", { requestId,message: "How can I improve coherence in my Writing Task 2 essays? Find a similar practice question about technology." });
  expect(asked.pending).toBe(true);
  expect(asked.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant"]);
  let conv = asked;
  for (let i = 0; i < 40 && conv.pending; i++) {
    await new Promise((r) => setTimeout(r, 250));
    conv = await call(`tutor/conversations/${asked.id}`);
  }
  const replay=await call("tutor/messages",{requestId,message:asked.messages[0].content});
  expect(replay.id).toBe(asked.id);
  expect(replay.messages).toHaveLength(2);
  const answer = conv.messages[1];
  expect(answer.status).toBe("complete");
  // Routed by the learner's own consent: Gemini with consent (and a non-local mode), otherwise local.
  const prefs = await call("me/ai");
  expect(answer.provider).toBe(prefs.cloudConsent && prefs.mode !== "local" ? "gemini" : "local");
  // Invented citation and unoffered link are removed; only offered sources and questions remain.
  expect(answer.content).not.toContain("[R99]");
  expect(answer.citations).not.toContain("R99");
  for (const r of answer.citations) expect(answer.sources.map((x: { ref: string }) => x.ref)).toContain(r);
  expect(answer.links.map((l: { id: string }) => l.id)).not.toContain("not-offered-id");
  // Another learner can neither read nor delete it.
  expect((await fetch(`${base}/api/v1/tutor/conversations/${asked.id}`, { headers: { cookie: other } })).status).toBe(404);
  expect((await fetch(`${base}/api/v1/tutor/conversations/${asked.id}`, { method: "DELETE", headers: { origin, cookie: other } })).status).toBe(404);
  const mine = await call("tutor/conversations");
  expect(mine.map((x: { id: string }) => x.id)).toContain(asked.id);
});

it("enforces the AI list and feature switches on the server, leaving non-AI study intact", async () => {
  const { config } = await import("../src/assessments");
  const [{ id: aliceId }] = (await store.pool.query(`select id from "user" where email = 'alice@example.test'`)).rows;
  const before = { beta: config.AI_BETA_USERS, tutor: config.AI_TUTOR_ENABLED, enabled: config.AI_ENABLED };
  try {
    config.AI_BETA_USERS = [aliceId];
    // Bob is not on the list: every AI entry point refuses with 403, before any job or upload.
    const bobPrefs = await call("me/ai", undefined, "GET", 200, other);
    expect(bobPrefs).toMatchObject({ enabled: false, speakingAudio: false, tutor: false, vocabularyNotes: false });
    const [w] = await call("writing/questions?ready=true&module=Academic&task=2&limit=1&offset=40", undefined, "GET", 200, other);
    const s: Practice = await call("practice", { skill: "writing", selection: [{ id: w.id }] }, "POST", 200, other);
    await call(`practice/${s.id}/submit`, { kind: "written", responses: ["A complete answer about transport. ".repeat(10)] }, "POST", 200, other);
    const jobsBefore = (await store.pool.query("select count(*)::int n from assessment_jobs")).rows[0].n;
    await call("assessments", { session: s.id }, "POST", 403, other);
    await call("tutor/messages", { message: "How do I improve coherence?" }, "POST", 403, other);
    const [sp] = await call("speaking/questions?part=1&ready=true&limit=1", undefined, "GET", 200, other);
    const ss: Practice = await call("practice", { skill: "speaking", selection: [{ id: sp.id }] }, "POST", 200, other);
    const up = await fetch(`${base}/api/v1/recordings?session=${ss.id}&ordinal=0`, { method: "POST", headers: { origin, cookie: other, "content-type": "audio/webm" }, body: new Uint8Array(16) });
    expect(up.status).toBe(403);
    expect((await store.pool.query("select count(*)::int n from assessment_jobs")).rows[0].n).toBe(jobsBefore);
    // Bob's non-AI study still works: practice history, review of his submitted answer, vocabulary.
    expect((await call("practice", undefined, "GET", 200, other)).length).toBeGreaterThan(0);
    await call(`practice/${s.id}`, undefined, "GET", 200, other);
    const [entry] = await call("vocabulary?limit=1", undefined, "GET", 200, other);
    await call(`vocabulary/${entry.id}/senses`, undefined, "GET", 200, other);
    expect(await call(`vocabulary/${entry.id}/enrichment`, undefined, "GET", 200, other)).toBeNull();
    // Alice (listed) keeps access; a feature switch turns one feature off for her too.
    expect((await call("me/ai")).enabled).toBe(true);
    config.AI_TUTOR_ENABLED = false;
    expect((await call("me/ai")).tutor).toBe(false);
    await call("tutor/messages", { message: "How do I improve coherence?" }, "POST", 503);
    // Kill switch: everything AI answers 503 for everyone; existing results stay readable.
    config.AI_ENABLED = false;
    await call("assessments", { session: s.id }, "POST", 503, other);
    expect(Array.isArray(await call("assessments"))).toBe(true);
    expect(Array.isArray(await call("tutor/conversations"))).toBe(true);
  } finally {
    config.AI_BETA_USERS = before.beta;
    config.AI_TUTOR_ENABLED = before.tutor;
    config.AI_ENABLED = before.enabled;
  }
}, 60000);

it("deduplicates simultaneous tutor sends and cancels only the owner's pending answer", async () => {
  const request = { requestId: randomUUID(), message: "How do I compare percentages?" };
  const [a, b] = await Promise.all([call("tutor/messages", request), call("tutor/messages", request)]);
  expect(a.id).toBe(b.id);
  expect(b.messages).toHaveLength(2);
  const cancel = `tutor/conversations/${a.id}/cancel`;
  await call(cancel, {}, "POST", 404, other);
  await call(cancel, {});
  await new Promise((resolve) => setTimeout(resolve, 450));
  const detail = await call(`tutor/conversations/${a.id}`);
  expect(detail.messages[1]).toMatchObject({ status: "failed", content: "Answer cancelled." });
  await call("ai/expenses", {}, "POST", 404);
});
