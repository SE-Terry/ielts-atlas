import { describe, expect, it } from "vitest";
import { endings } from "../src/words/text";
import { wordnetOf } from "../src/words/wordnet";
import { entry, synset, wordnet } from "./wordnet-file";

const read = (...parts: string[]) => wordnetOf(wordnet(...parts));
const texts = (word: string, r: ReturnType<typeof read>) => r.meanings.filter((m) => m.word === word).map((m) => `${m.n} ${m.pos}: ${m.text}`);

describe("Open English WordNet's file", () => {
  it("gives a word its meanings, in WordNet's order", () => {
    const r = read(entry("ingenuity", "n", ["s1", "s2"]), synset("s1", "the power of creative imagination"), synset("s2", "the property of being ingenious"));
    expect(r.meanings).toEqual([
      { word: "ingenuity", n: 0, headword: "ingenuity", pos: "noun", text: "the power of creative imagination", example: null },
      { word: "ingenuity", n: 1, headword: "ingenuity", pos: "noun", text: "the property of being ingenious", example: null },
    ]);
  });
  it("takes turns between the parts of speech, the one with most meanings first", () => {
    const r = read(entry("hamper", "n", ["n1"]), entry("hamper", "v", ["v1", "v2"]), synset("n1", "a basket"), synset("v1", "prevent the progress of"), synset("v2", "put at a disadvantage"));
    expect(texts("hamper", r)).toEqual(["0 verb: prevent the progress of", "1 noun: a basket", "2 verb: put at a disadvantage"]);
  });
  it("keeps capitals for showing, not for looking up", () => {
    expect(read(entry("Buddhism", "n", ["s1"]), synset("s1", "the teaching of Buddha")).meanings[0]).toMatchObject({ word: "buddhism", headword: "Buddhism" });
  });
  it("shows an example only when the word is in it, not a synonym", () => {
    const r = read(
      entry("hibernate", "v", ["s1"]),
      entry("sleep", "v", ["s2"]),
      synset("s1", "sleep during winter", ["Bears sleep in winter", "Bears are \u201chibernating\u201d"]),
      synset("s2", "be asleep", ["The hibernating bear"]),
    );
    expect(r.meanings.map((m) => m.example)).toEqual(["Bears are \u201chibernating\u201d", null]);
  });
  it("writes the file's escaped characters out", () => {
    const r = read(entry("bow &amp; scrape", "v", ["s1"]), entry("run", "v", ["s1"]), synset("s1", "move by using one&apos;s feet &quot;fast&quot;", ["he &amp; she run"]));
    expect(r.meanings).toEqual([{ word: "run", n: 0, headword: "run", pos: "verb", text: `move by using one's feet "fast"`, example: "he & she run" }]);
  });
  it("leaves out what nobody can look up", () => {
    const r = read(entry("401(k)", "n", ["s1"]), entry("&apos;hood", "n", ["s1"]), entry("one two three four five six", "n", ["s1"]), entry("carbon footprint", "n", ["s1"]), synset("s1", "a meaning"));
    expect(r.meanings.map((m) => m.word)).toEqual(["carbon footprint"]);
  });
  it("leads irregular forms to their word, and an adverb to its adjective", () => {
    const r = read(
      entry("forsake", "v", ["s1"], { forms: ["forsook", "forsaken"] }),
      entry("rigorous", "a", ["s2"]),
      entry("rigorously", "r", ["s3"], { adjective: "rigorous-s2" }),
      synset("s1", "leave someone who needs you"),
      synset("s2", "rigidly accurate"),
      synset("s3", "in a rigorous manner"),
    );
    expect(r.forms).toEqual([{ form: "forsook", word: "forsake" }, { form: "forsaken", word: "forsake" }, { form: "rigorously", word: "rigorous" }]);
  });
  it("reads as many words as the real file has in a few seconds", () => {
    const some = Array.from({ length: 30_000 }, (_, i) => `word${"abcdefghij"[i % 10]}${i.toString(36).replace(/\d/g, (d) => "qrstuvwxyz"[Number(d)])}`);
    const file = wordnet(...some.map((w, i) => entry(w, "n", [`s${i}`])), ...some.map((w, i) => synset(`s${i}`, "a meaning", [`one ${w} here`])));
    const start = performance.now();
    expect(wordnetOf(file).meanings.filter((m) => m.example).length).toBe(some.length);
    expect(performance.now() - start).toBeLessThan(3000);
  });
  it("refuses a file that is cut off", () => {
    const whole = wordnet(entry("ingenuity", "n", ["s1"]), synset("s1", "a meaning"));
    expect(() => wordnetOf(whole.slice(0, -1))).toThrow("cut off");
  });
});

describe("a regular form, as the words it may come from", () => {
  it.each([
    ["conservationists", ["conservationist:noun,verb"]],
    ["calories", ["calorie:noun,verb", "calory:noun,verb"]],
    ["hampered", ["hampere:verb", "hamper:verb"]],
    ["planed", ["plane:verb"]],
    ["charing", ["chare:verb"]],
    ["james", ["jame:noun,verb"]],
    ["foxes", ["foxe:noun,verb", "fox:noun,verb"]],
    ["echoes", ["echoe:noun,verb", "echo:noun,verb"]],
    ["foreseeing", ["foreseee:verb", "foresee:verb"]],
    ["hibernating", ["hibernate:verb", "hibernat:verb"]],
    ["squirrelled", ["squirrelle:verb", "squirrell:verb", "squirrel:verb"]],
    ["likened", ["likene:verb", "liken:verb"]],
    ["murkier", ["murky:adj", "murkie:adj", "murki:adj"]],
    ["bleakest", ["bleake:adj", "bleak:adj"]],
    ["carbon footprints", ["carbon footprint:noun,verb"]],
  ])("%s", (form, words) => expect(endings(form).map((e) => `${e.word}:${e.pos}`)).toEqual(words));
  it.each(["abyss", "circus", "axis", "gas", "red", "ring", "circadian"])("%s has no such ending", (word) => expect(endings(word)).toEqual([]));
});
