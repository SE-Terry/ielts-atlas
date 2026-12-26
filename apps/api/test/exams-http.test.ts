/**
 * Phase 8 exam API: composition, durable sessions, server timing, scoring, AI queue, isolation and
 * immutability, on a disposable clone with synthetic material and synthetic learners. The scripted
 * provider setting is on, but no worker runs, so no provider is ever called.
 */
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AssessmentSummary } from "../../../packages/contracts";
import type { ExamDetail, ExamModes, WaitingAnswer } from "../../../packages/contracts/exams";
import type { Fixtures } from "../../../scripts/exam-fixtures";
import { phase8Target } from "./phase8-target";

const enabled = Boolean(process.env.PHASE8_TEST_DATABASE_URL);
describe.skipIf(!enabled)("Phase 8 exams API", () => {
  let app: INestApplication, base: string, admin: Pool, f: Fixtures;
  let store: typeof import("../../../packages/database");
  let results: typeof import("../src/exams/results");
  const session: Record<string, string> = {};
  const database = `atlas_test_p8_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
  const origin = String(process.env.AUTH_BASE_URL);
  const password = randomUUID();
  let clients = 0;

  async function login(name: string) {
    let token = "";
    for (const action of ["sign-up", "sign-in"]) {
      const r = await fetch(`${base}/api/auth/${action}/email`, { method: "POST", headers: { origin, "content-type": "application/json", "x-atlas-client-ip": `192.0.2.${++clients}` }, body: JSON.stringify({ name, email: `${name}@example.test`, password }) });
      expect(r.status, await r.clone().text()).toBe(200);
      token = String(r.headers.get("set-cookie")).split(";")[0];
    }
    session[name] = token;
  }
  // biome-ignore lint/suspicious/noExplicitAny: responses are checked by assertions
  async function call<T = any>(who: string, path: string, body?: unknown, method = body ? "POST" : "GET", status = 200): Promise<T> {
    const r = await fetch(`${base}/api/v1/${path}`, { method, headers: { origin, cookie: session[who] ?? "", "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const json = await r.json().catch(() => null);
    expect(r.status, `${method} ${path} ${JSON.stringify(json).slice(0, 200)}`).toBe(status);
    return json as T;
  }
  const q = (text: string, values: unknown[] = []) => store.pool.query(text, values).then((r) => r.rows);
  const create = (who: string, o: Record<string, unknown>, status = 200) => call<ExamDetail>(who, "exams", { request: randomUUID(), ...o }, "POST", status);
  const start = (who: string, e: ExamDetail, position = 0, status = 200) => call<ExamDetail>(who, `exams/${e.id}/sections/${position}/start`, {}, "POST", status);
  const submit = (who: string, e: ExamDetail, position: number, payload: unknown, status = 200) => call<ExamDetail>(who, `exams/${e.id}/sections/${position}/submit`, { payload }, "POST", status);
  /** The first `right` answers correct, the next `wrong` wrong, the rest blank. */
  async function answers(e: ExamDetail, right: number, wrong = 0) {
    const ids = e.active?.content.sections.flatMap((s) => s.groups.flatMap((g) => g.items.map((i) => i.id))) ?? [];
    const key = new Map((await q("select id, answer from items where v=$1", [f.v])).map((r) => [r.id, r.answer]));
    return { kind: "objective", answers: Object.fromEntries(ids.slice(0, right + wrong).map((id, i) => [id, { kind: "text", value: i < right ? key.get(id) : "not-an-answer" }])) };
  }
  const essay = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
  async function speak(who: string, practice: string, ordinal: number, hz: number) {
    const out = join(mkdtempSync(join(tmpdir(), "p8-rec-")), "a.webm");
    expect(spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `sine=frequency=${hz}:duration=4`, "-c:a", "libopus", "-b:a", "32k", "-y", out]).status).toBe(0);
    return fetch(`${base}/api/v1/recordings?session=${practice}&ordinal=${ordinal}`, { method: "POST", headers: { origin, cookie: session[who], "content-type": "audio/webm" }, body: new Uint8Array(readFileSync(out)) });
  }
  /** What the worker would store, written directly. */
  async function finishJobs(owner: string, band: number, heard = true) {
    for (const j of await q("select j.id, j.skill, r.prompt->>'task' task from assessment_jobs j join submission_revisions r on r.id=j.revision_id where j.owner=$1 and j.status='queued'", [owner])) {
      const names = j.skill === "speaking" ? ["fluency_coherence", "lexical_resource", "grammatical_range_accuracy", "pronunciation"] : [j.task === "1" ? "task_achievement" : "task_response", "coherence_cohesion", "lexical_resource", "grammatical_range_accuracy"];
      const b = j.task === "1" ? band - 1 : band;
      await q("update assessment_jobs set status='completed', finished=now(), result=$2 where id=$1", [j.id, JSON.stringify({ criteria: names.map((criterion) => ({ criterion, name: criterion, band: b })), ...(j.skill === "speaking" ? { practiceBand: b, pronunciationEvidence: heard ? "one_audio_reviewer" : "none" } : { estimatedTaskBand: b }) })]);
    }
  }
  const ownerOf = async (name: string) => (await q('select id from "user" where email=$1', [`${name}@example.test`]))[0].id as string;

  beforeAll(async () => {
    const url = phase8Target(process.env.PHASE8_TEST_DATABASE_URL);
    // Not the template itself: a template with an open connection cannot be cloned.
    admin = new Pool({ connectionString: new URL("/postgres", url).href });
    await admin.query(`create database ${database} template atlas_p8_fixture`);
    url.pathname = `/${database}`;
    const assets = mkdtempSync(join(tmpdir(), "atlas-p8-assets-"));
    Object.assign(process.env, {
      DATABASE_URL: url.href, ASSET_ROOT: assets, ALLOW_SIGNUP: "true", EXAM_SYNTHETIC: "true", AI_ENABLED: "true", AI_TEST_PROVIDERS: "scripted", AI_WRITING_ENABLED: "true",
      AI_SPEAKING_ENABLED: "true", AI_TUTOR_ENABLED: "true", SPEAKING_AUDIO_ENABLED: "true", GEMINI_AUDIO_ENABLED: "true", AI_BETA_USERS: "*", AI_USER_MAX_PENDING_ASSESSMENTS: "2", AI_USER_DAILY_ASSESSMENT_LIMIT: "6",
      AI_STORAGE_PATH: mkdtempSync(join(tmpdir(), "atlas-p8-storage-")),
    });
    store = await import("../../../packages/database");
    expect((await store.pool.query("select current_database() db")).rows[0].db).toBe(database);
    await (await import("../../../packages/database/migrate")).migrate();
    f = await (await import("../../../scripts/exam-fixtures")).seedExamFixtures(store.pool, assets);
    app = await (await import("../src/app")).application();
    results = await import("../src/exams/results");
    await app.listen(0, "127.0.0.1");
    base = await app.getUrl();
    for (const n of ["ann", "ben", "cat", "dan", "eve", "gil", "hal", "ivy", "jan"]) await login(n);
  });
  afterAll(async () => {
    store?.pool.on("error", () => {});
    await app?.close();
    await store?.pool.end();
    if (admin) {
      await admin.query(`drop database if exists ${database} with (force)`);
      await admin.end();
    }
  });

  it("offers no examination before anything is approved, and records why", async () => {
    await call("", "exams/modes", undefined, "GET", 401);
    const m = await call<ExamModes>("ann", "exams/modes");
    const mode = (kind: string, tier: string) => m.modes.find((x) => x.kind === kind && x.tier === tier);
    expect(m.modes.filter((x) => x.tier === "exam").every((x) => !x.available && x.reason)).toBe(true);
    expect(mode("reading", "practice")).toMatchObject({ available: true });
    expect(m.types.some((t) => t.skill === "reading" && t.type === "headings")).toBe(true);
    await create("ann", { kind: "full", tier: "exam" }, 409);
    const [r] = await q("select kind, reasons from exam_generation_failures order by id desc limit 1");
    expect(r.kind).toBe("full");
    expect(r.reasons.map((x: { code: string }) => x.code)).toEqual(["listening_not_approved", "reading_not_approved", "writing_not_approved", "speaking_not_approved"]);
    await (await import("../../../scripts/exam-fixtures")).approveFixtures(store.pool, f);
    expect((await call<ExamModes>("ann", "exams/modes")).modes.filter((x) => x.tier === "exam").every((x) => x.available)).toBe(true);
  });

  it("composes a full Academic mock once per request, without General Training or answer keys", async () => {
    const request = randomUUID();
    const [a, b] = await Promise.all([1, 2].map(() => call<ExamDetail>("ann", "exams", { request, kind: "full", tier: "exam" })));
    expect(a.id).toBe(b.id);
    expect(a.module).toBe("Academic");
    expect(a.components.map((x) => [x.skill, x.provenance])).toEqual(["listening", "reading", "writing", "speaking"].map((s) => [s, "synthetic"]));
    const [{ composition }] = await q("select composition from exams where id=$1", [a.id]);
    const text = JSON.stringify(composition);
    expect(text).not.toContain(f.letter);
    expect(text).not.toContain(f.gtPaper);
    const open = await start("ann", a);
    expect(JSON.stringify(open)).not.toMatch(/"answer"|transcript for|key_text/);
    expect(open.active?.content.sections[0].groups.flatMap((g) => g.items)).toHaveLength(40);
    await create("ann", { kind: "full", tier: "exam", module: "General Training" }, 400);
  });

  it("reproduces a selection from its seed and avoids attempted material", async () => {
    const one = await create("ben", { kind: "reading", tier: "exam", seed: "same" });
    const paperOf = async (id: string) => (await q("select composition->'components'->0->'paper'->>'id' id from exams where id=$1", [id]))[0].id;
    const first = await paperOf(one.id);
    expect(await paperOf((await create("cat", { kind: "reading", tier: "exam", seed: "same" })).id)).toBe(first);
    const second = await create("ben", { kind: "reading", tier: "exam", seed: "same" });
    expect(await paperOf(second.id)).not.toBe(first);
    const third = await create("ben", { kind: "reading", tier: "exam", seed: "same" });
    expect(third.components[0].repeat).toBe(true);
  });

  it("runs a strict Reading exam: autosave, recovery, stale windows, idempotent submission, scoring", async () => {
    const e = await create("dan", { kind: "reading", tier: "exam" });
    const open = await start("dan", e);
    expect(open.active?.remaining).toBeGreaterThan(3590);
    expect((await start("dan", e)).active?.practice).toBe(open.active?.practice); // twice starts once
    const partial = await answers(open, 3);
    const path = `exams/${e.id}/sections/0/draft`;
    const saved = await call("dan", path, { revision: 0, payload: partial, progress: { current: "x", flags: ["f1"] } }, "PUT");
    expect(saved.revision).toBe(1);
    const back = await call<ExamDetail>("dan", `exams/${e.id}`);
    expect(back.active).toMatchObject({ revision: 1, payload: partial, progress: { flags: ["f1"] } });
    await call("dan", path, { revision: 0, payload: partial, progress: {} }, "PUT", 412);
    await call("dan", path, { revision: 1, payload: { kind: "objective", answers: { foreign: { kind: "text", value: "x" } } }, progress: {} }, "PUT", 422);
    await call("dan", path, { revision: 1, payload: { kind: "written", responses: ["x"] }, progress: {} }, "PUT", 422);
    const practice = open.active?.practice as string;
    // The ordinary practice routes cannot be used around the exam rules.
    await call("dan", `practice/${practice}/submit`, partial, "POST", 409);
    await call("dan", `practice/${practice}/abandon`, {}, "POST", 409);
    const payload = await answers(open, 30, 5);
    const [x, y] = await Promise.all([submit("dan", e, 0, payload), submit("dan", e, 0, payload)]);
    expect(x.results?.components[0].objective).toMatchObject({ raw: 30, maximum: 40, unanswered: 5 });
    expect(y.results?.components[0].objective?.raw).toBe(30);
    expect(x.results?.components[0].band).toEqual({ low: 7, high: 7.5 });
    expect(x.results?.overallState).toBe("not_applicable");
    expect((await submit("dan", e, 0, await answers(open, 40))).results?.components[0].objective?.raw).toBe(30);
    expect((await q("select count(*)::int n from submissions where session_id=$1", [practice]))[0].n).toBe(1);
    expect(x.results?.components[0].objective?.details.every((d) => d.answer)).toBe(true);
    expect(x.results?.components[0].objective?.types.reduce((n, t) => n + t.total, 0)).toBe(40);
    // The same evidence reaches the Phase 7 profile.
    const evidence = await call("dan", "learning/evidence");
    expect(evidence.competencies.filter((k: { skill: string; samples: number }) => k.skill === "reading").reduce((n: number, k: { samples: number }) => n + k.samples, 0)).toBeGreaterThan(30);
  });

  it("lets the server end a section on time and keeps the last saved answers", async () => {
    const e = await create("eve", { kind: "reading", tier: "exam" });
    const open = await start("eve", e);
    await call("eve", `exams/${e.id}/sections/0/draft`, { revision: 0, payload: await answers(open, 10), progress: {} }, "PUT");
    await q("update exam_components set started=started-interval '2 hours', deadline=deadline-interval '2 hours' where exam_id=$1", [e.id]);
    await call("eve", `exams/${e.id}/sections/0/draft`, { revision: 1, payload: await answers(open, 40), progress: {} }, "PUT", 409);
    const done = await call<ExamDetail>("eve", `exams/${e.id}`);
    expect(done.components[0].status).toBe("expired");
    expect(done.results?.components[0].objective?.raw).toBe(10);
    expect(done.results?.components[0].band).toBeNull(); // below the published marks: no invented band
    expect(done.results?.components[0].seconds).toBe(3600);
  });

  it("never lets the Listening recording go back, and shows the transcript only at the end", async () => {
    const e = await create("cat", { kind: "listening", tier: "exam" });
    const open = await start("cat", e);
    expect(open.active?.content.recordings).toEqual([expect.objectContaining({ seconds: 1230 })]);
    const put = (revision: number, heard: unknown) => call("cat", `exams/${e.id}/sections/0/draft`, { revision, payload: null, progress: { heard } }, "PUT");
    await put(0, { clip: 0, at: 300, ended: false });
    await put(1, { clip: 0, at: 20, ended: false });
    expect((await call<ExamDetail>("cat", `exams/${e.id}`)).active?.progress.heard).toEqual({ clip: 0, at: 300, ended: false });
    const audio = open.active?.content.recordings[0].asset as string;
    const part = await fetch(`${base}/api/v1/assets/${audio}/content`, { headers: { cookie: session.cat, range: "bytes=0-99" } });
    expect(part.status).toBe(206);
    const done = await submit("cat", e, 0, await answers(open, 23));
    expect(done.results?.components[0].band).toEqual({ low: 6, high: 6.5 });
    expect(done.results?.components[0].objective?.transcripts[0].transcript).toMatch(/Synthetic transcript/);
  });

  it("takes sections in order, holds back answers until the end, and separates learners", async () => {
    const e = await create("ann", { kind: "combination", tier: "exam", skills: ["reading", "listening"] });
    expect(e.components.map((x) => x.skill)).toEqual(["listening", "reading"]);
    await start("ann", e, 1, 409);
    const l = await start("ann", e, 0);
    const mid = await submit("ann", e, 0, await answers(l, 12));
    expect(mid.status).toBe("in_progress");
    expect(mid.results).toBeNull();
    expect((await call("ann", `practice/${l.active?.practice}`)).submission).toBeNull();
    for (const [path, method, body] of [["", "GET"], ["/sections/1/start", "POST", {}], ["/end", "POST", {}], ["/assess", "POST", {}]] as const) await call("ben", `exams/${e.id}${path}`, body, method, 404);
    expect((await call<{ id: string }[]>("ben", "exams?limit=100")).some((x) => x.id === e.id)).toBe(false);
    const done = await call<ExamDetail>("ann", `exams/${e.id}/end`, {}, "POST");
    expect(done.components.map((x) => x.status)).toEqual(["submitted", "skipped"]);
    expect(done.results?.components[0].objective?.raw).toBe(12);
  });

  it("scores a whole mock only when every estimate has arrived, within the assessment limits", async () => {
    const me = await ownerOf("gil");
    const e = await create("gil", { kind: "full", tier: "exam" });
    await submit("gil", e, 0, await answers(await start("gil", e, 0), 30));
    await submit("gil", e, 1, await answers(await start("gil", e, 1), 30));
    const w = await start("gil", e, 2);
    expect(w.active?.content.tasks.map((t) => [t.part, t.images.length])).toEqual([[1, 1], [2, 0]]);
    await submit("gil", e, 2, { kind: "written", responses: [essay(160), essay(260)] });
    const s = await start("gil", e, 3);
    const practice = s.active?.practice as string;
    for (const n of [0, 1, 2]) expect((await speak("gil", practice, n, 300 + n * 50)).status).toBe(201);
    let r = await submit("gil", e, 3, { kind: "written", responses: ["", "", ""] });
    expect(r.status).toBe("completed");
    expect(r.results).toMatchObject({ overall: null, overallState: "not_requested", assess: { total: 5, requested: false } });
    expect((await speak("gil", practice, 0, 700)).status).toBe(409); // closed
    await call("gil", "me/ai", { mode: "dual", cloudConsent: true }, "PUT");
    await call("gil", "me/ai/audio", { audioConsent: true }, "PUT");
    expect((await call("gil", "exams/modes")).capacity).toMatchObject({ writing: true, speaking: true, limit: 6, used: 0, reserved: 0, remaining: 6, maxPending: 2 });
    const jobs = async () => (await q("select count(*)::int n from assessment_jobs where owner=$1", [me]))[0].n;
    [r] = await Promise.all([1, 2, 3].map(() => call<ExamDetail>("gil", `exams/${e.id}/assess`, {}, "POST")));
    expect(await jobs()).toBe(2); // two pending at most, however often it is pressed
    r = await call("gil", `exams/${e.id}`);
    expect(r.results).toMatchObject({ overall: null, overallState: "pending", assess: { running: 2, waiting: 3 } });
    expect(r.results?.assess.minutes?.[0]).toBeGreaterThan(0);
    // The three that wait have no assessment yet, so the list of assessments alone would not know them.
    expect(await call("gil", "assessments")).toHaveLength(2);
    const waiting = await call<WaitingAnswer[]>("gil", "exams/waiting");
    expect(waiting.map((x) => [x.exam, x.session, x.area])).toEqual([1, 2, 3].map((n) => [e.id, practice, `Speaking Part ${n}`]));
    expect(waiting.every((x) => x.question && x.title === e.title)).toBe(true);
    expect(await call("ben", "exams/waiting")).toEqual([]);
    for (const expected of [4, 5, 5]) {
      await finishJobs(me, 6);
      await results.examTick();
      expect(await jobs()).toBe(expected);
    }
    r = await call("gil", `exams/${e.id}`);
    expect(r.results?.assess).toMatchObject({ done: 5, waiting: 0, running: 0 });
    expect(await call("gil", "exams/waiting")).toEqual([]);
    // Once sent, an answer has the same session, area and question, so the page never shows it twice.
    const sent = await call<AssessmentSummary[]>("gil", "assessments");
    for (const x of waiting) expect(sent.find((a) => a.session === x.session && a.area === x.area)?.question).toBe(x.question);
    // Writing (5 + 2x6)/3 = 5.67 -> 5.5; Speaking 6; Listening and Reading 7 to 7.5.
    expect(r.results?.components.map((x) => x.band)).toEqual([{ low: 7, high: 7.5 }, { low: 7, high: 7.5 }, { low: 5.5, high: 5.5 }, { low: 6, high: 6 }]);
    expect(r.results).toMatchObject({ overallState: "estimated", overall: { low: 6.5, high: 6.5 } });
    await call("gil", `exams/${e.id}/assess`, {}, "POST");
    expect(await jobs()).toBe(5);
  });

  it("says so before a mock would exceed the learner's allowance, and sends the rest only when asked", async () => {
    const me = await ownerOf("hal");
    await call("hal", "me/ai", { mode: "dual", cloudConsent: true }, "PUT");
    const written = async () => {
      const e = await create("hal", { kind: "writing", tier: "exam" });
      await start("hal", e);
      return submit("hal", e, 0, { kind: "written", responses: [essay(160), essay(260)] });
    };
    const jobs = async () => (await q("select count(*)::int n from assessment_jobs where owner=$1", [me]))[0].n;
    const spent: ExamDetail[] = [];
    for (let i = 0; i < 2; i++) {
      const e = await written();
      await call("hal", `exams/${e.id}/assess`, {}, "POST");
      await finishJobs(me, 6);
      spent.push(e);
    }
    // One more used elsewhere leaves room for a single assessment, and the next mock needs two.
    const extra = await written();
    await q("update assessment_jobs set created=now()-interval '2 days' where owner=$1 and id=(select min(id::text)::uuid from assessment_jobs where owner=$1)", [me]);
    expect((await call("hal", "exams/modes")).capacity).toMatchObject({ used: 3, remaining: 3 });
    await call("hal", `exams/${extra.id}/assess`, {}, "POST");
    await finishJobs(me, 6);
    const last = await written();
    expect(last.results?.assess).toMatchObject({ requested: false, total: 2, capacity: { used: 5, remaining: 1 } });
    const refused = await call("hal", `exams/${last.id}/assess`, {}, "POST", 409);
    expect(JSON.stringify(refused)).toContain("needs 2 AI assessments and you have 1 left of 6");
    expect(await jobs()).toBe(6); // nothing was queued, and nothing was promised
    expect((await q("select assess_requested from exams where id=$1", [last.id]))[0].assess_requested).toBeNull();
    const partly = await call<ExamDetail>("hal", `exams/${last.id}/assess`, { partly: true }, "POST");
    expect(partly.results).toMatchObject({ overallState: "not_applicable", assess: { running: 1, waiting: 1 } });
    expect(partly.results?.assess.note).toMatch(/do not fit in your allowance/);
    expect(await jobs()).toBe(7);
    await finishJobs(me, 6);
    await results.examTick();
    expect(await jobs()).toBe(7); // the allowance still holds for the automatic part
    const waiting = async () => (await call<WaitingAnswer[]>("hal", "exams/waiting")).map((x) => [x.exam, x.area]);
    expect(await waiting()).toEqual([[last.id, "Academic Writing Task 2"]]);
    // After a week the server no longer sends it, so nothing may say that it will.
    await q("update exams set assess_requested=assess_requested-interval '8 days' where id=$1", [last.id]);
    expect(await waiting()).toEqual([]);
    await q("update exams set assess_requested=assess_requested+interval '8 days' where id=$1", [last.id]);
    await q("update assessment_jobs set created=now()-interval '2 days' where owner=$1", [me]);
    await results.examTick();
    await results.examTick();
    expect(await jobs()).toBe(8); // each answer once, however often the queue is looked at
  });

  it("shows no overall for a mock with unfinished assessments, resumes it without paying twice, and says when the budget is used up", async () => {
    const me = await ownerOf("jan");
    await call("jan", "me/ai", { mode: "dual", cloudConsent: true }, "PUT");
    await call("jan", "me/ai/audio", { audioConsent: true }, "PUT");
    // The day's cloud budget is nearly spent by someone else: told before starting, not afterwards.
    await q("insert into ai_usage(provider,model,purpose,status,reserved_usd,actual_usd,settled) values('gemini','test','test','settled',1.95,1.95,now())");
    const tomorrow = new Date(new Date().setUTCHours(24, 0, 0, 0)).toISOString();
    expect((await call("jan", "exams/modes")).capacity).toMatchObject({ cloud: "limited", remaining: 6, geminiPause: { until: tomorrow, reason: "day" } });
    expect(await call("jan", "me/ai")).toMatchObject({ mode: "dual", geminiPause: { until: tomorrow, reason: "day" } }); // the choice itself stays
    await q("delete from ai_usage where model='test' and purpose='test'");
    expect((await call("jan", "exams/modes")).capacity).toMatchObject({ cloud: "ready", geminiPause: null });
    expect(await call("jan", "me/ai")).toMatchObject({ geminiPause: null });

    const e = await create("jan", { kind: "full", tier: "exam" });
    for (const n of [0, 1]) await submit("jan", e, n, await answers(await start("jan", e, n), 30));
    await start("jan", e, 2);
    await submit("jan", e, 2, { kind: "written", responses: [essay(160), essay(260)] });
    const s = await start("jan", e, 3);
    for (const n of [0, 1, 2]) expect((await speak("jan", s.active?.practice as string, n, 310 + n * 50)).status).toBe(201);
    await submit("jan", e, 3, { kind: "written", responses: ["", "", ""] });
    await call("jan", `exams/${e.id}/assess`, {}, "POST");
    // The first answer: one reviewer done, the cloud reviewer skipped for the budget. The second: failed.
    const [one, two] = await q("select id from assessment_jobs where owner=$1 order by created", [me]);
    await q("delete from assessment_runs where job_id=any($1)", [[one.id, two.id]]);
    await q("insert into assessment_runs(job_id,role,provider,status,attempts,finished) values($1,'review:local','local','completed',1,now()),($1,'review:gemini','gemini','skipped',0,now()),($2,'review:local','local','failed',3,now()),($2,'review:gemini','gemini','completed',1,now())", [one.id, two.id]);
    await q("update assessment_jobs set status='partially_completed', finished=now(), result=$2 where id=$1", [one.id, JSON.stringify({ estimatedTaskBand: 6, criteria: [] })]);
    await q("update assessment_jobs set status='failed', finished=now() where id=$1", [two.id]);
    for (let i = 0; i < 3; i++) {
      await results.examTick();
      await finishJobs(me, 6);
    }
    let r = await call<ExamDetail>("jan", `exams/${e.id}`);
    expect(r.results).toMatchObject({ overall: null, overallState: "insufficient", assess: { done: 4, running: 0, waiting: 0, total: 5 } });
    expect(r.results?.overallNote).toContain("2 AI assessments did not finish");
    expect(r.results?.components.slice(0, 2).every((x) => x.band)).toBe(true); // objective results stand
    const jobs = async () => (await q("select count(*)::int n from assessment_jobs where owner=$1", [me]))[0].n;
    expect(await jobs()).toBe(5); // no new job replaces an unfinished one by itself

    for (const j of [one, two]) await call("jan", `assessments/${j.id}/retry`, {}, "POST");
    const runs = await q("select j.id, r.role, r.status, r.attempts from assessment_runs r join assessment_jobs j on j.id=r.job_id where j.id=any($1) and r.role like 'review:%' order by j.created, r.role", [[one.id, two.id]]);
    expect(runs.map((x) => [x.role, x.status])).toEqual([["review:gemini", "pending"], ["review:local", "completed"], ["review:gemini", "completed"], ["review:local", "pending"]]);
    r = await call("jan", `exams/${e.id}`);
    expect(r.results).toMatchObject({ overall: null, overallState: "pending", assess: { running: 2 } });
    // finishJobs stands in for the worker, which would pick up only the two pending reviews.
    await q("update assessment_jobs set status='queued' where id=any($1)", [[one.id, two.id]]);
    await finishJobs(me, 6);
    r = await call("jan", `exams/${e.id}`);
    expect(r.results).toMatchObject({ overallState: "estimated", overall: { low: 6.5, high: 6.5 }, assess: { done: 5 } });
    expect(await jobs()).toBe(5);
  });

  it("keeps the tutor out of a running examination and away from protected answers", async () => {
    const e = await create("ivy", { kind: "writing", tier: "exam" });
    await start("ivy", e);
    const blocked = await call("ivy", "tutor/messages", { message: "How do I answer this task?" }, "POST", 409);
    expect(JSON.stringify(blocked)).toContain("while a section of your mock exam is running");
    expect(await q("select 1 from tutor_messages m join tutor_conversations c on c.id=m.conversation_id where c.owner=$1", [await ownerOf("ivy")])).toEqual([]);

    const { protectedRecords } = await import("../../../packages/ai/tutor");
    const task = e.components[0] && (await q("select composition from exams where id=$1", [e.id]))[0].composition.components[0].tasks[1].id;
    await q("insert into scripts select (jsonb_populate_record(null::scripts, $1::jsonb)).*", [JSON.stringify({ v: f.v, id: "p99-script", question_id: task, ...(await blankScript()) })]);
    const [ivy, ben] = [await ownerOf("ivy"), await ownerOf("ben")];
    expect(await protectedRecords(ivy)).toContain("p99-script");
    expect(await protectedRecords(ben)).not.toContain("p99-script");
    await submit("ivy", e, 0, { kind: "written", responses: [essay(160), essay(260)] });
    expect(await protectedRecords(ivy)).not.toContain("p99-script"); // handed in: the sample may be discussed
  });
  /** Values for the required columns of a marked script that this test does not care about. */
  async function blankScript() {
    const cols = await q("select column_name c, data_type t from information_schema.columns where table_name='scripts' and is_nullable='NO' and column_default is null and column_name not in ('v','id','question_id')");
    return Object.fromEntries(cols.map(({ c, t }) => [c, /int|numeric|double|real/.test(t) ? 1 : t === "ARRAY" ? [] : t === "jsonb" ? {} : t === "boolean" ? false : "synthetic"]));
  }

  it("gives no Speaking estimate when nobody heard the recordings", async () => {
    const { criteria } = results;
    const report = { pronunciationEvidence: "none", criteria: [{ criterion: "fluency_coherence", band: 6 }, { criterion: "pronunciation", band: 6 }] };
    expect(criteria("speaking", [report, report, report], [1, 1, 1])).toEqual([expect.objectContaining({ criterion: "fluency_coherence", band: 6 }), expect.objectContaining({ criterion: "pronunciation", band: null })]);
  });

  it("keeps composition and results immutable in the database", async () => {
    const [{ id }] = await q("select id from exams where status='completed' limit 1");
    await expect(q("update exams set seed='other' where id=$1", [id])).rejects.toThrow(/immutable/);
    await expect(q("update exams set composition='{}' where id=$1", [id])).rejects.toThrow(/immutable/);
    await expect(q("update exam_components set result='{}' where exam_id=$1 and result is not null", [id])).rejects.toThrow(/immutable/);
  });

  it("refuses withdrawn or no longer approved material at launch, and keeps old scores", async () => {
    const e = await create("eve", { kind: "writing", tier: "exam" });
    const [{ composition }] = await q("select composition from exams where id=$1", [e.id]);
    const id = composition.components[0].tasks[0].id;
    await q("insert into catalog_edits(kind,entity,op,state) values('prompt',$1,'withdraw','published')", [id]);
    const closed = await start("eve", e);
    expect(closed.components[0].status).toBe("withdrawn");
    expect(closed.results?.components[0].bandNote).toMatch(/corrected or withdrawn/);
    // A finished Reading exam keeps its score, but withdrawn text and keys are withheld.
    const [done] = await q("select e.id, e.composition from exams e join exam_components x on x.exam_id=e.id join \"user\" u on u.id=e.owner where u.email='dan@example.test' and x.skill='reading' and x.status='submitted'");
    await q("insert into catalog_edits(kind,entity,op,state) values('section',$1,'withdraw','published')", [done.composition.components[0].sections[0].id]);
    const after = await call<ExamDetail>("dan", `exams/${done.id}`);
    expect(after.results?.components[0]).toMatchObject({ withheld: true, content: null, objective: { raw: 30, details: [], transcripts: [] } });
    await q("delete from catalog_edits");
    await q("update exam_certifications set revoked=now(), revoked_reason='test' where kind='speaking_scenario'");
    await create("eve", { kind: "speaking", tier: "exam" }, 409);
    await q("update exam_certifications set revoked=null, revoked_reason=null where kind='speaking_scenario'");
  });

  it("assembles Listening only from four approved parts", async () => {
    await q("update exam_certifications set revoked=now(), revoked_reason='test' where kind='listening_paper'");
    await create("ben", { kind: "listening", tier: "exam" }, 409);
    await (await import("../../../scripts/exam-fixtures")).approveFixtures(store.pool, f, { papers: false, parts: true });
    const e = await create("ben", { kind: "listening", tier: "exam" });
    const open = await start("ben", e);
    expect(open.active?.content.recordings.map((r) => r.label)).toEqual(["Part 1", "Part 2", "Part 3", "Part 4"]);
    expect(open.active?.content.sections.map((s) => s.id)).toEqual(f.parts);
    await q("update exam_certifications set revoked=null, revoked_reason=null where kind='listening_paper'");
  });

  it("offers untimed and question-type practice without bands", async () => {
    const e = await create("ben", { kind: "question_type", tier: "practice", timing: "untimed", skill: "reading", type: "headings" });
    const open = await start("ben", e);
    expect(open.active?.remaining).toBeNull();
    expect(open.active?.content.sections.flatMap((s) => s.groups).every((g) => /heading/i.test(g.kind))).toBe(true);
    const done = await submit("ben", e, 0, await answers(open, 2));
    expect(done.results?.components[0]).toMatchObject({ band: null, objective: { raw: 2 } });
    expect((await create("ben", { kind: "adaptive", tier: "practice" })).notes.join(" ")).toMatch(/adapts between sets/);
  });

  it("blocks a suspended learner at once and sends nothing more for them", async () => {
    const id = await ownerOf("cat");
    await q(`update "user" set status='disabled' where id=$1`, [id]);
    await call("cat", "exams", undefined, "GET", 401);
    await q("update exams set assess_requested=now() where owner=$1", [id]);
    await results.examTick();
    expect((await q("select count(*)::int n from assessment_jobs where owner=$1", [id]))[0].n).toBe(0);
  });

  it("plans from Academic material by default, and keeps a General Training learner's choice", async () => {
    const { loadCandidates } = await import("../src/learning/store");
    const areas = async (module: string | null) => new Set((await loadCandidates("someone", f.v, module)).filter((x) => x.skill === "writing" || (x.skill === "reading" && x.paper)).map((x) => (x.paper ? x.title : x.detail)));
    expect([...(await areas(null))].filter((x) => /General/.test(String(x)))).toEqual([]);
    expect([...(await areas("General Training"))].every((x) => /General/.test(String(x)))).toBe(true);
    // An exam section never appears as unfinished practice, and its evidence links back to the exam.
    const e = await create("dan", { kind: "listening", tier: "exam" });
    const open = await start("dan", e);
    await call("dan", "learning/profile", { module: "Academic", minutes: 60, onboarding: { status: "completed", step: 5 } }, "PUT");
    const plan = JSON.stringify(await call("dan", "learning/plan", {}, "POST"));
    expect(plan).not.toContain(open.active?.practice);
    expect(plan).not.toMatch(/General Training/);
    expect(JSON.stringify(await call("dan", "learning/evidence"))).toMatch(/"label":"Reading exam"[^}]*"href":"\/exams\//);
  });

  it("leaves General Training practice, history and preferences as they were", async () => {
    await call("ben", "me/preferences", { module: "General Training", target: 6 }, "PUT");
    const p = await call("ben", "practice", { skill: "writing", selection: [{ id: f.letter }] });
    await call("ben", `practice/${p.id}/submit`, { kind: "written", responses: [essay(30)] }, "POST");
    expect((await call<{ id: string }[]>("ben", "practice?limit=100")).some((x) => x.id === p.id)).toBe(true);
    await create("ben", { kind: "writing", tier: "exam" });
    expect((await call("ben", "me")).preferences).toMatchObject({ module: "General Training", target: 6 });
  });
});
