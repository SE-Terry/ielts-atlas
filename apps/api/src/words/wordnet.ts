import { type Form, type Meaning, clean } from "./text";

const KIND: Record<string, string> = { n: "noun", v: "verb", a: "adj", s: "adj", r: "adv" };
const CHARACTERS: Record<string, string> = { amp: "&", apos: "'", quot: '"', lt: "<", gt: ">" };
const plain = (s: string) => s.replace(/&(amp|apos|quot|lt|gt);/g, (_, name) => CHARACTERS[name]).trim();
const attribute = (name: string) => {
  const pattern = new RegExp(` ${name}="([^"]*)"`);
  return (line: string) => plain(pattern.exec(line)?.[1] ?? "");
};
const [id, writtenForm, partOfSpeech, synset, relType, target] = ["id", "writtenForm", "partOfSpeech", "synset", "relType", "target"].map(attribute);
/** Its words with a space before each, so that a word can be found by its beginning. */
const spaced = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}' -]+/gu, " ")}`;
const inside = (line: string) => plain(line.slice(line.indexOf(">") + 1, line.lastIndexOf("<")));

export type Row = Meaning & { word: string; n: number; headword: string };

/**
 * The words of Open English WordNet (its XML has every element on a line of its own). A word's parts of speech take
 * turns, the one with most meanings first: "plummet" is a verb and also a weight on a line.
 */
export function wordnetOf(lines: Iterable<string>): { meanings: Row[]; forms: Form[] } {
  const entries: { headword: string; pos: string; senses: string[] }[] = [];
  const glosses = new Map<string, { text: string; examples: string[] }>();
  const headwordOf = new Map<string, string>();
  const forms: Form[] = [];
  const adverbs: { form: string; adjective: string }[] = [];
  let entry = { headword: "", pos: "", senses: [] as string[] };
  let gloss = { text: "", examples: [] as string[] };
  let complete = false;
  for (const line of lines) {
    switch (/^\s*<(\/?\w+)/.exec(line)?.[1]) {
      case "Lemma":
        entry = { headword: writtenForm(line), pos: KIND[partOfSpeech(line)] ?? "", senses: [] };
        entries.push(entry);
        break;
      case "Form":
        forms.push({ form: writtenForm(line), word: entry.headword });
        break;
      case "Sense":
        entry.senses.push(synset(line));
        headwordOf.set(id(line), entry.headword);
        break;
      case "SenseRelation":
        // "in a rigorous manner" explains little without "rigorous".
        if (entry.pos === "adv" && relType(line) === "pertainym") adverbs.push({ form: entry.headword, adjective: target(line) });
        break;
      case "Synset":
        gloss = { text: "", examples: [] };
        glosses.set(id(line), gloss);
        break;
      case "Definition":
        gloss.text ||= inside(line);
        break;
      case "Example":
        gloss.examples.push(inside(line));
        break;
      case "/LexicalResource":
        complete = true;
    }
  }
  if (!complete) throw new Error("This file is cut off: the dictionary was not changed");

  const words = new Map<string, Omit<Row, "word" | "n">[][]>();
  for (const { headword, pos, senses } of entries) {
    const word = headword.toLowerCase();
    // What a selection can never be ("401(k)", "'hood") would only take room.
    if (clean(headword) !== word) continue;
    const root = ` ${word.length > 3 ? word.slice(0, -1) : word}`;
    const meanings = senses.flatMap((s) => {
      const { text, examples } = glosses.get(s) ?? { text: "", examples: [] };
      // The examples belong to all words of a meaning.
      return text ? [{ headword, pos, text, example: examples.find((x) => spaced(x).includes(root)) ?? null }] : [];
    });
    if (meanings.length) words.set(word, [...(words.get(word) ?? []), meanings]);
  }
  const meanings: Row[] = [];
  for (const [word, kinds] of words) {
    kinds.sort((a, b) => b.length - a.length);
    const turns = Array.from({ length: kinds[0].length }, (_, i) => kinds.flatMap((k) => k.slice(i, i + 1))).flat();
    for (const [n, m] of turns.entries()) meanings.push({ word, n, ...m });
  }
  const all = [...forms, ...adverbs.map((a) => ({ form: a.form, word: headwordOf.get(a.adjective) ?? "" }))];
  const known = all.map((f) => ({ form: f.form.toLowerCase(), word: f.word.toLowerCase() })).filter((f) => f.form !== f.word && clean(f.form) === f.form && words.has(f.word));
  return { meanings, forms: [...new Map(known.map((f) => [`${f.form}\n${f.word}`, f])).values()] };
}
