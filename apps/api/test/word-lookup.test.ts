/**
 * Word look-up on a disposable clone of the catalogue: the simple dictionary, what a learner may look up,
 * and what may be sent to Google. The translator is a stand-in on this machine; nothing real is ever called.
 */
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Card, OwnWord, WordLookUp, WordTranslation } from "../../../packages/contracts";
import { phase10Target } from "./phase10-target";
import { entry, synset, wordnet } from "./wordnet-file";

const enabled = Boolean(process.env.PHASE10_TEST_DATABASE_URL);
const word = (w: string, gloss: string, forms: string[] = [], pos = "noun") => JSON.stringify({ word: w, pos, lang_code: "en", forms: [w, ...forms].map((form) => ({ form })), senses: [{ glosses: [gloss] }] });
const DICTIONARY = [
  word("policy", "A policy is a plan of what to do.", ["policies"]),
  word("policies", "The plural form of policy; more than one (kind of) policy."),
  word("reluctant", "If you are reluctant to do something, you do not want to do it.", [], "adj"),
  word("leaf", "A leaf is a flat green part of a plant.", ["leaves"]),
  word("leave", "If you leave, you go away.", ["leaves", "left"], "verb"),
  word("learner", "A learner is a person who is learning.", ["learners"]),
  word("saw", "A saw is a tool with sharp teeth."),
  word("see", "If you see something, you notice it with your eyes.", ["saw", "seen"], "verb"),
  word("take into account", "To think about something when you decide.", [], "verb"),
];
const WORDNET = wordnet(
  entry("policy", "n", ["p1"]),
  entry("policy change", "n", ["p2"]),
  entry("leaving", "n", ["l1"]),
  entry("crucial", "a", ["c1"]),
  entry("crucially", "r", ["c2"], { adjective: "crucial-c1" }),
  entry("reluctantly", "r", ["r1"], { adjective: "reluctant-r2" }),
  entry("reluctant", "a", ["r2"]),
  entry("hamper", "n", ["h1"]),
  entry("hamper", "v", ["h2"]),
  entry("forsake", "v", ["f1"], { forms: ["forsaken"] }),
  entry("Moor", "n", ["m1"]),
  entry("moor", "n", ["m2"]),
  synset("m1", "one of a people of North Africa"),
  synset("m2", "open land with heather"),
  synset("p1", "a line of argument"),
  synset("p2", "a new plan"),
  synset("l1", "the act of departing"),
  synset("c1", "of extreme importance"),
  synset("c2", "to a crucial degree"),
  synset("r1", "with reluctance"),
  synset("r2", "unwillingness to do something"),
  synset("h1", "a basket usually with a cover"),
  synset("h2", "prevent the progress of", ["The rain hampered us"]),
  synset("f1", "leave someone who needs you"),
);
async function* lines(list: string[]) {
  yield* list;
}

