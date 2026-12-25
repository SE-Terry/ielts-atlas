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
    // One of the choices is longer than a word.
    ["be made for/to do sth", "be made for something"],
    ["be in need of sth/to do sth", "be in need of something"],
    ["be ready for sb/sth/doing sth", "be ready for somebody"],
    ["leave it/the matter", "leave it"],
    ["gather yourself/your things", "gather yourself"],
    ["speak well/a lot of sb", "speak well of somebody"],
    ["ask a/the question", "ask a question"],
    ["keep my/an eye on sb", "keep my eye on somebody"],
    ["be/get carried off/away, etc.", "be carried off"],
    ["step into/out of/through, etc.", "step into"],
    ["a day/two weeks/ten months, etc. ago", "a day ago"],
    ["cut sb/sth off/out, etc.", "cut somebody off"],
    ["have a/no link/connection, etc. with sth", "have a link with something"],
    // The choice is between two whole phrases.
    ["wish for sth; wish to do sth", "wish for something"],
    ["to some degree/to a certain degree", "to some degree"],
    ["get up/stand up quickly", "get up"],
    ["one time/some time/one of these times", "one time"],
    ["a heap of/ heaps of sth", "a heap of"],
    ["turn to sth/ doing sth", "turn to something"],
    ["go from sth to sth/between sth and sth", "go from something to something"],
    // Marks that are not words.
    ["be found at/in/etc.", "be found at"],
    ["Why/How about ...?", "Why about"],
    ["I/We think (that)...", "I think"],
    ["in ... words/in words of sth", "in words"],
  ])("%j becomes %j", (entry, phrase) => expect(tidy(entry)).toBe(phrase));
});

/** The table of forms of an entry, as the file has it: [form, tags]. */
const table = (...cells: [string, string?][]) => ({ forms: cells.map(([form, tags]) => ({ form, ...(tags ? { tags: tags.split(" ") } : {}) })) });
const BE = table(["be", "canonical"], ["am, is, are", "present"], ["was, were", "past"], ["been", "past participle"], ["being", "present participle"]);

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
    expect(() => entryOf('{"word": "cut o')).toThrow();
  });

  // The rest are lines of the real file.
  it("takes every form out of a cell with several, and nothing out of an empty one", () => {
    const formsOf = (word: string, more: object) => entryOf(line(word, ["A meaning."], { ...more }))?.forms.map((f) => f.form);
    expect(formsOf("be", BE)).toEqual(["am", "is", "are", "was", "were", "been", "being"]);
    expect(formsOf("cactus", table(["cactus"], ["cacti or cactuses", "plural"]))).toEqual(["cacti", "cactuses"]);
    expect(formsOf("a", table(["A or a"]))).toEqual([]);
    expect(formsOf("initial", table(["initial", "positive"], ["–", "comparative"], ["Superlative–", "superlative"], ["None", "past"]))).toEqual([]);
  });
  it.each([
    ["'s", ["A contraction of is."], BE],
    ["aren't", ["The negative form of are; are not."], BE],
    ["learning", ["Someone is learning ideas if they didn't know the ideas before."], table(["learn", "canonical"], ["learns", "singular third-person"], ["learned", "past"])],
    ["securities", ["Securities are financial documents, like stocks."], table(["security"], ["securities", "plural"])],
  ])("does not take the forms of another word for those of %j", (word, glosses, forms) =>
    expect(entryOf(line(word, glosses, forms))?.forms.filter((f) => f.word === word)).toEqual([]));
  it.each([
    ["is", "A form of the verb be when talking about someone or something else.", "be"],
    ["am", "A form of the verb be used about the person speaking", "be"],
    ["was", "A form of the verb be used to talk about yourself, or another person in the past.", "be"],
    ["did", "The past tense of do as an auxiliary verb.", "do"],
    ["enemies of the state", "The plural form of enemy of the state; more than one (kind of) enemy of the state.", "enemy of the state"],
  ])("%s leads to its base word, whatever the line explains after it", (word, gloss, base) => expect(entryOf(line(word, [gloss]))).toEqual({ word, meanings: [], forms: [{ form: word, word: base }] }));
  it.each([
    ["rock", "A form of music often played with guitars and drums."],
    ["Cajun", "A form of French spoken by these people."],
    ["unit", "Form of measurement."],
    ["plural", "The form of a word that normally refers to other than one thing."],
    ["superlative", "The superlative form of an adjective is the form of the adjective that shows which thing has the most of a certain quality when you compare three or more things."],
  ])("keeps the meaning of %s that only sounds like a form", (word, gloss) => expect(entryOf(line(word, [gloss]))).toEqual({ word, meanings: [{ pos: "noun", text: gloss, example: null }], forms: [] }));
  it.each([":\n This short section needs someone to add to it.", ":\n This short entry needs someone to make it better. You can help Wiktionary by adding to it.", ":Template:unsure_of", ":Template:third persons singular of"])(
    "leaves out the editors' note %j",
    (note) => expect(entryOf(line("price", [note, "To say what something costs."]))?.meanings.map((m) => m.text)).toEqual(["To say what something costs."]),
  );
});
