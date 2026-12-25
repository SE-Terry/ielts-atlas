/**
 * Word look-up on a disposable clone of the catalogue: the simple dictionary, what a learner may look up,
 * and what may be sent to Google. The translator is a stand-in on this machine; nothing real is ever called.
 */
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { phase10Target } from "./phase10-target";

const enabled = Boolean(process.env.PHASE10_TEST_DATABASE_URL);
const word = (w: string, gloss: string, forms: string[] = [], pos = "noun") => JSON.stringify({ word: w, pos, lang_code: "en", forms: forms.map((form) => ({ form })), senses: [{ glosses: [gloss] }] });
const DICTIONARY = [
  word("policy", "A policy is a plan of what to do.", ["policies"]),
  word("policies", "The plural form of policy; more than one (kind of) policy."),
  word("reluctant", "If you are reluctant to do something, you do not want to do it.", [], "adj"),
  word("leaf", "A leaf is a flat green part of a plant.", ["leaves"]),
  word("leave", "If you leave, you go away.", ["leaves", "left"], "verb"),
  word("learner", "A learner is a person who is learning.", ["learners"]),
  word("take into account", "To think about something when you decide.", [], "verb"),
];
async function* lines(list: string[]) {
  yield* list;
}

describe.skipIf(!enabled)("word look-up", () => {
  let admin: Pool;
  let store: typeof import("../../../packages/database");
  let dictionary: typeof import("../src/words/dictionary");
  const database = `atlas_test_words_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
  const q = (text: string, values: unknown[] = []) => store.pool.query(text, values).then((r) => r.rows);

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
  });
  afterAll(async () => {
    store?.pool.on("error", () => {});
    await store?.pool.end();
    if (admin) {
      await admin.query(`drop database if exists ${database} with (force)`);
      await admin.end();
    }
  });

  describe("loading the simple dictionary", () => {
    it("loads words, and forms that lead to a word", async () => {
      expect(await dictionary.replaceDictionary(lines(DICTIONARY), 5)).toEqual({ words: 6, meanings: 6, forms: 5 });
      expect(await q("select word from simple_forms where form='policies'")).toEqual([{ word: "policy" }]);
    });
    it("replaces what was there", async () => {
      await dictionary.replaceDictionary(lines([...DICTIONARY, word("extra", "Something more.")]), 5);
      await dictionary.replaceDictionary(lines(DICTIONARY), 5);
      expect(await q("select 1 from simple_meanings where word='extra'")).toEqual([]);
    });
    it("leaves the old dictionary in place when the new file is cut off", async () => {
      await expect(dictionary.replaceDictionary(lines([DICTIONARY[0], '{"word": "cut o']), 5)).rejects.toThrow("1 word");
      expect((await q("select count(distinct word)::int n from simple_meanings"))[0].n).toBe(6);
    });
  });
});
