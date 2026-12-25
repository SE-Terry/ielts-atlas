import { describe, expect, it } from "vitest";
import { clean, entryOf, spellings, tidy } from "../src/words/text";

const line = (word: string, glosses: string[], more: Record<string, unknown> = {}) =>
  JSON.stringify({ word, pos: "noun", lang_code: "en", senses: glosses.map((g) => ({ glosses: [g] })), ...more });

describe("what a learner selected", () => {
  it.each([
    ["Reluctant,", "reluctant"],
    ["“mitigate”", "mitigate"],
    ["learner’s", "learner's"],
    [" take  into\naccount ", "take into account"],
    ["long-term", "long-term"],
    ["naïve", "naïve"],
  ])("%j is looked up as %j", (selected, word) => expect(clean(selected)).toBe(word));

  it.each([[""], ["   "], ["3.5%"], ["https://example.com"], ["one two three four five six"], ["a".repeat(61)], ["and/or"]])("%j is not a word to look up", (selected) =>
    expect(clean(selected)).toBeNull());

  it("tries a possessive without its ending too", () => {
    expect(spellings("learner's")).toEqual(["learner's", "learner"]);
    expect(spellings("policy")).toEqual(["policy"]);
  });
});

describe("a pattern of the word list, as one phrase to translate", () => {
  it.each([
    ["policy", "policy"],
    ["sooner or later", "sooner or later"],
    ["take into account sth", "take into account something"],
    ["back up sth or back sth up", "back up something"],
    ["compared to/with sb/sth", "compared to somebody"],
    ["be worth sth/doing sth", "be worth something"],
    ["fill sb with anger/joy/pride, etc.", "fill somebody with anger"],
    ["all the better/easier/more exciting, etc.", "all the better"],
    ["second/third, etc. day/week, etc. running", "second day running"],
    ["10/20, etc. years sb's junior", "10 years somebody's junior"],
    ["shut (sb) up", "shut up"],
    ["a/one hell of a", "a hell of a"],
    ["get down/into/off, etc.", "get down"],
    ["accident-/injury-, etc. prone", "accident-prone"],
  ])("%j becomes %j", (entry, phrase) => expect(tidy(entry)).toBe(phrase));
});

describe("an entry of the simple dictionary", () => {
  it("keeps the meaning and an example, and the word's forms", () => {
    const e = entryOf(
      JSON.stringify({
        word: "policy", pos: "noun", lang_code: "en",
        forms: [{ form: "policy" }, { form: "policies", tags: ["plural"] }, { form: "more policy", tags: ["comparative"] }],
        senses: [{ glosses: ["A policy is a plan of what to do."], examples: [{ text: "It is our policy." }] }],
      }),
    );
    expect(e).toEqual({ word: "policy", meanings: [{ pos: "noun", text: "A policy is a plan of what to do.", example: "It is our policy." }], forms: [{ form: "policies", word: "policy" }] });
  });
  it.each([
    ["policies", "The plural form of policy; more than one (kind of) policy.", "policy"],
    ["mitigating", "The present participle of mitigate.", "mitigate"],
    ["ran", "The past tense of run.", "run"],
    ["quadrilaterals", "More than one quadrilateral; plural of quadrilateral", "quadrilateral"],
    ["goes", "(informal) The third-person singular simple present form of go.", "go"],
  ])("%s only points to its base word", (word, gloss, base) => expect(entryOf(line(word, [gloss]))).toEqual({ word, meanings: [], forms: [{ form: word, word: base }] }));

  it("keeps a real meaning beside a form", () =>
    expect(entryOf(line("better", ["The comparative form of good.", "If you are better, you are no longer ill."]))).toEqual({
      word: "better", meanings: [{ pos: "noun", text: "If you are better, you are no longer ill.", example: null }], forms: [{ form: "better", word: "good" }],
    }));
  it("keeps a word about grammar", () => expect(entryOf(line("comparative", ["You use comparative to show that someone is not quite a beginner."]))?.meanings).toHaveLength(1));
  it("leaves out people's names", () => expect(entryOf(line("Anna", ["Anna is a female given name."]))).toBeNull());
  it("leaves out other languages, endings and broken lines", () => {
    expect(entryOf(line("chat", ["A cat."], { lang_code: "fr" }))).toBeNull();
    expect(entryOf(line("-ed", ["Used to form the past."], { pos: "suffix" }))).toBeNull();
    expect(entryOf('{"word": "cut o')).toBeNull();
  });
});
