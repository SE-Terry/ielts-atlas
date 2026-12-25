/**
 * Phase 7 API integration: profile, plan lifecycle, activity actions, diagnostics, weekly review
 * and readiness, against a disposable clone of the isolated Phase 7 fixture. Skipped unless
 * scripts/phase7-test.sh provides the Phase 7 target. Synthetic learners only; AI is off.
 */
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { LearningPlan, PlannedActivity } from "../../../packages/contracts/learning";
import { phase7Target } from "./phase7-target";

const enabled = Boolean(process.env.PHASE7_TEST_DATABASE_URL);

describe.skipIf(!enabled)("Phase 7 learning API", () => {
  let app: INestApplication, base: string, alice: string, bob: string, admin: Pool;
  let store: typeof import("../../../packages/database");
  const database = `atlas_p7_t_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
  const origin = String(process.env.AUTH_BASE_URL);
  const password = randomUUID();
  const latency: Record<string, number[]> = {};
  let clients = 0;

  async function login(name: string) {
    let token = "";
    for (const action of ["sign-up", "sign-in"]) {
      const r = await fetch(`${base}/api/auth/${action}/email`, {
        method: "POST",
        // Each synthetic learner signs in from its own simulated address (sign-in is rate limited per client).
        headers: { origin, "content-type": "application/json", "x-atlas-client-ip": `192.0.2.${++clients}` },
        body: JSON.stringify({ name, email: `${name}@example.test`, password }),
      });
      expect(r.status, await r.clone().text()).toBe(200);
      token = String(r.headers.get("set-cookie")).split(";")[0];
    }
    return token;
  }
  // biome-ignore lint/suspicious/noExplicitAny: test responses are checked by assertions
  async function call<T = any>(path: string, body?: unknown, method = body ? "POST" : "GET", status = 200, session = alice): Promise<T> {
    const start = performance.now();
    const r = await fetch(`${base}/api/v1/${path}`, { method, headers: { origin, cookie: session, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const json = await r.json().catch(() => null);
    expect(r.status, `${method} ${path} ${JSON.stringify(json).slice(0, 160)}`).toBe(status);
    const key = path.split("?")[0].replace(/[0-9a-f-]{36}/g, ":id");
    latency[key] = [...(latency[key] ?? []), performance.now() - start];
    return json as T;
  }
  const flat = (p: LearningPlan) => p.days.flatMap((d) => d.activities);
  /** One deliberately wrong answer: a real submission needs at least one answer. */
  async function wrong(practice: string, session = alice) {
    const active = await call(`practice/${practice}`, undefined, "GET", 200, session);
    const item = active.content[0].groups[0].items[0];
    return { kind: "objective", answers: { [item.id]: { kind: "text", value: "zzz-not-an-answer" } } };
  }

  /**
   * A completed assessment as the worker would store it, inserted directly: no provider is
   * called. Used to check that reports adapt the plan without a new or duplicate assessment.
   */
  async function scriptedReport(session: string, skill: "writing" | "speaking", bands: Record<string, number | null>, extra: Record<string, unknown> = {}) {
    const [prompt] = await call(`${skill}/questions?ready=true&limit=1${skill === "writing" ? "&module=Academic&task=2" : ""}`, undefined, "GET", 200, session);
    const practice = await call("practice", { skill, selection: [{ id: prompt.id }] }, "POST", 200, session);
    const { rows: [rev] } = await store.pool.query(
      `insert into submission_revisions(owner, session_id, ordinal, skill, prompt_id, prompt, response, words, checksum)
       select owner, id, 0, skill, $2, '{}', 'Synthetic response for a scripted report.', 7, md5(random()::text) from practices where id=$1 returning id, owner`,
      [practice.id, prompt.id],
    );
    const criteria = Object.entries(bands).map(([criterion, band]) => ({ criterion, name: criterion, band }));
    const result = { criteria, priorities: ["Link each paragraph to the main idea"], ...(skill === "writing" ? { estimatedTaskBand: 6 } : { practiceBand: 6, pronunciationEvidence: "none" }), ...extra };
    const { rows: [job] } = await store.pool.query(
      `insert into assessment_jobs(owner, revision_id, skill, mode, status, priority, rubric_version, prompt_version, consent_version, context, result, finished)
       values($1, $2, $3, 'dual', 'completed', 0, 'scripted', 'scripted', 'scripted', '{}', $4, now()) returning id`,
      [rev.owner, rev.id, skill, JSON.stringify(result)],
    );
    return { job: job.id as string, owner: rev.owner as string, practice: practice.id as string };
  }

  beforeAll(async () => {
    const url = phase7Target(process.env.PHASE7_TEST_DATABASE_URL);
    admin = new Pool({ connectionString: url.href });
    const template = url.pathname === "/atlas_test_knowledge_fixture" ? "atlas_test_knowledge_fixture" : "atlas_p7_fixture";
    await admin.query(`create database ${database} template ${template}`);
    url.pathname = `/${database}`;
    process.env.DATABASE_URL = url.href;
    process.env.ALLOW_SIGNUP = "true";
    process.env.AI_ENABLED = "false";
    process.env.AI_STORAGE_PATH = mkdtempSync(join(tmpdir(), "atlas-p7-storage-"));
    store = await import("../../../packages/database");
    expect((await store.pool.query("select current_database() db")).rows[0].db).toBe(database);
    await (await import("../../../packages/database/migrate")).migrate();
    app = await (await import("../src/app")).application();
    await app.listen(0, "127.0.0.1");
    base = await app.getUrl();
    alice = await login("p7alice");
    bob = await login("p7bob");
  }, 120000);
  afterAll(async () => {
    store?.pool.on("error", () => {});
    await app?.close();
    await store?.pool.end();
    if (admin) {
      await admin.query(`drop database if exists ${database} with (force)`);
      await admin.end();
    }
    const summary = Object.entries(latency).map(([k, v]) => `${k} p50=${v.sort((a, b) => a - b)[v.length >> 1].toFixed(0)}ms max=${Math.max(...v).toFixed(0)}ms n=${v.length}`);
    console.info(`[phase7 latency]\n${summary.join("\n")}`);
  }, 30000);

  it("requires a session and starts with an empty, optional profile", async () => {
    await call("learning/profile", undefined, "GET", 401, "");
    await call("learning/plan", undefined, "GET", 401, "");
    const p = await call("learning/profile");
    expect(p.onboarding.status).toBe("not_started");
    expect(p.official).toBeNull();
    const plan = await call<LearningPlan>("learning/plan");
    expect(plan.exists).toBe(false);
    // Nothing is locked: the ordinary catalogue stays reachable without a plan.
    expect((await call("writing/questions?ready=true&limit=1")).length).toBe(1);
  });

  it("takes the old names that browsers still give a time zone", async () => {
    await call("me/preferences", { timezone: "Asia/Saigon" }, "PUT");
    expect((await call("learning/profile")).timezone).toBe("Asia/Ho_Chi_Minh");
    for (const page of ["learning/review", "learning/readiness", "learning/plan"]) await call(page);
    const { zoneName } = await import("../src/learning/store");
    const known = new Set((await store.pool.query("select name from pg_timezone_names")).rows.map((r) => r.name));
    expect(Intl.supportedValuesOf("timeZone").map((z) => zoneName(z)).filter((z) => !known.has(z))).toEqual([]);
  });

  it("merges shared settings into preferences without dropping other keys", async () => {
    await call("me/preferences", { timezone: "Asia/Ho_Chi_Minh", dailyGoal: 15, language: "vi" }, "PUT");
    const p = await call("learning/profile", { module: "Academic", target: 6.5, objective: "exam", level: "building", minutes: 45, days: [5, 1, 3, 1], onboarding: { status: "in_progress", step: 3 } }, "PUT");
    expect(p.days).toEqual([1, 3, 5]);
    expect(p.target).toBe(6.5);
    const prefs = (await call("me")).preferences;
    expect(prefs).toMatchObject({ timezone: "Asia/Ho_Chi_Minh", dailyGoal: 15, language: "vi", module: "Academic", target: 6.5 });
    await call("learning/profile", { minutes: 5 }, "PUT", 400);
    await call("learning/profile", { owner: "someone-else" }, "PUT", 400);
    await call("learning/profile", { onboarding: { status: "completed", step: 9 } }, "PUT");
  });

  it("creates an explained plan once and keeps reads idempotent", async () => {
    const plan = await call<LearningPlan>("learning/plan", {}, "POST");
    expect(plan.exists).toBe(true);
    expect(plan.version).toBe(1);
    expect(plan.days.filter((d) => d.date >= plan.today)).toHaveLength(7);
    expect(plan.revisions[0].trigger).toBe("created");
    const all = flat(plan);
    expect(all.length).toBeGreaterThan(3);
    for (const a of all) {
      expect(a.reason.text.length).toBeGreaterThan(10);
      expect(a.reason.text).not.toMatch(/probability|chance of|guarantee/i);
    }
    for (const d of plan.days.filter((d) => !d.study)) expect(d.activities.filter((a) => a.required)).toHaveLength(0);
    for (let i = 0; i < 3; i++) expect((await call<LearningPlan>("learning/plan")).version).toBe(1);
    const [{ n }] = (await store.pool.query("select count(*)::int n from learning_activities")).rows;
    await call("learning/plan");
    expect((await store.pool.query("select count(*)::int n from learning_activities")).rows[0].n).toBe(n);
  });

  it("keeps each learner's plan private", async () => {
    const plan = await call<LearningPlan>("learning/plan");
    const a = flat(plan)[0];
    await call(`learning/activities/${a.id}`, { action: "skip" }, "POST", 404, bob);
    expect((await call<LearningPlan>("learning/plan", undefined, "GET", 200, bob)).exists).toBe(false);
    await call("learning/plan", {}, "POST", 200, bob);
    await call(`learning/activities/${a.id}`, { action: "skip" }, "POST", 404, bob);
    await call(`learning/activities/${randomUUID()}`, { action: "skip" }, "POST", 404);
  });

  it("starts practice from the plan and marks it done from the real submission", async () => {
    let plan = await call<LearningPlan>("learning/plan");
    const reading = flat(plan).find((a) => a.kind === "reading_practice" && a.status === "planned" && a.day === plan.today) ?? flat(plan).find((a) => a.kind === "reading_practice" && a.status === "planned");
    expect(reading).toBeTruthy();
    const started = await call(`learning/activities/${reading?.id}`, { action: "start" }, "POST");
    expect(started.href).toMatch(/^\/practice\//);
    expect(started.activity.status).toBe("in_progress");
    const again = await call(`learning/activities/${reading?.id}`, { action: "start" }, "POST");
    expect(again.href).toBe(started.href);
    const practice = started.href.split("/").pop();
    const answer = await wrong(practice);
    await call(`practice/${practice}/submit`, answer, "POST", 404, bob);
    await call(`practice/${practice}/submit`, answer);
    plan = await call<LearningPlan>("learning/plan");
    const done = flat(plan).find((a) => a.id === reading?.id) as PlannedActivity;
    expect(done.status).toBe("completed");
    expect(done.practiceId).toBe(practice);
    await call(`learning/activities/${reading?.id}`, { action: "complete" }, "POST", 409);
  });

  it("supports skip, restore, defer, reschedule, replace and manual add", async () => {
    let plan = await call<LearningPlan>("learning/plan");
    const open = flat(plan).filter((a) => a.status === "planned" && a.day >= plan.today);
    const c = open.find((x) => x.kind.endsWith("_practice") && x.kind !== "resume_practice")!;
    const [a, b] = open.filter((x) => x.id !== c.id);
    expect((await call(`learning/activities/${a.id}`, { action: "skip" }, "POST")).activity.status).toBe("skipped");
    expect((await call(`learning/activities/${a.id}`, { action: "restore" }, "POST")).activity.status).toBe("planned");
    const deferred = await call(`learning/activities/${b.id}`, { action: "defer" }, "POST");
    expect(deferred.activity.status).toBe("deferred");
    const moved = flat(deferred.plan).find((x: PlannedActivity) => x.origin === "moved" && x.title === b.title);
    expect(String(moved?.day) > b.day).toBe(true);
    expect(moved?.reason.text).toMatch(/^Moved by you/);
    await call(`learning/activities/${a.id}`, { action: "reschedule", day: "2001-01-01" }, "POST", 400);
    const replaced = await call(`learning/activities/${c.id}`, { action: "replace" }, "POST");
    expect(replaced.activity.status).toBe("replaced");
    const swap = flat(replaced.plan).find((x: PlannedActivity) => x.day === c.day && x.kind === c.kind && x.origin === "learner");
    expect(swap?.ref.id).not.toBe(c.ref.id);
    plan = await call<LearningPlan>("learning/activities", { kind: "speaking_practice", day: plan.today }, "POST");
    expect(flat(plan).some((x) => x.kind === "speaking_practice" && x.origin === "learner" && x.day === plan.today)).toBe(true);
    await call("learning/activities", { kind: "speaking_practice", day: "2001-01-01" }, "POST", 400);
  });

  it("revises the future plan on a material change and explains it, keeping learner choices", async () => {
    const before = await call<LearningPlan>("learning/plan");
    const learner = flat(before).filter((a) => a.origin !== "engine" || a.status !== "planned").map((a) => a.id);
    await call("learning/profile", { minutes: 20 }, "PUT");
    const after = await call<LearningPlan>("learning/plan");
    expect(after.version).toBe(before.version + 1);
    expect(after.revisions[0].trigger).toBe("profile");
    expect(after.revisions[0].summary.join(" ")).toContain("Study time changed from 45 to 20 minutes");
    const ids = new Set(flat(after).map((a) => a.id));
    for (const id of learner) expect(ids.has(id)).toBe(true);
    for (const d of after.days.filter((d) => d.study && d.date > after.today)) expect(d.activities.filter((a) => a.required && a.origin === "engine").reduce((n, a) => n + a.minutes, 0)).toBeLessThanOrEqual(20);
    // An unrelated change (language) is not material: no revision.
    await call("me/preferences", { ...(await call("me")).preferences, language: "en" }, "PUT");
    expect((await call<LearningPlan>("learning/plan")).version).toBe(after.version);
  });

  it("withdraws activities whose resource left the catalogue", async () => {
    const plan = await call<LearningPlan>("learning/plan");
    const a = flat(plan).find((x) => x.kind === "listening_practice" && x.status === "planned") ?? flat(plan).find((x) => x.kind === "writing_practice" && x.status === "planned");
    await store.pool.query(`update learning_activities set ref=jsonb_set(ref,'{id}','"withdrawn-resource"') where id=$1`, [a?.id]);
    const next = await call<LearningPlan>("learning/plan");
    const row = (await store.pool.query("select status from learning_activities where id=$1", [a?.id])).rows[0];
    expect(row.status).toBe("withdrawn");
    expect(flat(next).some((x) => x.ref.id === "withdrawn-resource" && x.status === "planned")).toBe(false);
  });

  it("pauses and resumes without losing history", async () => {
    const paused = await call<LearningPlan>("learning/plan", { paused: true }, "POST");
    expect(paused.paused).toBe(true);
    await call("learning/profile", { minutes: 30 }, "PUT");
    expect((await call<LearningPlan>("learning/plan")).paused).toBe(true);
    const resumed = await call<LearningPlan>("learning/plan", { paused: false }, "POST");
    expect(resumed.paused).toBe(false);
    expect(resumed.revisions.map((r) => r.trigger)).toEqual(expect.arrayContaining(["paused", "resumed", "created"]));
    await expect(store.pool.query("update learning_plan_revisions set summary='[]'")).rejects.toThrow();
  });

  it("runs an optional diagnostic with raw counts and no band", async () => {
    const d = await call("learning/diagnostics");
    expect(d.options.map((o: { skill: string }) => o.skill)).toEqual(["reading", "listening", "writing", "speaking"]);
    const reading = d.options.find((o: { skill: string }) => o.skill === "reading");
    expect(reading.available).toBe(true);
    expect(reading.reusable.length).toBeGreaterThan(0);
    const first = await call("learning/diagnostics", { skill: "reading" }, "POST");
    const second = await call("learning/diagnostics", { skill: "reading" }, "POST");
    expect(second.id).toBe(first.id);
    expect(first.status).toBe("in_progress");
    const answer = await wrong(first.practiceId);
    await call(`practice/${first.practiceId}/submit`, answer, "POST", 404, bob);
    await call(`practice/${first.practiceId}/submit`, answer);
    const done = (await call("learning/diagnostics")).results.find((r: { id: string }) => r.id === first.id);
    expect(done.status).toBe("completed");
    expect(done.scored.total).toBeGreaterThan(0);
    expect(done.scored.byType.length).toBeGreaterThan(0);
    expect(JSON.stringify(done)).not.toMatch(/"band"|overall/);
    expect(done.limitations.join(" ")).toContain("not converted to a band");
    await call("learning/diagnostics", { skill: "reading", reuse: first.practiceId }, "POST", 404, bob);
    const writing = await call("learning/diagnostics", { skill: "writing" }, "POST");
    expect(writing.assessment).toBeNull();
    expect(writing.limitations.join(" ")).toContain("not official");
  });

  it("builds evidence, a weekly review and readiness without fabricated numbers", async () => {
    const ev = await call("learning/evidence");
    expect(ev.competencies.length).toBeGreaterThan(10);
    for (const c of ev.competencies) if (c.state !== "insufficient") expect(c.samples).toBeGreaterThan(0);
    expect(ev.competencies.filter((c: { skill: string; state: string }) => c.skill === "speaking" && c.state !== "insufficient")).toHaveLength(0);
    const review = await call("learning/review");
    expect(review.sessions.find((s: { skill: string }) => s.skill === "reading").completed).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(review)).not.toMatch(/streak|probability|missed/i);
    await call("learning/review?start=2026-12-22", undefined, "GET", 400);
    const ready = await call("learning/readiness");
    expect(ready.skills.find((s: { skill: string }) => s.skill === "reading").estimate).toBeNull();
    expect(ready.skills.find((s: { skill: string }) => s.skill === "speaking").evidence).toBe("none");
    expect(JSON.stringify(ready)).not.toMatch(/probability|chance|overall band/i);
    expect(ready.notes[0]).toContain("does not predict");
    const empty = await call("learning/readiness", undefined, "GET", 200, bob);
    expect(empty.skills.every((s: { evidence: string }) => s.evidence === "none")).toBe(true);
  });

  it("D: Writing feedback adapts the plan without a new or duplicate assessment", async () => {
    const carol = await login("p7carol");
    await call("learning/profile", { module: "Academic", minutes: 60, days: [1, 2, 3, 4, 5, 6, 7], onboarding: { status: "completed", step: 5 } }, "PUT", 200, carol);
    await call("learning/plan", {}, "POST", 200, carol);
    const bands = { task_response: 6.5, coherence_cohesion: 5, lexical_resource: 6.5, grammatical_range_accuracy: 6.5 };
    const first = await scriptedReport(carol, "writing", bands, { annotations: [{ category: "cohesion" }] });
    await scriptedReport(carol, "writing", bands, { annotations: [{ category: "cohesion" }] });
    const count = async () => (await store.pool.query("select count(*)::int n from assessment_jobs where owner=$1", [first.owner])).rows[0].n;
    expect(await count()).toBe(2);
    const plan = await call<LearningPlan>("learning/plan", undefined, "GET", 200, carol);
    expect(plan.revisions[0].trigger).toBe("evidence");
    const writing = flat(plan).filter((a) => a.kind === "writing_practice");
    expect(writing.some((a) => a.reason.code === "remediate.writing.coherence" && a.reason.text.length > 20)).toBe(true);
    expect(writing.find((a) => a.reason.code === "remediate.writing.coherence")?.evidence.some((e) => e.kind === "assessment")).toBe(true);
    const review = flat(plan).find((a) => a.kind === "feedback_review");
    expect(review?.href).toMatch(/^\/assessments\//);
    await call(`learning/activities/${review?.id}`, { action: "complete" }, "POST", 200, carol);
    for (let i = 0; i < 3; i++) await call("learning/plan", undefined, "GET", 200, carol);
    expect(await count()).toBe(2);
    const evidence = await call("learning/evidence", undefined, "GET", 200, carol);
    expect(evidence.competencies.find((c: { id: string }) => c.id === "writing.coherence")).toMatchObject({ state: "needs_work", confidence: "moderate" });
    expect(evidence.patterns.map((x: { id: string }) => x.id)).toContain("writing.cohesion");
    // Nothing of Carol's is visible to Alice.
    expect(JSON.stringify(await call("learning/evidence"))).not.toContain(first.job);
  });

  it("E: Speaking feedback suggests practice and never infers pronunciation from a transcript", async () => {
    const dave = await login("p7dave");
    await call("learning/profile", { minutes: 45, onboarding: { status: "completed", step: 5 } }, "PUT", 200, dave);
    await scriptedReport(dave, "speaking", { fluency_coherence: 5, lexical_resource: 6.5, grammatical_range_accuracy: 6.5, pronunciation: 6 });
    const plan = await call<LearningPlan>("learning/plan", {}, "POST", 200, dave);
    const evidence = await call("learning/evidence", undefined, "GET", 200, dave);
    const pron = evidence.competencies.find((c: { id: string }) => c.id === "speaking.pronunciation");
    expect(pron.state).toBe("insufficient");
    expect(pron.note).toContain("transcript");
    expect(evidence.competencies.find((c: { id: string }) => c.id === "speaking.fluency").confidence).toBe("low");
    const speaking = flat(plan).filter((a) => a.kind === "speaking_practice");
    expect(speaking.some((a) => a.reason.code === "remediate.speaking.fluency")).toBe(true);
  });

  it("F: due vocabulary appears in the plan and the FSRS schedule is untouched", async () => {
    const erin = await login("p7erin");
    const [w1, w2, w3] = (await store.pool.query("select id from vocabulary where v=(select v from publication) order by id limit 3")).rows;
    for (const w of [w1, w2, w3]) await call(`vocabulary/${w.id}/learn`, {}, "POST", 200, erin);
    const owner = (await store.pool.query(`select id from "user" where email='p7erin@example.test'`)).rows[0].id;
    await store.pool.query("update cards set due=now()-interval '1 hour' where owner=$1", [owner]);
    const before = (await store.pool.query("select * from cards where owner=$1 order by id", [owner])).rows;
    await call("learning/profile", { minutes: 30, onboarding: { status: "completed", step: 5 } }, "PUT", 200, erin);
    const plan = await call<LearningPlan>("learning/plan", {}, "POST", 200, erin);
    const vocab = flat(plan).find((a) => a.kind === "vocabulary_review" && a.day === plan.today);
    expect(vocab?.ref.count).toBe(3);
    expect(vocab?.href).toBe("/vocabulary/review");
    await call(`learning/activities/${vocab?.id}`, { action: "defer" }, "POST", 200, erin);
    await call("learning/plan", { reason: "test" }, "POST", 200, erin);
    const after = (await store.pool.query("select * from cards where owner=$1 order by id", [owner])).rows;
    expect(after).toEqual(before);
  });

  it("G and K: practice outside the plan still works and counts in the weekly review", async () => {
    const before = await call("learning/review");
    const [section] = (await store.pool.query("select id from sections where v=(select v from publication) and audio is not null order by id limit 1")).rows;
    const s = await call("practice", { skill: "listening", selection: [{ id: section.id }] });
    await call(`practice/${s.id}/submit`, await wrong(s.id));
    const after = await call("learning/review");
    const count = (r: { sessions: { skill: string; completed: number }[] }) => r.sessions.find((x) => x.skill === "listening")?.completed ?? 0;
    expect(count(after)).toBe(count(before) + 1);
    expect(after.days).toBeGreaterThanOrEqual(1);
    // Ordinary pages keep working for a learner with a plan.
    expect((await call("listening/exercises")).length).toBeGreaterThan(0);
    expect((await call("writing/questions?ready=true&limit=2")).length).toBe(2);
  });

  it("J: learners cannot reach each other's plans, diagnostics or evidence", async () => {
    const alicePlan = await call<LearningPlan>("learning/plan");
    const bobPlan = await call<LearningPlan>("learning/plan", undefined, "GET", 200, bob);
    const bobIds = new Set(flat(bobPlan).map((a) => a.id));
    for (const a of flat(alicePlan)) expect(bobIds.has(a.id)).toBe(false);
    const diag = (await call("learning/diagnostics")).results[0];
    await call("learning/diagnostics", { skill: diag.skill, reuse: diag.practiceId }, "POST", 404, bob);
    expect(JSON.stringify(await call("learning/diagnostics", undefined, "GET", 200, bob))).not.toContain(diag.id);
    await call(`learning/activities/${flat(alicePlan)[0].id}`, { action: "start" }, "POST", 404, bob);
    await call("learning/profile", { owner: "x" }, "PUT", 400, bob);
  });

  it("textbook study opens at a verified unit start once, never replacing a reading position", async () => {
    const { rows: [doc] } = await store.pool.query("select metadata->>'id' id, metadata->'pages' pages from wb_resources where book='field-guide' and published and metadata->>'category'<>'audio' limit 1");
    const page = Number(doc.pages[1] ?? doc.pages[0]);
    const insert = async (session: string, ref: Record<string, unknown>) => {
      const { rows: [a] } = await store.pool.query(
        `insert into learning_activities(plan_id, owner, day, position, key, kind, skill, ref, title, minutes, required, mode, reason, version)
         select id, owner, current_date, 99, $2, 'textbook_study', null, $3, 'Study the field guide', 25, false, 'guided', '{"code":"test","text":"t","personalized":false}', version
         from learning_plans where owner=$1 returning id`,
        [await ownerOf(session), `book:test:${randomUUID()}`, JSON.stringify(ref)],
      );
      return a.id as string;
    };
    const ownerOf = async (session: string) => {
      const me = await call("me", undefined, "GET", 200, session);
      return (await store.pool.query(`select id from "user" where email=$1`, [me.email])).rows[0].id as string;
    };
    const position = async (session: string) =>
      (await store.pool.query("select position from wb_positions where owner=$1 and book='field-guide'", [await ownerOf(session)])).rows[0]?.position;
    // New reader: the start action sets the first position to the verified page and opens the reader.
    await store.pool.query("delete from wb_positions where book='field-guide'");
    const first = await call(`learning/activities/${await insert(alice, { id: "field-guide", resource: doc.id, page })}`, { action: "start" });
    expect(first.href).toBe("/textbooks/field-guide/reader");
    expect(await position(alice)).toEqual({ resource: doc.id, page });
    // An existing position is kept.
    await call("textbooks/field-guide", { resource: doc.id, page: Number(doc.pages[0]) }, "PUT", 200, bob);
    const kept = await position(bob);
    await call(`learning/activities/${await insert(bob, { id: "field-guide", resource: doc.id, page })}`, { action: "start" }, "POST", 200, bob);
    expect(await position(bob)).toEqual(kept);
    // A page outside the published document, or another book's document, sets nothing.
    await store.pool.query("delete from wb_positions where book='field-guide'");
    await call(`learning/activities/${await insert(alice, { id: "field-guide", resource: doc.id, page: 9999 })}`, { action: "start" });
    expect(await position(alice)).toBeUndefined();
  });

  it("a stored textbook session is described from the current reading position, not old wording", async () => {
    const dora = await login(`dora-${randomUUID().slice(0, 8)}`);
    await call("learning/profile", { minutes: 30, days: [1, 2, 3, 4, 5, 6, 7] }, "PUT", 200, dora);
    await call("learning/plan", {}, "POST", 200, dora);
    const email = (await call("me", undefined, "GET", 200, dora)).email;
    await store.pool.query(
      `insert into learning_activities(plan_id, owner, day, position, key, kind, skill, ref, title, detail, minutes, required, mode, reason, version)
       select id, owner, (now() at time zone 'UTC')::date + 1, 99, 'book:stale', 'textbook_study', null, '{"id":"field-guide"}', 'Study the field guide', 'Continue from your last page', 25, true, 'guided', '{"code":"test","text":"t","personalized":false}', version
       from learning_plans where owner=(select id from "user" where email=$1)`,
      [email],
    );
    const shown = async () => (await call<LearningPlan>("learning/plan", undefined, "GET", 200, dora)).days.flatMap((d) => d.activities).find((x) => x.title === "Study the field guide");
    expect((await shown())?.detail).toMatch(/^Opens /);
    const { rows: [doc] } = await store.pool.query("select metadata->>'id' id, metadata->'pages' pages from wb_resources where book='field-guide' and published and metadata->>'category'<>'audio' limit 1");
    await call("textbooks/field-guide", { resource: doc.id, page: Number(doc.pages[0]) }, "PUT", 200, dora);
    expect((await shown())?.detail).toContain(`Continue at page ${doc.pages[0]}`);
  });

  it("suspension denies personalized learning at once; restoring keeps the learner's records", async () => {
    const carol = await login(`carol-${randomUUID().slice(0, 8)}`);
    await call("learning/profile", { minutes: 30, days: [1, 3, 5] }, "PUT", 200, carol);
    const created = await call<LearningPlan>("learning/plan", {}, "POST", 200, carol);
    const me = (await store.pool.query(`select id, email from "user" where email=$1`, [(await call("me", undefined, "GET", 200, carol)).email])).rows[0];
    await store.pool.query(`update "user" set status='disabled' where id=$1`, [me.id]);
    for (const path of ["learning/plan", "learning/profile", "learning/evidence", "learning/review", "learning/readiness", "learning/diagnostics"])
      await call(path, undefined, "GET", 401, carol);
    expect((await store.pool.query(`select count(*)::int n from session where "userId"=$1`, [me.id])).rows[0].n).toBe(0);
    await store.pool.query(`update "user" set status='active' where id=$1`, [me.id]);
    // The old session stays revoked; signing in again shows the same plan.
    await call("learning/plan", undefined, "GET", 401, carol);
    const again = String(
      (await fetch(`${base}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { origin, "content-type": "application/json", "x-atlas-client-ip": `192.0.2.${++clients}` },
        body: JSON.stringify({ email: me.email, password }),
      })).headers.get("set-cookie"),
    ).split(";")[0];
    const restored = await call<LearningPlan>("learning/plan", undefined, "GET", 200, again);
    expect(restored.created).toBe(created.created);
    expect(flat(restored).map((a) => a.id)).toEqual(flat(created).map((a) => a.id));
  });

  it("anonymous requests to every learning route are refused", async () => {
    for (const [method, path] of [["GET", "learning/plan"], ["GET", "learning/profile"], ["PUT", "learning/profile"], ["POST", "learning/plan"], ["GET", "learning/evidence"], ["GET", "learning/review"], ["GET", "learning/readiness"], ["GET", "learning/diagnostics"], ["POST", "learning/activities"]]) {
      const r = await fetch(`${base}/api/v1/${path}`, { method, headers: { origin, "content-type": "application/json" }, body: method === "GET" ? undefined : "{}" });
      expect(r.status, `${method} ${path}`).toBe(401);
    }
  });
});
