import type { WordMeaning } from "../../../../packages/contracts";
import { rows, sql } from "../../../../packages/database";
import { sensesOf } from "../companion/contexts";
import { Problem } from "../routes";
import { clean, spellings, tidy } from "./text";

/** `send` is what may go to Google: always a dictionary's or the word list's own text, never the selection. */
export type Found = { word: string; send: string; meanings: WordMeaning[]; entry: string | null };

const KIND: Record<string, string> = { n: "noun", v: "verb", a: "adj", s: "adj", r: "adv" };
const POS: Record<string, string> = { adjective: "adj", adverb: "adv", "phrasal verb": "verb", "modal verb": "verb", "auxiliary verb": "verb", preposition: "prep", pronoun: "pron", determiner: "det" };

export async function findText(v: string, selected: string): Promise<Found | null> {
  const text = clean(selected);
  if (!text) return null;
  for (const s of spellings(text)) {
    // The word's own meanings first, then those of the words it is a form of: "saw" is a tool, and also "see".
    const simple = await rows<{ headword: string; pos: string; text: string; example: string | null; own: boolean }>(sql`
      select headword, pos, text, example, own from (
        select m.*, m.word = ${s} own, row_number() over (partition by m.word order by m.n) place from simple_meanings m
        where m.word = ${s} or m.word in (select f.word from simple_forms f where f.form = ${s})) x
      where place <= case when own then 3 else 2 end order by own desc, word, n limit 6`);
    let meanings: WordMeaning[] = simple.map(({ own: _, ...m }) => ({ ...m, source: "simple" }));
    const own = new Set(simple.filter((m) => m.own).map((m) => m.headword));
    const names = own.size ? own : new Set(simple.map((m) => m.headword));
    const word = names.size === 1 ? [...names][0] : s;
    if (!meanings.length)
      meanings = (await sensesOf(v, s, null, null)).slice(0, 3).map((x) => ({ headword: s, pos: KIND[x.id.at(-1) ?? ""] ?? "", text: x.definitions[0], example: x.examples[0] ?? null, source: "wordnet" }));
    const [entry] = await rows<{ id: string }>(sql`select id from vocabulary where v = ${v} and lower(word) in (${s}, ${word.toLowerCase()}) order by lower(word) = ${s} desc, id limit 1`);
    if (meanings.length || entry) return { word, send: word, meanings, entry: entry?.id ?? null };
  }
  return null;
}

export async function findEntry(v: string, id: string): Promise<Found> {
  const [e] = await rows<{ word: string; part_of_speech: string | null }>(sql`select word, part_of_speech from vocabulary where v = ${v} and id = ${id}`);
  if (!e) throw new Problem(404, "Not found");
  const phrase = tidy(e.word);
  // "take into account something": the dictionaries have it without the placeholder.
  // In "something like" the word is no placeholder.
  const bare = /\b(sb|sth)\b/.test(e.word) ? phrase.replace(/\b(somebody|something)\b('s)?/g, "").replace(/\s+/g, " ").trim() : phrase;
  const found = await findText(v, bare);
  const pos = POS[e.part_of_speech ?? ""] ?? e.part_of_speech;
  const meanings = [...(found?.meanings ?? [])].sort((a, b) => Number(b.pos === pos) - Number(a.pos === pos));
  return { word: clean(bare) ? bare : phrase, send: phrase, meanings, entry: id };
}
