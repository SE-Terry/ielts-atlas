import { describe, expect, it } from "vitest";
import type { WordLookUp } from "@atlas/contracts";
import { cambridgeUrl, creditsOf, place, selectable, selectedForm, vietnameseOf } from "@/lib/words";

const found = (vietnamese: WordLookUp["vietnamese"]): WordLookUp => ({ state: "found", word: "policy", meanings: [], entry: null, vietnamese });

describe("what is worth asking the server for", () => {
  it.each([["policy", "policy"], [" take into\n account ", "take into account"], ["Reluctant,", "Reluctant,"]])("%j is asked for as %j", (text, asked) => expect(selectable(text)).toBe(asked));
  it.each([[""], [" \n "], ["2026"], ["This is a whole sentence of the passage."], ["x".repeat(61)]])("%j opens nothing", (text) => expect(selectable(text)).toBeNull());
});

it("asks Cambridge for the word alone", () => {
  expect(cambridgeUrl("take into account")).toBe("https://dictionary.cambridge.org/search/english/direct/?q=take%20into%20account");
  expect(cambridgeUrl("a&b=c")).toBe("https://dictionary.cambridge.org/search/english/direct/?q=a%26b%3Dc");
});

describe("the Vietnamese as it is known so far", () => {
  it("uses what the look-up already had", () => expect(vietnameseOf(found({ state: "ready", text: "chính sách" }), undefined, false)).toEqual({ state: "ready", text: "chính sách" }));
  it("waits for Google, then shows its answer", () => {
    const ask = found({ state: "ask", text: null });
    expect(vietnameseOf(ask, undefined, false)).toEqual({ state: "waiting", text: null });
    expect(vietnameseOf(ask, { state: "ready", text: "chính sách" }, false)).toEqual({ state: "ready", text: "chính sách" });
  });
  it("says so when there is none, also after a failed request", () => {
    const ask = found({ state: "ask", text: null });
    expect(vietnameseOf(ask, { state: "unavailable", text: null }, false).state).toBe("unavailable");
    expect(vietnameseOf(ask, { state: "unknown", text: null }, false).state).toBe("unavailable");
    expect(vietnameseOf(ask, undefined, true).state).toBe("unavailable");
  });
  it("keeps the mark of a corrected text, from the look-up or the answer", () => {
    const fixed = { state: "ready", text: "lá cây", corrected: true } as const;
    expect(vietnameseOf(found(fixed), undefined, false)).toEqual(fixed);
    expect(vietnameseOf(found({ state: "ask", text: null }), fixed, false)).toEqual(fixed);
  });
  it("stays hidden for a learner who switched it off", () => expect(vietnameseOf(found({ state: "hidden", text: null }), undefined, false).state).toBe("hidden"));
});

it("names every source it shows, once", () => {
  const m = (headword: string, source: "simple" | "wordnet") => ({ headword, pos: "adj", text: "x", example: null, source });
  expect(creditsOf([m("crucially", "wordnet"), m("take part", "simple"), m("other", "simple")])).toEqual([
    { name: "Open English WordNet", href: "https://en-word.net/", licence: "CC BY 4.0" },
    { name: "Simple English Wiktionary", href: "https://simple.wiktionary.org/wiki/take_part", licence: "CC BY-SA 4.0" },
  ]);
});

describe("where the card stands", () => {
  const view = { width: 1000, height: 800 };
  const card = { width: 300, height: 200 };
  it("stands under the word", () => expect(place({ left: 400, top: 100, width: 60, height: 20 }, card, view)).toEqual({ left: 280, top: 128, maxHeight: 660 }));
  it("stands above it near the bottom of the window", () => expect(place({ left: 400, top: 700, width: 60, height: 20 }, card, view)).toEqual({ left: 280, bottom: 108, maxHeight: 680 }));
  it("is made shorter rather than covering the word", () => {
    const tall = { width: 300, height: 450 };
    expect(place({ left: 400, top: 400, width: 60, height: 20 }, tall, view)).toEqual({ left: 280, bottom: 408, maxHeight: 380 });
    expect(place({ left: 400, top: 370, width: 60, height: 20 }, tall, view)).toEqual({ left: 280, top: 398, maxHeight: 390 });
  });
  it("never leaves the window", () => {
    expect(place({ left: 0, top: 100, width: 10, height: 20 }, card, view).left).toBe(12);
    expect(place({ left: 990, top: 100, width: 10, height: 20 }, card, view).left).toBe(688);
    expect(place({ left: 400, top: 60, width: 60, height: 20 }, card, { width: 1000, height: 230 })).toEqual({ left: 280, top: 18, maxHeight: 206 });
  });
});

it("says which form was selected, unless it is the word itself", () => {
  expect(selectedForm("policies", "policy")).toBe("policies");
  expect(selectedForm("Reluctant,", "reluctant")).toBeNull();
  expect(selectedForm("learner’s", "learner")).toBeNull();
  expect(selectedForm("take  into\naccount", "take into account")).toBeNull();
});