describe.skipIf(!enabled)("word look-up", () => {
  let admin: Pool;
  let store: typeof import("../../../packages/database");
  let dictionary: typeof import("../src/words/dictionary");
  let translate: typeof import("../src/words/translate");
  let corrections: typeof import("../src/words/corrections");
  let app: INestApplication, base: string, google: Server;
  /** Everything the stand-in for Google was sent, and how it behaves. */
  const sent: { path: string; key: unknown; body: { q: string[] } & Record<string, unknown> }[] = [];
  let behaviour: "answers" | "fails" | "hangs" = "answers";
  const KEY = "test-key-that-must-stay-secret";
  const session: Record<string, string> = {};
  const origin = String(process.env.AUTH_BASE_URL);
  const database = `atlas_test_words_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
  const q = (text: string, values: unknown[] = []) => store.pool.query(text, values).then((r) => r.rows);

  async function login(name: string) {
    const password = randomUUID();
    for (const action of ["sign-up", "sign-in"]) {
      const r = await fetch(`${base}/api/auth/${action}/email`, { method: "POST", headers: { origin, "content-type": "application/json", "x-atlas-client-ip": `192.0.2.${Object.keys(session).length + 1}` }, body: JSON.stringify({ name, email: `${name}@example.test`, password }) });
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
  const lookUp = (who: string, text: string) => call<WordLookUp>(who, "words/look-up", { text });
  const inVietnamese = (who: string, text: string) => call<WordTranslation>(who, "words/translate", { text });
  const ownerOf = async (name: string) => (await q('select id from "user" where email=$1', [`${name}@example.test`]))[0].id as string;
  const entryOf = async (text: string) => (await q("select v.id from vocabulary v join publication p on p.v=v.v where v.word=$1 order by v.id limit 1", [text]))[0].id as string;
  async function withExam(who: string, tier: string, run: () => Promise<void>) {
    const [e] = await q("insert into exams(owner,request,kind,tier,timing,v,seed,generator,composition,status) select $1,$2,'reading',$3,$4,v,'seed',1,'{}','ready' from publication returning id", [await ownerOf(who), randomUUID(), tier, tier === "exam" ? "strict" : "timed"]);
    try {
      await run();
    } finally {
      await q("delete from exams where id=$1", [e.id]);
    }
  }

  beforeAll(async () => {
    const url = phase10Target(process.env.PHASE10_TEST_DATABASE_URL);
    admin = new Pool({ connectionString: new URL("/postgres", url).href });
    await admin.query(`create database ${database} template atlas_p9_catalogue`);
    url.pathname = `/${database}`;
    Object.assign(process.env, { DATABASE_URL: url.href, ASSET_ROOT: mkdtempSync(join(tmpdir(), "atlas-words-")), ALLOW_SIGNUP: "true" });
    store = await import("../../../packages/database");
    expect((await q("select current_database() db"))[0].db).toBe(database);
    await (await import("../../../packages/database/migrate")).migrate();
    dictionary = await import("../src/words/dictionary");
    google = createServer((req, res) => {
      let body = "";
      req.on("data", (d) => (body += d));
      req.on("end", () => {
        const json = JSON.parse(body);
        sent.push({ path: String(req.url), key: req.headers["x-goog-api-key"], body: json });
        if (behaviour === "hangs") return;
        if (behaviour === "fails") return void res.writeHead(500).end(`{"error":{"message":"bad ${KEY}"}}`);
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: { translations: json.q.map((x: string) => ({ translatedText: `vi ${x}` })) } }));
      });
    }).listen(0, "127.0.0.1");
    await once(google, "listening");
    translate = await import("../src/words/translate");
    corrections = await import("../src/words/corrections");
    app = await (await import("../src/app")).application();
    await app.listen(0, "127.0.0.1");
    base = await app.getUrl();
    for (const n of ["ann", "ben", "cat"]) await login(n);
  });
  afterAll(async () => {
    store?.pool.on("error", () => {});
    google?.closeAllConnections();
    google?.close();
    await app?.close();
    await store?.pool.end();
    if (admin) {
      await admin.query(`drop database if exists ${database} with (force)`);
      await admin.end();
    }
  });

  describe("loading the simple dictionary", () => {
    it("loads words, and forms that lead to a word", async () => {
      expect(await dictionary.replaceDictionary(lines(DICTIONARY), 5)).toEqual({ words: 8, meanings: 8, forms: 7 });
      expect(await q("select word from simple_forms where form='policies'")).toEqual([{ word: "policy" }]);
    });
    it("replaces what was there", async () => {
      await dictionary.replaceDictionary(lines([...DICTIONARY, word("extra", "Something more.")]), 5);
      await dictionary.replaceDictionary(lines(DICTIONARY), 5);
      expect(await q("select 1 from simple_meanings where word='extra'")).toEqual([]);
    });
    it.each([
      ["has too few words", [DICTIONARY[0]], "1 word"],
      ["is cut off in the middle of a line, with enough words before it", [...DICTIONARY, '{"word": "cut o'], "line 10"],
    ])("leaves the old dictionary in place when the new file %s", async (_, file, message) => {
      await expect(dictionary.replaceDictionary(lines(file), 5)).rejects.toThrow(message);
      expect((await q("select count(distinct word)::int n from simple_meanings"))[0].n).toBe(8);
    });
    it("wants nearly as many words as the real file has", async () => {
      const file = Array.from({ length: 22_900 }, (_, i) => word(`word${i}`, "A meaning."));
      await expect(dictionary.replaceDictionary(lines(file))).rejects.toThrow("22900 words");
    });
  });

  describe("loading the full WordNet", () => {
    it("loads it beside the simple dictionary", async () => {
      expect(await dictionary.replaceWordnet(WORDNET, 5)).toEqual({ words: 10, meanings: 12, forms: 3 });
      expect((await q("select count(distinct word)::int n from simple_meanings"))[0].n).toBe(8);
    });
    it("leaves the old one in place when the new file is too small or cut off", async () => {
      await expect(dictionary.replaceWordnet(WORDNET)).rejects.toThrow("10 words");
      await expect(dictionary.replaceWordnet(WORDNET.slice(0, -1), 5)).rejects.toThrow("cut off");
      expect((await q("select count(*)::int n from wordnet_meanings"))[0].n).toBe(12);
    });
  });

  describe("looking a word up", () => {
    it("is for signed-in learners", async () => {
      await call("", "words/look-up", { text: "policy" }, "POST", 401);
    });
    it("cleans what was selected", async () => {
      expect(await lookUp("ann", "Reluctant,")).toMatchObject({ state: "found", word: "reluctant", meanings: [{ headword: "reluctant", pos: "adj", source: "simple" }] });
      expect(await lookUp("ann", "learner’s")).toMatchObject({ state: "found", word: "learner" });
    });
    it("explains a form by its base word", async () => {
      expect(await lookUp("ann", "policies")).toMatchObject({ word: "policy", meanings: [{ headword: "policy", text: "A policy is a plan of what to do." }] });
      const leaves = await lookUp("ann", "leaves");
      expect(leaves.word).toBe("leaves");
      expect(leaves.meanings.map((m) => m.headword).sort()).toEqual(["leaf", "leave"]);
    });
    it("shows both when a form is also a word of its own", async () => {
      expect((await lookUp("ann", "saw")).meanings.map((m) => m.headword)).toEqual(["saw", "see"]);
    });
    it("has the simple meaning alone when there is one, also for a form", async () => {
      expect((await lookUp("ann", "policy")).meanings.map((m) => m.source)).toEqual(["simple"]);
      expect(await lookUp("ann", "leaving")).toMatchObject({ word: "leaving", meanings: [{ source: "wordnet", text: "the act of departing" }] });
      expect((await lookUp("ann", "leaves")).meanings.map((m) => m.source)).toEqual(["simple", "simple"]);
    });
    it("takes what is missing there from the full WordNet", async () => {
      expect(await lookUp("ann", "Hamper")).toMatchObject({ state: "found", word: "hamper", meanings: [{ pos: "noun", source: "wordnet" }, { pos: "verb", text: "prevent the progress of", example: "The rain hampered us", source: "wordnet" }] });
      expect(await lookUp("ann", "policy change")).toMatchObject({ word: "policy change", meanings: [{ text: "a new plan" }] });
    });
    it("explains an adverb by its adjective too, in simple English if it can", async () => {
      expect((await lookUp("ann", "crucially")).meanings.map((m) => [m.headword, m.source])).toEqual([["crucially", "wordnet"], ["crucial", "wordnet"]]);
      const adverb = await lookUp("ann", "reluctantly");
      expect(adverb.word).toBe("reluctantly");
      expect(adverb.meanings.map((m) => [m.headword, m.source])).toEqual([["reluctantly", "wordnet"], ["reluctant", "simple"]]);
    });
    it("knows a form by its ending, as the right part of speech", async () => {
      expect(await lookUp("ann", "forsaken")).toMatchObject({ word: "forsake", meanings: [{ headword: "forsake" }] });
      const hampered = await lookUp("ann", "hampered");
      expect(hampered.word).toBe("hamper");
      expect(hampered.meanings.map((m) => m.pos)).toEqual(["verb"]);
      expect(await lookUp("ann", "policy changes")).toMatchObject({ word: "policy change" });
      expect(await lookUp("ann", "crucialed")).toMatchObject({ state: "unknown" });
    });
    it("knows nothing of a sentence, of Vietnamese or of code", async () => {
      for (const text of ["my friend Anna hates me", "tiếng việt", "<b>bold</b>", "x".repeat(200)]) expect(await lookUp("ann", text)).toMatchObject({ state: "unknown", word: null, meanings: [], entry: null });
    });
    it("explains a pattern of the word list by the phrase in it", async () => {
      const id = await entryOf("take into account sth");
      expect(await call<WordLookUp>("ann", "words/look-up", { entry: id })).toMatchObject({ state: "found", word: "take into account", entry: id, meanings: [{ headword: "take into account" }] });
      const like = await entryOf("something like");
      expect(await call<WordLookUp>("ann", "words/look-up", { entry: like })).toMatchObject({ state: "found", word: "something like", entry: like });
      await call("ann", "words/look-up", { entry: "no-such-entry" }, "POST", 404);
      await call("ann", "words/look-up", {}, "POST", 400);
      await call("ann", "words/look-up", { entry: id, text: "policy" }, "POST", 400);
    });
    it("is paused while a full mock exam is open, not during a drill", async () => {
      await withExam("cat", "exam", async () => {
        expect(await lookUp("cat", "policy")).toMatchObject({ state: "paused", word: null, meanings: [], entry: null });
        expect((await lookUp("ann", "policy")).state).toBe("found");
        expect((await call("cat", "words/translate", { text: "policy" }, "POST", 409)).error).toContain("mock exam");
      });
      await withExam("cat", "practice", async () => expect((await lookUp("cat", "policy")).state).toBe("found"));
    });
  });

  it("tells the practice screen which work is a diagnostic, so that it stays quiet there", async () => {
    const [prompt] = await q("select a.id from prompts a join publication p on p.v=a.v where a.skill='writing' and a.ready order by a.id limit 1");
    const start = () => call("ann", "practice", { skill: "writing", selection: [{ id: prompt.id }] });
    const [ordinary, diagnostic] = [await start(), await start()];
    await q("insert into learning_diagnostics(owner, skill, practice_id) values($1,'writing',$2)", [await ownerOf("ann"), diagnostic.id]);
    expect((await call("ann", `practice/${ordinary.id}`)).diagnostic).toBe(false);
    expect((await call("ann", `practice/${diagnostic.id}`)).diagnostic).toBe(true);
  });

  describe("Vietnamese from Google", () => {
    beforeEach(async () => {
      sent.length = 0;
      behaviour = "answers";
      Object.assign(translate.translation, { enabled: true, key: KEY, url: `http://127.0.0.1:${(google.address() as AddressInfo).port}/language/translate/v2`, monthlyCharacters: 400_000, dailyWords: 200, timeoutMs: 400 });
      for (const t of ["word_corrections", "word_translations", "word_translation_months", "word_translation_days", "word_settings"]) await q(`delete from ${t}`);
    });
    it("asks once, for the word alone, and keeps the answer for everybody", async () => {
      expect((await lookUp("ann", "reluctant")).vietnamese).toEqual({ state: "ask", text: null });
      expect(await inVietnamese("ann", "Reluctant,")).toEqual({ state: "ready", text: "vi reluctant" });
      expect(sent).toEqual([{ path: "/language/translate/v2", key: KEY, body: { q: ["reluctant"], source: "en", target: "vi", format: "text", model: "nmt" } }]);
      expect(await inVietnamese("ben", "reluctant")).toEqual({ state: "ready", text: "vi reluctant" });
      expect((await lookUp("ben", "reluctant")).vietnamese).toEqual({ state: "ready", text: "vi reluctant" });
      expect(sent).toHaveLength(1);
    });
    it("sends the dictionary's word, not the selection", async () => {
      await inVietnamese("ann", "“Policies”");
      await inVietnamese("ann", "hampered");
      await inVietnamese("ann", "Moors");
      expect(sent.map((s) => s.body.q)).toEqual([["policy"], ["hamper"], ["moor"]]);
    });
    it("never sends or keeps a text no dictionary knows", async () => {
      for (const text of ["my friend Anna hates me", "tiếng việt", "I am reluctant"]) expect(await inVietnamese("ann", text)).toEqual({ state: "unknown", text: null });
      expect(sent).toEqual([]);
      expect(await q("select * from word_translations")).toEqual([]);
    });
    it("writes a pattern of the word list out first", async () => {
      expect(await call("ann", "words/translate", { entry: await entryOf("take into account sth") })).toEqual({ state: "ready", text: "vi take into account something" });
    });
    it("asks once when two learners open the same word together", async () => {
      await Promise.all(["ann", "ben", "cat"].map((n) => inVietnamese(n, "leaf")));
      expect(sent).toHaveLength(1);
    });
    it("stops at a learner's daily number of new words; known ones are free", async () => {
      translate.translation.dailyWords = 1;
      expect((await inVietnamese("ann", "policy")).state).toBe("ready");
      expect(await inVietnamese("ann", "leaf")).toEqual({ state: "unavailable", text: null });
      expect((await inVietnamese("ann", "policy")).state).toBe("ready");
      expect((await inVietnamese("ben", "leaf")).state).toBe("ready");
      expect(sent).toHaveLength(2);
    });
    it("stops at the month's characters, before asking", async () => {
      translate.translation.monthlyCharacters = 9;
      expect((await inVietnamese("ann", "policy")).state).toBe("ready");
      expect((await inVietnamese("ann", "leaf")).state).toBe("unavailable");
      expect(sent).toHaveLength(1);
      expect((await q("select characters from word_translation_months"))[0].characters).toBe(6);
    });
    it.each(["fails", "hangs"] as const)("goes on without Vietnamese when Google %s, and says nothing of the key or the word", async (how) => {
      behaviour = how;
      const warned = vi.spyOn(store.log, "warn").mockImplementation(() => {});
      const start = performance.now();
      const answer = await inVietnamese("ann", "policy");
      expect(answer).toEqual({ state: "unavailable", text: null });
      expect(performance.now() - start).toBeLessThan(2000);
      expect(warned).toHaveBeenCalledOnce();
      expect(JSON.stringify(warned.mock.calls)).not.toMatch(new RegExp(`${KEY}|policy`));
      warned.mockRestore();
      expect((await lookUp("ann", "policy")).meanings).toHaveLength(1);
      expect(await q("select words from word_translation_days")).toEqual([{ words: 0 }]);
      behaviour = "answers";
      expect((await inVietnamese("ann", "policy")).state).toBe("ready");
    });
    it("asks nobody without a key, and still shows what is saved", async () => {
      await inVietnamese("ann", "policy");
      translate.translation.key = undefined;
      expect((await lookUp("ann", "policy")).vietnamese).toEqual({ state: "ready", text: "vi policy" });
      expect((await lookUp("ann", "leaf")).vietnamese).toEqual({ state: "unavailable", text: null });
      expect(await inVietnamese("ann", "leaf")).toEqual({ state: "unavailable", text: null });
      expect(sent).toHaveLength(1);
    });
    describe("corrected by hand", () => {
      const load = (...rows: string[]) => corrections.replaceCorrections(["text\tVietnamese", ...rows].join("\n"));
      it("shows the corrected text instead of Google's, which stays saved", async () => {
        await inVietnamese("ann", "policy");
        expect(await load("policy\tchính sách", "leaf\tlá cây")).toEqual({ corrections: 2 });
        expect((await lookUp("ben", "policies")).vietnamese).toEqual({ state: "ready", text: "chính sách", corrected: true });
        expect(await inVietnamese("ben", "policy")).toEqual({ state: "ready", text: "chính sách", corrected: true });
        expect(await q("select vietnamese from word_translations")).toEqual([{ vietnamese: "vi policy" }]);
      });
      it("needs no Google, and never asks it", async () => {
        await load("leaf\tlá cây");
        translate.translation.key = undefined;
        expect((await lookUp("ann", "leaf")).vietnamese).toEqual({ state: "ready", text: "lá cây", corrected: true });
        translate.translation.key = KEY;
        await inVietnamese("ann", "leaf");
        expect(await translate.translateList(["leaf"])).toEqual({ translated: 0, saved: 1, left: 0 });
        expect(sent).toEqual([]);
      });
      it("stays hidden for a learner who switched the Vietnamese off", async () => {
        await load("leaf\tlá cây");
        await call("ann", "words/settings", { vietnamese: false }, "PUT");
        expect((await lookUp("ann", "leaf")).vietnamese).toEqual({ state: "hidden", text: null });
      });
      it("takes the whole list in place of the one before", async () => {
        await load("policy\tchính sách", "leaf\tlá cây");
        await load("leaf\tlá");
        expect(await q("select text, vietnamese from word_corrections")).toEqual([{ text: "leaf", vietnamese: "lá" }]);
      });
      it.each([
        ["a line without Vietnamese", ["policy\tchính sách", "leaf\t "], "Line 3"],
        ["a word twice", ["leaf\tlá", "leaf\tlá cây"], "Line 3"],
        ["no corrections at all", [], "No corrections"],
      ])("refuses a list with %s and keeps the old one", async (_, rows, message) => {
        await load("saw\tcái cưa");
        await expect(load(...rows)).rejects.toThrow(message);
        expect(await q("select text from word_corrections")).toEqual([{ text: "saw" }]);
      });
    });
    it("respects a learner who switched it off", async () => {
      expect(await call("ann", "words/settings")).toEqual({ vietnamese: true });
      expect(await call("ann", "words/settings", { vietnamese: false }, "PUT")).toEqual({ vietnamese: false });
      expect((await lookUp("ann", "policy")).vietnamese).toEqual({ state: "hidden", text: null });
      expect(await inVietnamese("ann", "policy")).toEqual({ state: "hidden", text: null });
      expect(sent).toEqual([]);
      expect((await inVietnamese("ben", "policy")).state).toBe("ready");
      expect(await call("ann", "words/settings")).toEqual({ vietnamese: false });
      expect((await call("ann", "me")).preferences).not.toHaveProperty("vietnamese");
    });
    it("fills a list in batches, goes on where it stopped and keeps to the month's limit", async () => {
      await inVietnamese("ann", "policy");
      sent.length = 0;
      expect(await translate.translateList(["policy", "leaf", "leave", "saw"], 2)).toEqual({ translated: 3, saved: 1, left: 0 });
      expect(sent.map((s) => s.body.q)).toEqual([["leaf", "leave"], ["saw"]]);
      translate.translation.monthlyCharacters = 25;
      expect(await translate.translateList(["policy", "see", "seen", "learner"], 2)).toEqual({ translated: 2, saved: 1, left: 1 });
    });
  });

  describe("words of one's own", () => {
    type Deck = (Card & { own?: OwnWord | null })[];
    const deck = (who: string, path = "collection") => call<Deck>(who, `vocabulary/reviews/${path}?limit=100`);
    const add = (who: string, body: object, status = 200) => call<Card>(who, "vocabulary/own", body, "POST", status);
    beforeEach(async () => {
      await q("delete from reviews");
      await q("delete from cards");
      await q("delete from own_words");
      sent.length = 0;
    });

    it("saves a word that a dictionary knows with one press, and leaves the meaning to the look-up", async () => {
      const c = await add("ann", { word: "forsaken" });
      expect(c.id).toMatch(/^own-[0-9a-f-]{36}$/);
      expect((await deck("ann")).map((x) => [x.id, x.own])).toEqual([[c.id, { word: "forsake", meaning: null, example: null, vietnamese: null }]]);
      expect((await deck("ann", "due")).map((x) => x.own?.word)).toEqual(["forsake"]);
    });
    it("uses the entry of the list where there is one", async () => {
      const [{ word: listed }] = await q("select word from vocabulary v join publication p on p.v=v.v where word ~ '^[a-z]{6,}$' order by id limit 1");
      const c = await add("ann", { word: listed });
      expect((await q("select word from vocabulary where id=$1 limit 1", [c.id]))[0].word).toBe(listed);
      expect(await q("select 1 from own_words")).toEqual([]);
    });
    it("asks for a meaning when no dictionary knows the word, and sends nothing of it to Google", async () => {
      const no = await add("ann", { word: "gig economy" }, 422);
      expect(JSON.stringify(no)).toContain("Write what it means");
      await add("ann", { word: " gig  economy ", meaning: "Short jobs instead of one employer.", example: "", vietnamese: "kinh tế việc làm tự do" });
      expect((await deck("ann"))[0].own).toEqual({ word: "gig economy", meaning: "Short jobs instead of one employer.", example: null, vietnamese: "kinh tế việc làm tự do" });
      expect(await lookUp("ann", "gig economy")).toMatchObject({ state: "unknown" });
      expect(await inVietnamese("ann", "gig economy")).toMatchObject({ state: "unknown" });
      expect(sent).toEqual([]);
    });
    it("has a word once, however often and however it is written", async () => {
      const first = await add("ann", { word: "Gig economy", meaning: "One." });
      const all = await Promise.all([1, 2, 3].map(() => add("ann", { word: "gig economy", vietnamese: "x" })));
      expect(new Set([first, ...all].map((c) => c.id)).size).toBe(1);
      expect((await deck("ann")).map((c) => c.own)).toEqual([{ word: "Gig economy", meaning: "One.", example: null, vietnamese: "x" }]);
    });
    it("is reviewed, paused and taken back like every other card", async () => {
      const { id } = await add("ann", { word: "upskill", meaning: "To learn new skills." });
      const after = await call<Card>("ann", `vocabulary/${id}/review`, { grade: 3, expectedReviews: 0 });
      expect(after.state.reps).toBe(1);
      await call("ann", `vocabulary/${id}/suspend`, {});
      expect(await deck("ann", "due")).toEqual([]);
      expect(await call<Card>("ann", `vocabulary/${id}/learn`, {})).toMatchObject({ id, suspended: false, state: { reps: 1 } });
    });
    it("can be changed and deleted", async () => {
      const { id } = await add("ann", { word: "upskil", meaning: "To learn." });
      await add("ann", { word: "gig economy", meaning: "Jobs." });
      expect(await call("ann", `vocabulary/own/${id}`, { word: "upskill", meaning: "To learn new skills.", example: "They upskill." }, "PUT")).toEqual({ word: "upskill", meaning: "To learn new skills.", example: "They upskill.", vietnamese: null });
      await call("ann", `vocabulary/own/${id}`, { word: "upskill", meaning: "" }, "PUT", 422);
      await call("ann", `vocabulary/own/${id}`, { word: "GIG economy", meaning: "Same." }, "PUT", 409);
      await call("ann", `vocabulary/${id}/review`, { grade: 3, expectedReviews: 0 });
      await call("ann", `vocabulary/own/${id}`, {}, "DELETE");
      expect((await deck("ann")).map((c) => c.own?.word)).toEqual(["gig economy"]);
      expect(await q("select 1 from identities where id=$1", [id])).toEqual([]);
      await call("ann", `vocabulary/own/${id}`, {}, "DELETE", 404);
    });
    it("belongs to one learner", async () => {
      const { id } = await add("ann", { word: "upskill", meaning: "Secret of Ann." });
      expect(await deck("ben")).toEqual([]);
      await call("ben", `vocabulary/own/${id}`, { word: "mine", meaning: "x" }, "PUT", 404);
      await call("ben", `vocabulary/own/${id}`, {}, "DELETE", 404);
      await call("ben", `vocabulary/${id}/learn`, {}, "POST", 404);
      await call("ben", `vocabulary/${id}/review`, { grade: 1, expectedReviews: 0 }, "POST", 404);
      const other = await add("ben", { word: "upskill", meaning: "Ben's." });
      expect(other.id).not.toBe(id);
      expect((await deck("ann"))[0].own?.meaning).toBe("Secret of Ann.");
    });
    it("refuses what is no word, too long, or too many", async () => {
      for (const body of [{ word: "" }, { word: "123", meaning: "x" }, { word: "x".repeat(81), meaning: "x" }, { word: "ok", meaning: "x".repeat(501) }, { word: "ok", meaning: "x", owner: "someone" }]) await add("ann", body, 400);
      const ann = await ownerOf("ann");
      await q("insert into identities select 'own-t'||n,'own_word' from generate_series(1,2000) n");
      await q("insert into own_words(id,owner,word,meaning) select 'own-t'||n,$1,'word'||n,'x' from generate_series(1,2000) n", [ann]);
      expect(JSON.stringify(await add("ann", { word: "one more", meaning: "x" }, 409))).toContain("2,000");
    });
  });
});
