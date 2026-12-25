/**
 * Phase 10A companion API on a disposable clone of the catalogue: conversations, streaming, stop and
 * retry, record contexts, source eligibility, the exam guard, the practice examiner and coaching.
 * Synthetic learners, synthetic exam material, scripted AI: no model and no paid call.
 */
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Coaching, ContextCard, ExamReview, Interview, InterviewLobby, TutorDetail, TutorEvent, TutorMessage, TutorStatus } from "../../../packages/contracts";
import type { ExamDetail } from "../../../packages/contracts/exams";
import type { Fixtures } from "../../../scripts/exam-fixtures";
import { syntheticEducationFixturesV1 as contract } from "../../../packages/contracts/education";
import { chunkFor, indexPackage, originalChunk, readingNote, writePackage } from "./education-package";
import { phase10Target } from "./phase10-target";

const enabled = Boolean(process.env.PHASE10_TEST_DATABASE_URL);
describe.skipIf(!enabled)("Phase 10A companion API", () => {
  let app: INestApplication, base: string, admin: Pool, f: Fixtures;
  let store: typeof import("../../../packages/database");
  let ai: typeof import("../src/assessments");
  let settings: typeof import("../src/companion/config").companion;
  const session: Record<string, string> = {};
  const database = `atlas_test_p10a_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
  const origin = String(process.env.AUTH_BASE_URL);
  const password = randomUUID();
  let clients = 0;

  async function login(name: string) {
    for (const action of ["sign-up", "sign-in"]) {
      const r = await fetch(`${base}/api/auth/${action}/email`, { method: "POST", headers: { origin, "content-type": "application/json", "x-atlas-client-ip": `192.0.2.${++clients}` }, body: JSON.stringify({ name, email: `${name}@example.test`, password }) });
      expect(r.status, await r.clone().text()).toBe(200);
      session[name] = String(r.headers.get("set-cookie")).split(";")[0];
    }
  }
  // biome-ignore lint/suspicious/noExplicitAny: responses are checked by assertions
  async function call<T = any>(who: string, path: string, body?: unknown, method = body ? "POST" : "GET", status = 200): Promise<T> {
    const r = await fetch(`${base}/api/v1/${path}`, { method, headers: { origin, cookie: session[who] ?? "", "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const json = await r.json().catch(() => null);
    expect(r.status, `${method} ${path} ${JSON.stringify(json).slice(0, 300)}`).toBe(status);
    return json as T;
  }
  const q = (text: string, values: unknown[] = []) => store.pool.query(text, values).then((r) => r.rows);
  const ownerOf = async (name: string) => (await q('select id from "user" where email=$1', [`${name}@example.test`]))[0].id as string;
  const ask = (who: string, message: string, more: Record<string, unknown> = {}, status = 200) => call<TutorDetail>(who, "tutor/messages", { message, ...more }, "POST", status);
  const last = (d: TutorDetail) => d.messages.at(-1) as TutorMessage;
  async function settled(who: string, id: string) {
    for (let i = 0; i < 120; i++) {
      const d = await call<TutorDetail>(who, `tutor/conversations/${id}`);
      if (!d.pending) return d;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error("The answer never finished");
  }
  async function until(test: () => Promise<boolean>, tries = 100) {
    for (let i = 0; i < tries; i++) {
      if (await test()) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error("The expected state never came");
  }
  async function events(who: string, id: string, after = -1, status = 200) {
    const r = await fetch(`${base}/api/v1/tutor/messages/${id}/events?after=${after}`, { headers: { cookie: session[who] } });
    expect(r.status).toBe(status);
    const text = await r.text();
    return { type: r.headers.get("content-type"), cache: r.headers.get("cache-control"), list: status === 200 ? text.split("\n\n").filter(Boolean).map((l) => JSON.parse(l.replace(/^data: /, "")) as TutorEvent) : [] };
  }
  /** A submitted practice on synthetic Reading, answered partly wrong. */
  async function reading(who: string, paper = f.readingA) {
    const items = await q("select i.id, i.answer from items i join blocks b on b.v=i.v and b.id=i.group_id join sections s on s.v=b.v and s.id=b.section_id where s.test_id=$1 and i.v=$2 order by i.number", [paper, f.v]);
    const p = await call(who, "practice", { skill: "reading", selection: [{ id: paper }] });
    const answers = Object.fromEntries(items.map((i, n) => [i.id, { kind: "text", value: n % 3 ? i.answer : "wrong-answer" }]));
    return { practice: p.id as string, items, answers, submit: () => call(who, `practice/${p.id}/submit`, { kind: "objective", answers }) };
  }
  async function report(who: string, o: { skill?: "writing" | "speaking"; band?: number; response?: string } = {}) {
    const owner = await ownerOf(who);
    const skill = o.skill ?? "writing";
    const [prompt] = await q("select id from prompts where v=$1 and skill=$2 and ready order by id limit 1", [f.v, skill]);
    const p = await call(who, "practice", { skill, selection: [{ id: prompt.id }] });
    await q("update practices set status='completed', finished=now() where id=$1", [p.id]);
    const [r] = await q("insert into submission_revisions(owner,session_id,ordinal,skill,prompt_id,prompt,response,words,checksum) values($1,$2,0,$3,$4,$5,$6,20,$7) returning id", [owner, p.id, skill, prompt.id, JSON.stringify({ question: "Some people think libraries matter. Discuss.", area: "Academic Writing Task 2", source: "academic-writing-task2" }), o.response ?? `Private essay of ${who}.`, randomUUID()]);
    const names = skill === "writing" ? ["task_response", "coherence_cohesion", "lexical_resource", "grammatical_range_accuracy"] : ["fluency_coherence", "lexical_resource", "grammatical_range_accuracy"];
    const result = { estimatedTaskBand: 6, criteria: names.map((criterion, i) => ({ criterion, band: i === 1 ? (o.band ?? 5) : 6.5, basis: "Scripted basis." })), summary: "Scripted summary.", priorities: ["Link ideas"], annotations: [], disagreements: ["Reviewer A saw a clearer position."], ...(skill === "speaking" ? { transcript: `Private words of ${who}`, pronunciationEvidence: "none" } : {}) };
    const [j] = await q("insert into assessment_jobs(owner,revision_id,skill,mode,status,rubric_version,prompt_version,result,finished) values($1,$2,$3,'local','completed','test','test',$4,now()) returning id", [owner, r.id, skill, JSON.stringify(result)]);
    return j.id as string;
  }
  /** Where a question stands: the section and the paper that release its explanation. */
  const placeOf = async (item: string) => (await q('select s.id "sectionId", s.test_id "paperId" from items i join blocks b on b.v=i.v and b.id=i.group_id join sections s on s.v=b.v and s.id=b.section_id where i.id=$1 and i.v=$2', [item, f.v]))[0] as { sectionId: string; paperId: string | null };
  /** The package in place for the length of one test, its rows in the index. */
  async function withPackage(root: string, run: (ids: string[]) => Promise<void>) {
    process.env.EDUCATION_PACKAGE_ROOT = root;
    try {
      await run(await indexPackage(root, q));
    } finally {
      delete process.env.EDUCATION_PACKAGE_ROOT;
      await q("delete from knowledge_chunks where locator like 'p10c:%'");
    }
  }
  const consent = (who: string, cloud: boolean) => call(who, "me/ai", cloud ? { mode: "dual", cloudConsent: true } : { mode: "local", cloudConsent: false }, "PUT");
  async function record(who: string, practice: string, ordinal: number) {
    const out = join(mkdtempSync(join(tmpdir(), "p10-rec-")), "a.webm");
    expect(spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `sine=frequency=${300 + ordinal * 100}:duration=4`, "-c:a", "libopus", "-b:a", "32k", "-y", out]).status).toBe(0);
    const r = await fetch(`${base}/api/v1/recordings?session=${practice}&ordinal=${ordinal}`, { method: "POST", headers: { origin, cookie: session[who], "content-type": "audio/webm" }, body: new Uint8Array(readFileSync(out)) });
    expect(r.status, await r.clone().text()).toBe(201);
    return (await r.json()) as { id: string };
  }

  beforeAll(async () => {
    const url = phase10Target(process.env.PHASE10_TEST_DATABASE_URL);
    admin = new Pool({ connectionString: new URL("/postgres", url).href });
    await admin.query(`create database ${database} template atlas_p9_catalogue`);
    url.pathname = `/${database}`;
    const assets = mkdtempSync(join(tmpdir(), "atlas-p10-assets-"));
    Object.assign(process.env, {
      DATABASE_URL: url.href, ASSET_ROOT: assets, ALLOW_SIGNUP: "true", EXAM_SYNTHETIC: "true", COMPANION_ENABLED: "true", COMPANION_USERS: "*", COMPANION_SCRIPT_MS: "500",
      AI_ENABLED: "true", AI_TEST_PROVIDERS: "scripted", AI_WRITING_ENABLED: "true", AI_SPEAKING_ENABLED: "true", AI_TUTOR_ENABLED: "true", SPEAKING_AUDIO_ENABLED: "true", GEMINI_AUDIO_ENABLED: "true", AI_BETA_USERS: "*",
      AI_STORAGE_PATH: mkdtempSync(join(tmpdir(), "atlas-p10-storage-")),
    });
    store = await import("../../../packages/database");
    expect((await store.pool.query("select current_database() db")).rows[0].db).toBe(database);
    await (await import("../../../packages/database/migrate")).migrate();
    const fixtures = await import("../../../scripts/exam-fixtures");
    f = await fixtures.seedExamFixtures(store.pool, assets);
    await fixtures.approveFixtures(store.pool, f);
    app = await (await import("../src/app")).application();
    ai = await import("../src/assessments");
    settings = (await import("../src/companion/config")).companion;
    settings.pollMs = 60;
    settings.queuePollMs = 60;
    await app.listen(0, "127.0.0.1");
    base = await app.getUrl();
    for (const n of ["ann", "ben", "cat", "dan", "eve", "fay", "gus"]) await login(n);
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

  it("keeps, renames, lists and deletes a learner's own conversations only", async () => {
    await call("", "tutor/status", undefined, "GET", 401);
    expect(await call<TutorStatus>("ann", "tutor/status")).toMatchObject({ available: true, companion: true, exam: false, route: "local" });
    const a = await ask("ann", "How do I plan an essay?");
    expect(a.pending).toBe(true);
    const done = await settled("ann", a.id);
    expect(last(done)).toMatchObject({ status: "complete", provider: "local" });
    expect(last(done).content).not.toContain("[R99]");
    expect((await call<TutorDetail>("ann", `tutor/conversations/${a.id}`, { title: "Essay plans" }, "PUT")).title).toBe("Essay plans");
    for (const [method, body] of [["GET", undefined], ["PUT", { title: "Mine now" }], ["DELETE", undefined]] as const) await call("ben", `tutor/conversations/${a.id}`, body, method, 404);
    await call("ben", `tutor/messages/${last(done).id}/retry`, {}, "POST", 404);
    await events("ben", last(done).id, -1, 404);
    await call("ben", `tutor/conversations/${a.id}/cancel`, {}, "POST", 404);
    await ask("ben", "Continue please", { conversation: a.id }, 404);
    expect(await call("ben", "tutor/conversations")).toEqual([]);
    expect((await call("ann", "tutor/conversations"))[0].title).toBe("Essay plans");
    await call("ann", `tutor/conversations/${a.id}`, undefined, "DELETE");
    expect(await q("select 1 from tutor_messages where conversation_id=$1", [a.id])).toEqual([]);
    await call("ann", `tutor/conversations/${a.id}`, undefined, "GET", 404);
    // Nothing accepts a learner id.
    await ask("ann", "Whose history is this?", { owner: await ownerOf("ben") }, 400);
  });

  it("follows an answer with the shared events, in order, and resumes after any of them", async () => {
    const a = await ask("ann", "Explain paragraphing in an essay.");
    const id = last(a).id;
    const live = await events("ann", id);
    expect(live.type).toContain("text/event-stream");
    expect(live.cache).toContain("no-transform");
    expect(live.list.map((e) => e.seq)).toEqual(live.list.map((_, n) => n));
    expect(live.list.every((e) => e.v === 1 && e.id === id)).toBe(true);
    expect(live.list.at(-1)?.type).toBe("complete");
    // The text that was sent is the answer that was checked and stored, word for word.
    const text = live.list.flatMap((e) => (e.type === "delta" ? [e.text] : [])).join("");
    expect(text).toBe(last(await call("ann", `tutor/conversations/${a.id}`)).content);
    expect(text).not.toMatch(/[{}]|R99/);
    expect((await events("ann", id, 1)).list).toEqual(live.list.slice(2));
    expect((await events("ann", id, live.list.length - 1)).list).toEqual([]);

    // The front door drops long requests: a stream ends without a last event, and the next one goes on.
    const seconds = settings.streamSeconds;
    settings.streamSeconds = 0.1;
    try {
      const b = await ask("ann", "Explain linking words in an essay.", { conversation: a.id });
      expect(last(b).content).toBe("");
      const all: TutorEvent[] = [];
      let connections = 0;
      for (const until = Date.now() + 40_000; all.at(-1)?.type !== "complete" && Date.now() < until; connections++) all.push(...(await events("ann", last(b).id, all.at(-1)?.seq ?? -1)).list);
      expect(connections).toBeGreaterThan(1);
      expect(all.at(-1)?.type).toBe("complete");
      expect(all.map((e) => e.seq)).toEqual(all.map((_, n) => n));
    } finally {
      settings.streamSeconds = seconds;
    }
  });

  it("answers one request once, however often it is sent", async () => {
    const request = randomUUID();
    const cat = await ownerOf("cat");
    const used = async () => (await q("select count(*)::int n from ai_usage where owner=$1", [cat]))[0].n as number;
    const before = await used();
    const [one, two] = await Promise.all([1, 2].map(() => ask("cat", "What makes a good conclusion?", { requestId: request })));
    expect(one.id).toBe(two.id);
    const three = await ask("cat", "What makes a good conclusion?", { requestId: request });
    expect(three.messages).toHaveLength(2);
    await settled("cat", one.id);
    expect(await used()).toBe(before + 1);
    // Another learner cannot fetch an answer by guessing the key.
    await ask("ben", "What makes a good conclusion?", { requestId: request }, 409);
  });

  it("stops an answer, sends nothing afterwards, and tries again in the same place", async () => {
    const a = await ask("dan", "Explain topic sentences.");
    const id = last(a).id;
    await ask("dan", "And another question", { conversation: a.id }, 409);
    const following = events("dan", id);
    expect(await call("dan", `tutor/conversations/${a.id}/cancel`, {})).toEqual({ id: a.id });
    const stopped = await call<TutorDetail>("dan", `tutor/conversations/${a.id}`);
    expect(last(stopped)).toMatchObject({ status: "cancelled", error: "cancelled", content: "Answer cancelled." });
    // Stored in a word every earlier release knows, so it can still open this conversation.
    expect(await q("select status, error from tutor_messages where id=$1", [id])).toEqual([{ status: "failed", error: "cancelled" }]);
    expect((await following).list.at(-1)?.type).toBe("cancelled");
    await new Promise((r) => setTimeout(r, 700));
    expect(last(await call("dan", `tutor/conversations/${a.id}`))).toMatchObject({ status: "cancelled", content: "Answer cancelled." }); // nothing arrives later
    const again = await call<TutorDetail>("dan", `tutor/messages/${id}/retry`, {});
    expect(last(again)).toMatchObject({ id, status: "pending", attempt: 2 });
    const done = await settled("dan", a.id);
    expect(done.messages).toHaveLength(2);
    expect(last(done).status).toBe("complete");
    // A finished answer is not bought twice.
    const spent = (await q("select count(*)::int n from ai_usage"))[0].n;
    await call("dan", `tutor/messages/${id}/retry`, {}, "POST", 409);
    expect((await q("select count(*)::int n from ai_usage"))[0].n).toBe(spent);
    // There is nothing left to stop, and the answer stays.
    await call("dan", `tutor/conversations/${a.id}/cancel`, {}, "POST", 404);
    expect(last(await call("dan", `tutor/conversations/${a.id}`)).status).toBe("complete");
  });

  it("says why an answer failed, and recovers from a restarted server", async () => {
    const provider = ai.providers.local?.provider as { generate: unknown };
    const { ProviderError } = await import("../../../packages/ai");
    const { engines } = await import("../src/companion/engine");
    const real = engines.local?.answer;
    if (!engines.local || !provider) throw new Error("no local engine");
    try {
      for (const [kind, error] of [["unavailable", "unavailable"], ["timeout", "timeout"], ["invalid_output", "invalid_output"]] as const) {
        engines.local.answer = async () => { throw new ProviderError("local", kind, "secret upstream text"); };
        const a = await ask("dan", "Will this work?");
        const d = await settled("dan", a.id);
        expect(last(d)).toMatchObject({ status: "failed", error });
        expect(JSON.stringify(d)).not.toContain("secret upstream text");
      }
    } finally {
      engines.local.answer = real as NonNullable<typeof real>;
    }
    const a = await ask("dan", "Will this survive?");
    await settled("dan", a.id);
    await q("update tutor_messages set status='pending', content='half', heartbeat=now()-interval '5 minutes' where id=$1", [last(a).id]);
    expect(last(await call("dan", `tutor/conversations/${a.id}`))).toMatchObject({ status: "failed", error: "interrupted" });
    await call("dan", `tutor/messages/${last(a).id}/retry`, {});
    expect(last(await settled("dan", a.id)).status).toBe("complete");
    // An answer cut off in one conversation does not block a question in another.
    await q("update tutor_messages set status='pending', heartbeat=now()-interval '5 minutes' where id=$1", [last(a).id]);
    const b = await ask("dan", "And in a new conversation?");
    expect(last(await settled("dan", b.id)).status).toBe("complete");
    expect((await q("select status, error from tutor_messages where id=$1", [last(a).id]))[0]).toEqual({ status: "failed", error: "interrupted" });
  });

  it("waits for assessments on the local model instead of refusing, and can be stopped while waiting", async () => {
    const job = await report("eve");
    await q("insert into assessment_runs(job_id, role, provider, status) values($1,'review:local','local','running')", [job]);
    try {
      expect((await call<TutorStatus>("dan", "tutor/status")).waiting).toBe(1);
      const a = await ask("dan", "Can I ask while others wait?");
      await until(async () => (await q("select stage from tutor_messages where id=$1", [last(a).id]))[0].stage === "queued");
      await call("dan", `tutor/conversations/${a.id}/cancel`, {});
      // A run that is only due later is not ahead of the learner.
      await q("update assessment_runs set status='retry_scheduled', run_after=now()+interval '1 hour' where job_id=$1", [job]);
      expect((await call<TutorStatus>("dan", "tutor/status")).waiting).toBe(0);
      await q("update assessment_runs set status='running' where job_id=$1", [job]);
      const b = await ask("dan", "And now?");
      await until(async () => (await q("select stage from tutor_messages where id=$1", [last(b).id]))[0].stage === "queued");
      await q("update assessment_runs set status='completed' where job_id=$1", [job]);
      expect(last(await settled("dan", b.id)).status).toBe("complete");
    } finally {
      await q("delete from assessment_runs where job_id=$1", [job]);
    }
  });

  it("answers dictionary questions at once, without a model and without using the daily limit", async () => {
    const before = await call<TutorStatus>("eve", "tutor/status");
    const calls = (await q("select count(*)::int n from ai_usage"))[0].n;
    const d = await ask("eve", "What does meticulous mean?");
    expect(d.pending).toBe(false);
    expect(last(d)).toMatchObject({ status: "complete", provider: "atlas", citations: ["R1"], attempt: 0 });
    expect(last(d).sources?.[0]).toMatchObject({ standing: "verified_source", locator: "Open English WordNet" });
    expect((await call<TutorStatus>("eve", "tutor/status")).remaining).toBe(before.remaining);
    expect((await q("select count(*)::int n from ai_usage"))[0].n).toBe(calls);
  });

  it("opens only the learner's own finished records as context", async () => {
    const mine = await report("ann", { response: "Private essay of ann about libraries." });
    const card = await call<ContextCard>("ann", "tutor/context", { context: { type: "assessment", id: mine } });
    expect(card).toMatchObject({ type: "assessment", href: `/assessments/${mine}`, localOnly: true }); // marked on this server only: it stays here
    expect(JSON.stringify(card)).not.toContain("Private essay"); // the card is a label, never the text
    await call("ben", "tutor/context", { context: { type: "assessment", id: mine } }, "POST", 404);
    await ask("ben", "Explain this feedback", { context: { type: "assessment", id: mine } }, 404);
    const d = await settled("ann", (await ask("ann", "Why is this band low?", { context: { type: "assessment", id: mine } })).id);
    expect(d.context).toMatchObject({ type: "assessment", id: mine });
    expect(last(d).sources?.slice(0, 3).map((s) => s.standing)).toEqual(["ai_estimate", "verified_source", "learner_record"]);
    expect(last(d).citations).toContain("R1");

    const r = await reading("ann");
    await call("ann", "tutor/context", { context: { type: "practice", id: r.practice } }, "POST", 404); // still open: nothing is released
    await r.submit();
    const item = r.items[0].id as string;
    expect(await call<ContextCard>("ann", "tutor/context", { context: { type: "practice", id: r.practice, item } })).toMatchObject({ item, localOnly: true });
    await call("ann", "tutor/context", { context: { type: "practice", id: r.practice, item: "someone-elses-item" } }, "POST", 404);
    await call("ben", "tutor/context", { context: { type: "practice", id: r.practice } }, "POST", 404);
    const e = await settled("ann", (await ask("ann", "Why is my answer wrong?", { context: { type: "practice", id: r.practice, item } })).id);
    expect(last(e).sources?.map((s) => s.kind)).toEqual(expect.arrayContaining(["result", "question", "passage"]));

    const [word] = await q("select e.id from vocabulary e where e.v=$1 and e.sense_id is not null order by e.id limit 1", [f.v]);
    expect(await call<ContextCard>("ann", "tutor/context", { context: { type: "word", id: word.id } })).toMatchObject({ type: "word", localOnly: false });
    expect(await call<ContextCard>("ann", "tutor/context", { context: { type: "plan", id: "current" } })).toMatchObject({ type: "plan", href: "/learning" });
    // A record that is deleted later is said to be gone, not silently ignored.
    await q("update assessment_jobs set result=null where id=$1", [mine]);
    await ask("ann", "And now?", { conversation: d.id }, 404);
  });

  it("gives textbook and Workbook help without releasing unanswered exercises", async () => {
    const [u] = await q("select u.book_id, e.page_start page from wb_textbook_exercises e join wb_textbook_units u on u.v=e.v and u.asset=e.asset and e.page_start between u.pdf_start_page and u.pdf_end_page join wb_resources r on r.v=e.v and r.asset=e.asset and r.published where e.published and exists(select 1 from wb_pages p where p.v=e.v and p.asset=e.asset and p.page=e.page_start) limit 1");
    const context = { type: "textbook", id: u.book_id, page: u.page };
    expect(await call<ContextCard>("ann", "tutor/context", { context })).toMatchObject({ type: "textbook", page: u.page, localOnly: true, href: `/textbooks/${u.book_id}/reader` });
    const { resolve } = await import("../src/companion/contexts");
    const { reads } = await import("../src/companion/types");
    const ann = await ownerOf("ann");
    const page = await resolve(ann, f.v, context as never, { audioConsent: false }, reads);
    expect(page.evidence.every((e) => e.visibility === "local")).toBe(true);
    expect(page.evidence.find((e) => e.kind === "exercises")?.content).toContain("NOT answered yet");
    await call("ann", "tutor/context", { context: { type: "textbook", id: u.book_id, page: 99_999 } }, "POST", 404);

    const [course] = await q("select id, version, body from wb_courses where published and id='academic-grammar' order by version desc limit 1");
    const activity = course.body.units[0].lessons[0].activities.find((a: { answers?: string[] }) => a.answers);
    const [s] = await q("insert into wb_sessions(owner,course,version,active,current,drafts) values($1,$2,$3,true,$4,'{}') returning id", [ann, course.id, course.version, activity.id]);
    const ref = { type: "workbook", id: s.id, activity: activity.id } as never;
    const text = async () => JSON.stringify((await resolve(ann, f.v, ref, { audioConsent: false }, reads)).evidence);
    expect(await text()).toContain("NOT answered yet");
    expect(await text()).not.toContain(JSON.stringify(activity.explanation).slice(1, 60));
    await q("insert into wb_attempts(session_id,activity,response,correct) values($1,$2,'[\"x\"]',false)", [s.id, activity.id]);
    expect(await text()).toContain(JSON.stringify(activity.explanation).slice(1, 60));
    await call("ben", "tutor/context", { context: { type: "workbook", id: s.id } }, "POST", 404);
  });

  it("sends local-only material to the local model, and never to the cloud", async () => {
    await consent("fay", true);
    expect((await call<TutorStatus>("fay", "tutor/status")).route).toBe("cloud");
    const cloud = ai.providers.gemini?.provider as unknown as { calls: { messages: { parts: { text?: string }[] }[] }[] };
    const sent = () => cloud.calls.flatMap((c) => c.messages.flatMap((m) => m.parts.map((p) => p.text ?? ""))).join("\n");
    const free = await settled("fay", (await ask("fay", "How do I improve cohesion?")).id);
    expect(last(free)).toMatchObject({ provider: "gemini", localOnly: false });
    // Synthetic Reading has no source policy, so it is local only: the question goes to the local model.
    const r = await reading("fay");
    await r.submit();
    const local = await settled("fay", (await ask("fay", "Explain my mistakes", { context: { type: "practice", id: r.practice } })).id);
    expect(last(local)).toMatchObject({ provider: "local", localOnly: true });
    expect(sent()).not.toContain("harbour town");
    // The conversation now holds an answer about local-only material: it stays here, also without the record.
    await call("fay", `tutor/conversations/${local.id}`, { context: null }, "PUT");
    const next = await settled("fay", (await ask("fay", "Thanks. How do I paraphrase?", { conversation: local.id })).id);
    expect(last(next).provider).toBe("local");
    // In a cloud conversation only Gemini's own earlier answers go back to it: not the learner's old words, and only the short profile line.
    await q("update tutor_messages set content=$2 where conversation_id=$1 and role='user'", [free.id, "MY-EARLIER-WORDS"]);
    await report("fay", { response: "PRIVATE-ESSAY-TEXT" });
    const more = await settled("fay", (await ask("fay", "Give me an example of cohesion.", { conversation: free.id })).id);
    expect(last(more).provider).toBe("gemini");
    expect(sent()).toContain(last(free).content.slice(0, 40));
    expect(sent()).not.toMatch(/MY-EARLIER-WORDS|PRIVATE-ESSAY-TEXT|Scripted summary/);
    // Consent withdrawn while a question waits: it is not sent.
    const { engines: live } = await import("../src/companion/engine");
    const answer = live.cloud?.answer;
    if (!live.cloud || !answer) throw new Error("no cloud engine");
    const calls = cloud.calls.length;
    try {
      live.cloud.answer = async (...args) => {
        await consent("fay", false);
        return answer.apply(live.cloud, args) as never;
      };
      expect(last(await settled("fay", (await ask("fay", "Is this still sent?")).id))).toMatchObject({ status: "failed", error: "unavailable" });
      expect(cloud.calls.length).toBe(calls);
    } finally {
      live.cloud.answer = answer;
      await consent("fay", true);
    }
    // Spoken words need the separate voice consent, even with cloud consent for writing.
    const spoken = await report("fay", { skill: "speaking" });
    expect(last(await settled("fay", (await ask("fay", "How was my answer?", { context: { type: "assessment", id: spoken } })).id)).provider).toBe("local");
    expect(sent()).not.toContain("Private words of fay");
    // The voice consent is read again before sending: withdrawn while the question waits, the words stay here.
    await q("update assessment_jobs set mode='dual' where id=$1", [spoken]);
    const voice = (audioConsent: boolean) => call("fay", "me/ai/audio", { audioConsent }, "PUT");
    await voice(true);
    try {
      live.cloud.answer = async (...args) => {
        await voice(false);
        return answer.apply(live.cloud, args) as never;
      };
      const n = cloud.calls.length;
      expect(last(await settled("fay", (await ask("fay", "And my fluency?", { context: { type: "assessment", id: spoken } })).id))).toMatchObject({ status: "failed", error: "context_gone" });
      expect(cloud.calls.length).toBe(n);
    } finally {
      live.cloud.answer = answer;
    }
    // A report the local reviewer wrote with private references or picture data stays here, although both reviewers took part.
    const mixed = await report("fay", { response: "ANSWER-WITH-PRIVATE-REFERENCES" });
    const cardOf = async () => (await call("fay", "tutor/context", { context: { type: "assessment", id: mixed } })).localOnly;
    for (const [context, here] of [[{ referenceDifferences: [], visual: null }, false], [{ referenceDifferences: ["one"], visual: null }, true], [{ referenceDifferences: [], visual: { cloudEligible: false } }, true], [{ visual: { cloudEligible: true } }, false]] as const) {
      await q("update assessment_jobs set mode='dual', context=$2 where id=$1", [mixed, JSON.stringify(context)]);
      expect(await cardOf()).toBe(here);
    }
    // Without a local model there is no answer about it, and nothing is sent elsewhere instead.
    const { engines } = await import("../src/companion/engine");
    const engine = engines.local;
    engines.local = null;
    try {
      const refused = await call("fay", "tutor/messages", { message: "Explain my mistakes again", context: { type: "practice", id: r.practice } }, "POST", 503);
      expect(refused.error).toContain("only be answered by the AI on this server");
      expect(sent()).not.toContain("harbour town");
    } finally {
      engines.local = engine;
    }
  });

  it("closes everything during an examination, in every conversation, tab and session", async () => {
    const old = await settled("gus", (await ask("gus", "How do I describe a chart?")).id);
    const mine = await report("gus");
    process.env.COMPANION_SCRIPT_MS = "6000"; // the model is still writing when the exam is prepared, also on a busy computer
    const running = await ask("gus", "Explain trends in charts."); // asked before there is an exam
    const stream = events("gus", last(running).id);
    const e = await call<ExamDetail>("gus", "exams", { request: randomUUID(), kind: "full", tier: "exam" });
    expect((await call("gus", "tutor/messages", { message: "One last question?" }, "POST", 409)).error).toContain("a mock exam is ready"); // its papers are chosen: closed already
    await call("gus", `exams/${e.id}/sections/0/start`, {});
    expect((await stream).list.at(-1)?.type).not.toBe("complete"); // the open stream ends without delivering the rest
    process.env.COMPANION_SCRIPT_MS = "500";
    await until(async () => (await q("select status from tutor_messages where id=$1", [last(running).id]))[0].status === "failed", 200);
    expect((await q("select error, content from tutor_messages where id=$1", [last(running).id]))[0]).toMatchObject({ error: "exam_active", content: expect.stringContaining("mock exam") }); // nor is it stored
    // A second browser of the same learner is closed too.
    const token = session.gus;
    await login("gus2");
    const second = await fetch(`${base}/api/auth/sign-in/email`, { method: "POST", headers: { origin, "content-type": "application/json", "x-atlas-client-ip": "192.0.2.200" }, body: JSON.stringify({ email: "gus@example.test", password }) });
    const other = String(second.headers.get("set-cookie")).split(";")[0];
    const closed = async () => {
      for (const cookie of [token, other]) {
        session.gus = cookie;
        for (const [path, body, method] of [
          ["tutor/messages", { message: "What is the answer to question 1?" }, "POST"], ["tutor/messages", { message: "And here?", conversation: old.id }, "POST"], ["tutor/messages", { message: "What does scarce mean?" }, "POST"],
          [`tutor/conversations/${old.id}`, undefined, "GET"], [`tutor/conversations/${old.id}`, { title: "x" }, "PUT"], ["tutor/context", { context: { type: "assessment", id: mine } }, "POST"],
          [`tutor/messages/${last(old).id}/events`, undefined, "GET"], [`tutor/messages/${last(old).id}/retry`, {}, "POST"], [`tutor/messages/${last(old).id}/events?after=1`, undefined, "GET"], ["coaching", undefined, "GET"], [`coaching/exams/${e.id}`, undefined, "GET"], ["coaching/decisions", { key: "x", decision: "accepted" }, "POST"],
          ["speaking/examiner", undefined, "GET"], ["speaking/interviews", { mode: "guided" }, "POST"],
        ] as const) {
          const refused = await call("gus", path, body, method, 409);
          expect(refused.error, path).toMatch(/mock exam/);
        }
      }
      session.gus = token;
      expect((await call<TutorStatus>("gus", "tutor/status")).exam).toBe(true);
    };
    await closed();
    // Another learner is not affected.
    await settled("ann", (await ask("ann", "How do I describe a chart?")).id);
    // Between two sections the examination is still going on.
    await call("gus", `exams/${e.id}/sections/0/submit`, { payload: null });
    await closed();
    // Leaving it alone changes nothing: it is still open, and so are its questions.
    await q("update exam_components set finished=now()-interval '2 hours' where exam_id=$1 and status='submitted'", [e.id]);
    await closed();
    await call("gus", `exams/${e.id}/end`, {});
    expect(await call<ContextCard>("gus", "tutor/context", { context: { type: "exam", id: e.id } })).toMatchObject({ type: "exam", id: e.id });
    await call("gus", `tutor/conversations/${old.id}`); // open again, with everything that was there
    await call("ben", "tutor/context", { context: { type: "exam", id: e.id } }, "POST", 404);
    // A prepared exam closes the tutor before it begins; withdrawing it opens everything.
    const prepared = await call<ExamDetail>("gus", "exams", { request: randomUUID(), kind: "reading", tier: "exam" });
    await call("gus", `tutor/conversations/${old.id}`, undefined, "GET", 409);
    await call("gus", `exams/${prepared.id}/end`, {});
    await call("gus", `tutor/conversations/${old.id}`);
  });

  it("explains a question with its published study note, only after the work is handed in, and says how sure it is", async () => {
    const quote = "It describes an imaginary harbour town whose clock runs a little slow";
    const r = await reading("eve");
    const [exact, section, other] = r.items.map((i) => i.id as string);
    const notes = await Promise.all(([[exact, "exact_substring_match", quote], [section, "section_level_only", quote], [other, "lexical_paraphrase_alignment", "A sentence nobody wrote."]] as const).map(async ([id, m, text]) => readingNote(id, m, text, {}, await placeOf(id))));
    const about = (item: string) => ({ context: { type: "practice", id: r.practice, item } });
    await withPackage(writePackage(f.v, { reading: notes }), async () => {
      await call("eve", "tutor/context", about(exact), "POST", 404); // not handed in: no note, no answer
      await r.submit();
      const card = await call<ContextCard>("eve", "tutor/context", about(exact));
      expect(card.note).toMatchObject({ method: "exact_substring_match", excerpt: quote, humanVerified: false });
      expect(card.note).not.toHaveProperty("passagePosition");
      expect((await call<ContextCard>("eve", "tutor/context", about(section))).note).toMatchObject({ method: "section_level_only", excerpt: null });
      expect((await call<ContextCard>("eve", "tutor/context", about(other))).note).toMatchObject({ method: "section_level_only", excerpt: null }); // not in this text
      expect((await call<ContextCard>("eve", "tutor/context", about(r.items[5].id))).note).toBeNull();
      const d = await settled("eve", (await ask("eve", "Why is my answer wrong?", about(exact))).id);
      expect(last(d).sources?.find((s) => s.kind === "study_note")).toMatchObject({ standing: "teaching_note", localOnly: true, method: "exact_substring_match", excerpt: expect.stringMatching(new RegExp(`^${quote}.*\\.$`)), version: expect.stringMatching(/^synthetic-edu@/) });
      expect(JSON.stringify(d.context)).not.toContain("clock"); // the label is stored, the note is not
      await call("ben", "tutor/context", about(exact), "POST", 404);
      // The note obeys the same gate as the search: a held-out record has none.
      await q("insert into ai_holdout(record) values($1)", [exact]);
      expect((await call<ContextCard>("eve", "tutor/context", about(exact))).note).toBeNull();
      await q("delete from ai_holdout where record=$1", [exact]);
    });
    expect((await call<ContextCard>("eve", "tutor/context", about(exact))).note).toBeNull();
  });

  it("finds every kind of educational material for the right learner, and none of it for the wrong one", async () => {
    const { retrieve } = await import("../src/companion/retrieval");
    const { searchProfile } = await import("../../../packages/ai/retrieval");
    const [item] = await q("select i.id from items i join blocks b on b.v=i.v and b.id=i.group_id join sections s on s.v=b.v and s.id=b.section_id where s.test_id=$1 and i.v=$2 order by i.number limit 1", [f.readingB, f.v]);
    const [heard] = await q("select i.id, s.id section, s.test_id paper from items i join blocks b on b.v=i.v and b.id=i.group_id join sections s on s.v=b.v and s.id=b.section_id join publication p on p.v=i.v where s.audio is not null order by i.id limit 1");
    const [exercise] = await q("select id from wb_textbook_exercises order by id limit 1");
    const eve = await ownerOf("eve"), ben = await ownerOf("ben");
    const place = await placeOf(item.id);
    const listening = { ...contract.listeningExplanation, canonicalResourceId: `listening-item:${heard.id}`, sourceEvidenceRef: { ...contract.listeningExplanation.sourceEvidenceRef, recordId: heard.id, sectionId: heard.section, paperId: heard.paper } };
    const kinds = {
      reading: chunkFor(item.id, "reading_explanation"),
      listening: chunkFor(heard.id, "listening_explanation"),
      textbook: chunkFor(exercise.id, "textbook", { source: "commercial-textbook-intel", skill: "grammar" }),
      writing: originalChunk("w1", "writing_guidance", { skill: "writing" }),
      speaking: originalChunk("s1", "speaking_coaching", { skill: "speaking", locator: "p10c:speaking:guided_coaching:all" }),
      grammar: originalChunk("g1", "grammar_remediation", { skill: "grammar" }),
      vocabulary: originalChunk("v1", "vocabulary_remediation", { skill: "vocabulary" }),
      pattern: originalChunk("p1", "remediation_pattern", { skill: "writing" }),
      mock: originalChunk("m1", "speaking_coaching", { skill: "speaking", locator: "p10c:speaking:ordinary_mock_interview:all" }),
      strict: originalChunk("x1", "speaking_coaching", { skill: "speaking", locator: "p10c:speaking:strict_exam_certified:all" }),
    };
    const names = Object.keys(kinds);
    await withPackage(writePackage(f.v, { reading: [readingNote(item.id, "section_level_only", null, {}, place)], listening: [listening], chunks: Object.values(kinds) }), async (ids) => {
      const named = (found: { id: string }[]) => found.map((p) => names[ids.indexOf(p.id)]).filter(Boolean).sort();
      const at = (owner: string) => ({ owner, subject: owner, cloudConsent: false, localOnly: true });
      const byId = async (authority: ReturnType<typeof at>, external: boolean) => {
        const parts = [ids.slice(0, 8), ids.slice(8)]; // one request may name eight
        return named((await Promise.all(parts.map((some) => retrieve({ query: "", authority, external, ids: some }, undefined, 20)))).flat());
      };
      const direct = (owner = eve) => byId(at(owner), false);
      const ranked = async (owner = eve, skill?: string) => named(await retrieve({ query: "Synthetic lighthouse keepers", authority: at(owner), external: false }, skill, 20));
      const always = ["grammar", "pattern", "speaking", "vocabulary", "writing"];
      expect(await direct()).toEqual(always);
      expect(await ranked()).toEqual(expect.arrayContaining(always));
      // A Writing question reaches the grammar and vocabulary lessons too.
      expect(await ranked(eve, "writing")).toEqual(expect.arrayContaining(["grammar", "pattern", "vocabulary", "writing"]));
      // Nobody asks the index itself without saying who is asking.
      expect(named(await searchProfile("general_tutor", "Synthetic lighthouse keepers", { external: false }, 20))).toEqual([]);

      // Each explanation opens with the learner's own marked work, for that learner alone.
      const r = await reading("eve", f.readingB);
      expect(await direct()).toEqual(always); // begun is not handed in
      await r.submit();
      expect(await direct()).toEqual([...always, "reading"].sort());
      expect(await ranked()).toContain("reading");
      expect(await direct(ben)).toEqual(always);
      const [p] = await q("insert into practices(owner,v,skill,mode,status,finished) values($1,$2,'listening','practice','completed',now()) returning id", [eve, f.v]);
      await q("insert into selections(session_id,v,entity,ordinal) values($1,$2,$3,0)", [p.id, f.v, heard.section]);
      expect(await direct()).not.toContain("listening"); // finished, but nothing was handed in
      await q("insert into submissions(session_id,payload,result) values($1,'{}','{}')", [p.id]);
      expect(await direct()).toContain("listening");
      expect(await direct()).not.toContain("textbook"); // a lesson with its answer waits for the learner's own try
      await q("insert into wb_exercise_attempts(owner,exercise_id,response) values($1,$2,'{}')", [eve, exercise.id]);
      expect(await direct()).toContain("textbook");
      expect(await direct(ben)).toEqual(always);

      // One condition at a time, each with its undo.
      const everything = await direct();
      await q("insert into versions(v,manifest) values('older','{}') on conflict do nothing");
      const denied = async (change: string, values: unknown[], undo: string, undoValues: unknown[], left: string[]) => {
        await q(change, values);
        try {
          expect(await direct(), change).toEqual(left);
          expect((await ranked()).filter((n) => !left.includes(n)), change).toEqual([]);
        } finally {
          await q(undo, undoValues);
        }
        expect(await direct(), `after ${change}`).toEqual(everything);
      };
      const without = (...n: string[]) => everything.filter((x) => !n.includes(x));
      const of = (n: string) => ids[names.indexOf(n)];
      await denied("insert into ai_holdout(record) values($1)", [item.id], "delete from ai_holdout where record=$1", [item.id], without("reading"));
      await denied("update knowledge_chunks set content=content||' changed' where id=$1", [of("grammar")], "update knowledge_chunks set content=$2 where id=$1", [of("grammar"), kinds.grammar.content], without("grammar"));
      await denied("update knowledge_chunks set v='older' where id=$1", [of("writing")], "update knowledge_chunks set v=$2 where id=$1", [of("writing"), f.v], without("writing"));
      await denied("update knowledge_chunks set permission='cloud_eligible_public' where id=$1", [of("reading")], "update knowledge_chunks set permission='local_only_commercial' where id=$1", [of("reading")], without("reading"));
      // Work that is no longer finished. (Another edition: the database itself refuses one practice with two.)
      await denied("update practices set status='in_progress' where id=$1", [p.id], "update practices set status='completed' where id=$1", [p.id], without("listening"));
      await login("hal");
      const hal = await ownerOf("hal");
      expect(await direct(hal)).toEqual(always);
      await q(`update "user" set status='disabled' where id=$1`, [hal]);
      await expect(direct(hal)).rejects.toThrow();

      // "Publish revision" gives the catalogue a new name. The notes stay, except those of a section it changed.
      const revise = async (v: string) => {
        await q("insert into versions(v,manifest) values($1,$2)", [v, JSON.stringify({ curated: { origin: f.v, base: f.v } })]);
        for (const t of ["sources", "assets", "documents", "canonical", "prompts", "papers", "sections", "blocks", "items"]) {
          const [{ list }] = await q("select string_agg(quote_ident(column_name),',' order by ordinal_position) list from information_schema.columns where table_schema='public' and table_name=$1 and column_name<>'v'", [t]);
          await q(`insert into ${t}(v,${list}) select $1,${list} from ${t} where v=$2`, [v, f.v]);
        }
        await q("update publication set v=$1", [v]);
      };
      try {
        await revise("curated-notes");
        expect(await direct()).toEqual(everything); // the work was handed in before the revision
        expect(await direct(ben)).toEqual(always);
        const changed = async (change: string, undo: string, id: string, left: string[]) => {
          await q(change, [id]);
          expect(await direct(), change).toEqual(left);
          await q(undo, [id]);
          expect(await direct(), undo).toEqual(everything);
        };
        await changed("update items set answer=answer||' (corrected)' where v='curated-notes' and id=$1", "update items i set answer=o.answer from items o where i.v='curated-notes' and i.id=$1 and o.id=i.id and o.v<>i.v", item.id, without("reading"));
        await changed("update sections set transcript=coalesce(transcript,'')||' corrected' where v='curated-notes' and id=$1", "update sections s set transcript=o.transcript from sections o where s.v='curated-notes' and s.id=$1 and o.id=s.id and o.v<>s.v", heard.section, without("listening"));
        await q("insert into versions(v,manifest) values('another-import','{}')");
        await q("update publication set v='another-import'");
        expect(await direct()).toEqual([]); // nobody reviewed the notes against that edition
      } finally {
        await q("update publication set v=$1", [f.v]);
      }
      expect(await direct()).toEqual(everything);

      // Commercial and unapproved material never goes to an external provider, whatever the learner allows.
      const cloud = { owner: eve, subject: eve, cloudConsent: true, localOnly: false };
      await consent("eve", true);
      expect(await byId(cloud, true)).toEqual([]);
      await consent("eve", false);

      // A strict exam closes everything, in every session, and an unverifiable package opens nothing.
      const exam = await call<ExamDetail>("eve", "exams", { request: randomUUID(), kind: "reading", tier: "exam" });
      const { educationGate } = await import("../src/companion/education");
      const asked = { external: false, cloudConsent: false, localOnly: true };
      expect((await educationGate(eve, asked)).ids.size).toBe(0);
      expect((await educationGate(ben, asked)).ids.size).toBe(always.length);
      await call("eve", `exams/${exam.id}/end`, {});
      expect(await direct()).toEqual(everything);
      const pin = process.env.EDUCATION_TEST_PIN;
      delete process.env.EDUCATION_TEST_PIN;
      expect(await direct()).toEqual([]);
      process.env.EDUCATION_TEST_PIN = pin;
      const root = process.env.EDUCATION_PACKAGE_ROOT;
      delete process.env.EDUCATION_PACKAGE_ROOT;
      expect(await direct()).toEqual([]);
      process.env.EDUCATION_PACKAGE_ROOT = root;
      await expect(retrieve({ query: "x", authority: { ...at(eve), subject: "someone" }, external: false })).rejects.toThrow();
      await expect(retrieve({ query: "x", authority: at(eve), external: true })).rejects.toThrow();
    });
  });

  it("leads an interview, recovers its place, and hands it to the existing pipeline", async () => {
    const lobby = await call<InterviewLobby>("eve", "speaking/examiner");
    expect(lobby.topics.length).toBeGreaterThan(10);
    expect(lobby.recording).toBe(true);
    const start = await call<Interview>("eve", "speaking/interviews", { mode: "guided", topic: lobby.topics[0] });
    expect(start).toMatchObject({ mode: "guided", part: 1, phase: "intro", topic: lobby.topics[0] });
    expect(start.parts.every((p) => p.coaching?.tips.length)).toBe(true);
    const path = `speaking/interviews/${start.id}`;
    let now = start;
    const move = async (action: string, status = 200) => {
      const r = await call<Interview>("eve", `${path}/move`, { action, revision: now.revision }, "POST", status);
      if (status === 200) now = r;
      return r;
    };
    await call("ben", path, undefined, "GET", 404);
    await call("ben", `${path}/move`, { action: "begin", revision: 0 }, "POST", 404);
    await move("begin");
    await call("eve", `${path}/move`, { action: "next", revision: 0 }, "POST", 409); // an old window
    await move("next");
    expect(await call<Interview>("eve", path)).toMatchObject({ part: 1, question: 1, phase: "ask" }); // a reload continues here
    await move("finish_part", 409);
    await record("eve", now.practice, 0);
    await move("finish_part");
    expect(now).toMatchObject({ part: 2, phase: "intro" });
    await move("begin");
    expect(now.phase).toBe("prepare");
    expect(now.prepareLeft).toBeGreaterThan(55);
    await q("update speaking_interviews set phase_started=now()-interval '20 seconds' where id=$1", [now.id]);
    expect((await call<Interview>("eve", path)).prepareLeft).toBeLessThan(41); // the minute is the server's
    await move("ready");
    await record("eve", now.practice, 1);
    await move("finish_part");
    await move("begin");
    await move("skip_part");
    expect(now.phase).toBe("done");
    // The ordinary practice was handed in: the two recorded parts can be assessed, the skipped one cannot.
    expect((await q("select status from practices where id=$1", [now.practice]))[0].status).toBe("completed");
    const job = await call("eve", "assessments", { session: now.practice, ordinal: 0 });
    await call("eve", "assessments", { session: now.practice, ordinal: 2 }, "POST", 400);
    const after = await call<Interview>("eve", path);
    expect(after.parts[0].assessment?.id).toBe(job.id);
    expect((await call("eve", "assessments", { session: now.practice, ordinal: 0 })).id).toBe(job.id); // never twice
    await call("eve", `${path}/move`, { action: "begin", revision: after.revision }, "POST", 409);
    await call("eve", `assessments/${job.id}/cancel`, {});
  });

  it("gives no help in a mock interview, shows only the part reached, and makes no band claim", async () => {
    const i = await call<Interview>("eve", "speaking/interviews", { mode: "interview" });
    expect(i.parts.every((p) => p.coaching === null && p.questions.length === 0 && p.cue === null)).toBe(true);
    const begun = await call<Interview>("eve", `speaking/interviews/${i.id}/move`, { action: "begin", revision: 0 });
    expect(begun.parts[0].questions.length).toBeGreaterThan(2);
    expect(begun.parts[1].cue).toBeNull();
    expect(JSON.stringify(begun)).not.toMatch(/band/i);
    // Ended without a recording: withdrawn, so it is not counted as practice.
    const ended = await call<Interview>("eve", `speaking/interviews/${i.id}/end`, {});
    expect(ended.phase).toBe("done");
    expect((await q("select status from practices where id=$1", [i.practice]))[0].status).toBe("abandoned");
  });

  it("calls mistakes of one session, or one answer marked twice, no pattern", async () => {
    await login("noa");
    const noa = await ownerOf("noa");
    for (const paper of [f.readingA, f.readingB]) await (await reading("noa", paper)).submit();
    const [first] = await q("select id from practices where owner=$1 order by started limit 1", [noa]);
    await q(`update submissions s set result = jsonb_set(result, '{details}', (select jsonb_agg(d || jsonb_build_object('correct', s.session_id<>$2)) from jsonb_array_elements(s.result->'details') d)) from practices p where p.id=s.session_id and p.owner=$1`, [noa, first.id]);
    const { stepFor } = await import("../src/companion/coaching");
    const { loadEvidence, loadProfile } = await import("../src/learning/store");
    await withPackage(writePackage(f.v, { patterns: [contract.remediationPattern] }), async () => {
      const x = (await loadEvidence(noa, await loadProfile(noa))).competencies.find((k) => k.id === "reading.verification");
      expect(x).toMatchObject({ sources: 2, measure: { missedIn: 1 } });
      const s = x && (await stepFor(noa, x));
      expect(s?.remediation).toMatchObject({ standing: "observation", basis: expect.stringContaining("An early sign") });
    });
  });

  it("suggests one next step from real evidence, and changes the plan only when asked", async () => {
    const fresh = await call<Coaching>("cat", "coaching");
    expect(fresh.step).toMatchObject({ confidence: "limited", key: "start.reading", evidence: [] });
    expect(fresh.step?.why).toContain("not enough");
    for (const paper of [f.readingA, f.readingB]) await (await reading("cat", paper)).submit();
    // Two papers where every True/False/Not Given was wrong: a real weakness with its evidence.
    await q(`update submissions s set result = jsonb_set(result, '{details}', (select jsonb_agg(case when b.kind in ('TFNG','YNNG') then d || '{"correct":false}' else d || '{"correct":true}' end) from jsonb_array_elements(s.result->'details') d join items i on i.id=d->>'id' join blocks b on b.v=i.v and b.id=i.group_id where i.v=$2)) from practices p where p.id=s.session_id and p.owner=$1`, [await ownerOf("cat"), f.v]);
    let c = null as unknown as Coaching;
    await withPackage(writePackage(f.v, { patterns: [contract.remediationPattern] }), async () => {
      c = await call<Coaching>("cat", "coaching");
    });
    // The catalogue's own words and thresholds, over two separate papers.
    expect(c.step?.remediation).toMatchObject({ pattern: "reading-tfng-false-vs-ng", standing: "pattern", basis: expect.stringContaining("2 separate sessions"), followUp: contract.remediationPattern.measurableFollowUp });
    expect(c.step).toMatchObject({ key: "reading.verification", kind: "practice", skill: "reading", href: expect.stringContaining("type=verification") });
    expect(c.step?.evidence.length).toBeGreaterThan(0);
    expect(c.others.length).toBeLessThanOrEqual(3);
    // One AI estimate is not called a settled weakness.
    await report("cat", { band: 4 });
    const all = await call<Coaching>("cat", "coaching");
    const writing = [all.step, ...all.others].find((s) => s?.key === "writing.coherence");
    if (writing) expect(writing).toMatchObject({ confidence: "limited", remediation: null });

    await call("cat", "learning/plan", {});
    const rowsOf = async () => q("select id::text, key, status, day::text from learning_activities where owner=$1 order by id::text", [await ownerOf("cat")]);
    const before = await rowsOf();
    const seen = await call("cat", "coaching/decisions", { key: "reading.verification", decision: "accepted" });
    expect(seen).toMatchObject({ scheduled: false, href: expect.stringContaining("/exams?skill=reading") });
    expect(await rowsOf()).toEqual(before); // accepted without scheduling: the plan is untouched
    expect(seen.coaching.step?.key).not.toBe("reading.verification");
    const next = seen.coaching.step as NonNullable<Coaching["step"]>;
    const dismissed = await call("cat", "coaching/decisions", { key: next.key, decision: "dismissed" });
    expect([dismissed.coaching.step, ...dismissed.coaching.others].some((s) => s?.key === next.key)).toBe(false);
    const planned = [dismissed.coaching.step, ...dismissed.coaching.others].find((s) => s?.plan);
    if (planned) {
      const added = await call("cat", "coaching/decisions", { key: planned.key, decision: "accepted", schedule: true });
      expect(added.scheduled).toBe(true);
      const after = await rowsOf();
      expect(after).toHaveLength(before.length + 1);
      for (const b of before) expect(after).toContainEqual(b); // nothing that was there has changed
      // The same click again, after a lost response, adds nothing more.
      await q("update coaching_decisions set created=created-interval '4 days' where owner=$1 and key=$2", [await ownerOf("cat"), planned.key]);
      const twice = await Promise.all([1, 2].map(() => call("cat", "coaching/decisions", { key: planned.key, decision: "accepted", schedule: true })));
      expect(twice.map((t) => t.message)).toEqual([added.message, added.message]);
      expect(await rowsOf()).toHaveLength(before.length + 1);
    }
    // The same skill answered on other evidence, as a mock review does, does not bring a dismissed step back.
    await q("insert into coaching_decisions(owner, key, decision, evidence, recommendation) values($1,$2,'dismissed','other evidence','{}')", [await ownerOf("cat"), next.key]);
    const still = await call<Coaching>("cat", "coaching");
    expect([still.step, ...still.others].some((s) => s?.key === next.key)).toBe(false);
    await call("cat", "coaching/decisions", { key: "no.such.step", decision: "accepted" }, "POST", 404);
  });

  it("reviews a finished mock with what is known, without starting another assessment", async () => {
    const e = await call<ExamDetail>("fay", "exams", { request: randomUUID(), kind: "reading", tier: "exam" });
    const s = await call<ExamDetail>("fay", `exams/${e.id}/sections/0/start`, {});
    const key = new Map((await q("select id, answer from items where v=$1", [f.v])).map((r) => [r.id, r.answer]));
    const items = s.active?.content.sections.flatMap((x) => x.groups.flatMap((g) => g.items)) ?? [];
    const jobs = (await q("select count(*)::int n from assessment_jobs"))[0].n;
    await call("fay", `exams/${e.id}/sections/0/submit`, { payload: { kind: "objective", answers: Object.fromEntries(items.map((i, n) => [i.id, { kind: "text", value: n < 13 ? key.get(i.id) : "not this" }])) } });
    const r = await call<ExamReview>("fay", `coaching/exams/${e.id}`);
    expect(r).toMatchObject({ complete: true, pending: null, objective: [{ skill: "reading", raw: 13, maximum: 40 }] });
    expect(r.objective[0].weakest).toMatch(/0 of/);
    expect(r.steps[0]).toMatchObject({ kind: "practice", skill: "reading" });
    // A paper left blank is about time: no question type is called weak.
    const b = await call<ExamDetail>("fay", "exams", { request: randomUUID(), kind: "reading", tier: "exam" });
    await call("fay", `exams/${b.id}/sections/0/start`, {});
    await call("fay", `exams/${b.id}/sections/0/submit`, { payload: null });
    const blank = await call<ExamReview>("fay", `coaching/exams/${b.id}`);
    expect(blank.objective[0].weakest).toBeNull();
    expect(blank.steps).toMatchObject([{ key: "reading.finishing", confidence: "limited" }]);
    await call("fay", "tutor/context", { context: { type: "exam", id: e.id } });
    expect((await q("select count(*)::int n from assessment_jobs"))[0].n).toBe(jobs);
    await call("ben", `coaching/exams/${e.id}`, undefined, "GET", 404);
    const done = await call("fay", "coaching/decisions", { key: r.steps[0].key, decision: "dismissed", exam: e.id });
    expect(done.scheduled).toBe(false);
    expect((await call<ExamReview>("fay", `coaching/exams/${e.id}`)).steps.some((x) => x.key === r.steps[0].key)).toBe(false);
  });

  it("keeps its rules in the gaps between one step and the next", async () => {
    const { engines } = await import("../src/companion/engine");
    const local = engines.local, answer = local?.answer;
    if (!local || !answer) throw new Error("no local engine");
    const spent = async () => (await q("select count(*)::int n from ai_usage"))[0].n as number;
    await login("ida");
    const ida = await ownerOf("ida");

    // An assessment takes the local model after the wait has ended: nothing was sent, so the question waits again.
    const holder = await store.pool.connect();
    await holder.query("select pg_advisory_lock(55002)");
    const before = await spent();
    const a = await ask("ida", "Is the model free?");
    await until(async () => (await q("select stage from tutor_messages where id=$1", [last(a).id]))[0].stage === "queued");
    expect(await spent()).toBe(before);
    await holder.query("select pg_advisory_unlock(55002)");
    holder.release();
    expect(last(await settled("ida", a.id))).toMatchObject({ status: "complete", attempt: 1 });
    expect(await spent()).toBe(before + 1);

    // A question meant for this server stays here although its answer failed and the learner now allows the cloud.
    const { ProviderError } = await import("../../../packages/ai");
    let kept: TutorDetail;
    try {
      local.answer = async () => { throw new ProviderError("local", "timeout", "x"); };
      kept = await settled("ida", (await ask("ida", "Something private")).id);
    } finally {
      local.answer = answer;
    }
    await consent("ida", true);
    expect(last(await settled("ida", (await ask("ida", "And now?", { conversation: kept.id })).id)).provider).toBe("local");
    await consent("ida", false);

    // Deleting a conversation gives no question back, and its request is not answered a second time.
    const request = randomUUID();
    const gone = await settled("ida", (await ask("ida", "Delete me", { requestId: request })).id);
    const remaining = (await call<TutorStatus>("ida", "tutor/status")).remaining;
    const paid = await spent();
    await call("ida", `tutor/conversations/${gone.id}`, undefined, "DELETE");
    expect((await call<TutorStatus>("ida", "tutor/status")).remaining).toBe(remaining);
    await ask("ida", "Delete me", { requestId: request }, 404);
    expect(await spent()).toBe(paid);

    // Material withdrawn, or an exam opened, between the search and the sending: nothing is sent. Also with the companion off.
    const lesson = originalChunk("late", "writing_guidance", { skill: "writing", content: "Synthetic zeppelin overview lesson." });
    await withPackage(writePackage(f.v, { chunks: [lesson] }), async ([id]) => {
      const during = async (change: () => Promise<unknown>) => {
        const n = await spent();
        try {
          local.answer = async (...args) => {
            await change();
            return answer.apply(local, args) as never;
          };
          const d = await settled("ida", (await ask("ida", "Zeppelin?")).id);
          expect(await spent()).toBe(n);
          return last(d);
        } finally {
          local.answer = answer;
        }
      };
      const found = await settled("ida", (await ask("ida", "Zeppelin?")).id);
      expect(last(found).sources?.map((x) => x.id)).toContain(id);
      expect(await during(() => q("update knowledge_chunks set content='withdrawn' where id=$1", [id]))).toMatchObject({ status: "failed", error: "context_gone" });
      await indexPackage(String(process.env.EDUCATION_PACKAGE_ROOT), q);
      settings.enabled = false;
      try {
        expect(await during(() => q("insert into ai_holdout(record) values('late')"))).toMatchObject({ status: "failed" });
        await q("delete from ai_holdout where record='late'");
        let exam = "";
        const { sitting } = await import("../src/companion/guard");
        const n = await spent();
        local.answer = async (...args) => {
          exam = (await call<ExamDetail>("ida", "exams", { request: randomUUID(), kind: "reading", tier: "exam" })).id;
          return answer.apply(local, args) as never;
        };
        const asked = await ask("ida", "Zeppelin?");
        await until(async () => (await q("select status from tutor_messages where id=$1", [last(asked).id]))[0].status === "failed");
        local.answer = answer;
        expect(await spent()).toBe(n);
        expect(await sitting(ida)).not.toBeNull();
        await call("ida", "tutor/conversations", undefined, "GET", 409); // the titles are closed too
        await call("ida", `exams/${exam}/end`, {});
      } finally {
        local.answer = answer;
        settings.enabled = true;
      }
    });

    // What was learned from feedback kept on this server is kept here as well, in a summary too.
    const { resolve } = await import("../src/companion/contexts");
    const { reads } = await import("../src/companion/types");
    await report("ida", { band: 4 });
    await call("ida", "learning/plan", {});
    const plan = async () => (await resolve(ida, f.v, { type: "plan", id: "current" }, { audioConsent: false }, reads)).evidence.map((e) => [e.id, e.visibility]);
    expect(await plan()).toEqual([["plan", "cloud"], ["plan:reasons", "local"]]);
    await q("update assessment_jobs set mode='dual' where owner=$1", [ida]);
    expect(await plan()).toEqual([["plan", "cloud"], ["plan:reasons", "cloud"]]);
  });

  it("obeys the daily limit, counting retries", async () => {
    const limit = ai.config.AI_USER_DAILY_TUTOR_MESSAGES;
    const used = limit - (await call<TutorStatus>("ben", "tutor/status")).remaining;
    try {
      ai.config.AI_USER_DAILY_TUTOR_MESSAGES = used + 2;
      const a = await ask("ben", "First question today");
      await call("ben", `tutor/conversations/${a.id}/cancel`, {});
      await call("ben", `tutor/messages/${last(a).id}/retry`, {});
      await settled("ben", a.id);
      expect((await ask("ben", "One too many", {}, 429) as unknown as { error: string }).error).toContain("limit");
    } finally {
      ai.config.AI_USER_DAILY_TUTOR_MESSAGES = limit;
    }
  });

  it("sends tutor questions to Gemini only after the notice that names them, and leaves the earlier agreement to Writing", async () => {
    const [{ id }] = await q("select id from \"user\" where name = 'dan' or email like 'dan@%' limit 1");
    const { assertTutorAccess } = await import("../../../packages/ai/tutor");
    await consent("dan", true);
    expect(await call("dan", "me/ai")).toMatchObject({ cloudConsent: true, tutorConsent: true });
    expect((await call<TutorStatus>("dan", "tutor/status")).route).toBe("cloud");
    await assertTutorAccess(id, true);
    // The agreement of 17 December: "I agree to send my Writing answers to Google Gemini for review."
    await q("update learner_ai_preferences set cloud_consent_version = 'cloud-2026-12-17' where owner = $1", [id]);
    expect(await call("dan", "me/ai")).toMatchObject({ mode: "dual", cloudConsent: true, tutorConsent: false });
    expect((await call<TutorStatus>("dan", "tutor/status")).route).toBe("local");
    await expect(assertTutorAccess(id, true)).rejects.toThrow("restricted");
    await assertTutorAccess(id, false);
    // Any other version is no agreement at all.
    await q("update learner_ai_preferences set cloud_consent_version = 'cloud-2025-01-01' where owner = $1", [id]);
    expect(await call("dan", "me/ai")).toMatchObject({ cloudConsent: false, tutorConsent: false });
    await consent("dan", false);
  });

  it("answers with the model on this server while Gemini rests, says until when, and goes back afterwards", async () => {
    const before = await call<{ mode: string; cloudConsent: boolean }>("gus", "me/ai");
    await call("gus", "me/ai", { mode: "dual", cloudConsent: true }, "PUT");
    expect(await call("gus", "tutor/status")).toMatchObject({ route: "cloud", geminiPause: null });
    await q("insert into ai_usage(provider,model,purpose,status,reserved_usd,actual_usd,settled) values('gemini','test','test','settled',1.95,1.95,now())");
    expect(await call("gus", "tutor/status")).toMatchObject({ route: "local", geminiPause: { until: new Date(new Date().setUTCHours(24, 0, 0, 0)).toISOString(), reason: "day" } });
    const a = await ask("gus", "How long should an introduction be?");
    expect(last(await settled("gus", a.id))).toMatchObject({ status: "complete", provider: "local" });
    await q("delete from ai_usage where model='test' and purpose='test'");
    expect(await call("gus", "tutor/status")).toMatchObject({ route: "cloud", geminiPause: null });
    const b = await ask("gus", "And how long should a conclusion be?");
    expect(last(await settled("gus", b.id))).toMatchObject({ status: "complete", provider: "gemini" });
    await call("gus", "me/ai", { mode: before.mode, cloudConsent: before.cloudConsent }, "PUT");
    // Nobody is told about a limit of something they do not use.
    await q("insert into ai_usage(provider,model,purpose,status,reserved_usd,actual_usd,settled) values('gemini','test','test','settled',1.95,1.95,now())");
    if (!before.cloudConsent) expect(await call("gus", "tutor/status")).toMatchObject({ route: "local", geminiPause: null });
    await q("delete from ai_usage where model='test' and purpose='test'");
  });

  it("gives every account the same with * in both lists, one created a moment ago included, without a restart", async () => {
    await login("newcomer");
    const [a, b] = [await call("ann", "me/ai"), await call("newcomer", "me/ai")];
    const what = (p: Record<string, unknown>) => ({ writing: p.enabled, speaking: p.speakingAudio, tutor: p.tutor, limits: p.limits });
    expect(what(b)).toEqual(what(a));
    expect(b).toMatchObject({ enabled: true, speakingAudio: true, tutor: true, cloudConsent: false, tutorConsent: false, audioConsent: false });
    expect(await call<TutorStatus>("newcomer", "tutor/status")).toMatchObject({ available: true, companion: true, route: "local" });
    await call("newcomer", "coaching");
    await call("newcomer", "speaking/examiner");
  });

  it("can be given to chosen learners: the others see neither the companion nor a tutor, and keep their assessments", async () => {
    const [{ id }] = await q(`select id from "user" where email like 'ann@%' or name = 'ann' limit 1`);
    const everyone = ai.config.COMPANION_USERS;
    ai.config.COMPANION_USERS = [id];
    try {
      expect(await call<TutorStatus>("ann", "tutor/status")).toMatchObject({ companion: true, available: true });
      expect(await call<TutorStatus>("ben", "tutor/status")).toMatchObject({ companion: false, available: false });
      for (const [path, body] of [["coaching", undefined], ["speaking/examiner", undefined], ["speaking/interviews", { mode: "guided" }], ["tutor/context", { context: { type: "plan", id: "current" } }]] as const) await call("ben", path, body, body ? "POST" : "GET", 503);
      expect([403, 503]).toContain((await fetch(`${base}/api/v1/tutor/messages`, { method: "POST", headers: { origin, cookie: session.ben, "content-type": "application/json" }, body: JSON.stringify({ message: "May I ask?" }) })).status);
      expect((await call("ben", "me/ai")).writing).toBe((await call("ann", "me/ai")).writing);
      ai.config.COMPANION_USERS = []; // nobody is the default
      expect(await call<TutorStatus>("ann", "tutor/status")).toMatchObject({ companion: false, available: false });
    } finally {
      ai.config.COMPANION_USERS = everyone;
    }
  });

  it("stays switched off by default: the tutor works as before and the rest is closed", async () => {
    settings.enabled = false;
    try {
      expect((await call<TutorStatus>("ann", "tutor/status")).companion).toBe(false);
      for (const [path, body] of [["coaching", undefined], ["speaking/examiner", undefined], ["speaking/interviews", { mode: "guided" }], ["tutor/context", { context: { type: "plan", id: "current" } }]] as const) await call("ann", path, body, body ? "POST" : "GET", 503);
      const d = await settled("ann", (await ask("ann", "Does the old tutor still answer?")).id);
      expect(last(d)).toMatchObject({ status: "complete", provider: "local" });
      await call("ann", `tutor/messages/${last(d).id}/retry`, {}, "POST", 503);
    } finally {
      settings.enabled = true;
    }
  });
});
