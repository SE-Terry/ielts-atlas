import type { WordMeaning } from "../../../../packages/contracts";
import { rows, sql } from "../../../../packages/database";
import { Problem } from "../routes";
import { clean, endings, spellings, tidy } from "./text";

/** `send` is what may go to Google: always a dictionary's or the word list's own text, never the selection. */
export type Found = { word: string; send: string; meanings: WordMeaning[]; entry: string | null };

const POS: Record<string, string> = { adjective: "adj", adverb: "adv", "phrasal verb": "verb", "modal verb": "verb", "auxiliary verb": "verb", preposition: "prep", pronoun: "pron", determiner: "det" };

type Row = WordMeaning & { own: boolean };
const array = (values: string[]) => sql`${`{${values.map((s) => JSON.stringify(s)).join()}}`}::text[]`;

/** The word's own meanings first, then those of the words it is a form of. Each word in simple English if it is there, else from WordNet. */
const define = (word: string, bases: string[] = [], pos: string[] | null = null) =>
  rows<Row>(sql`
    select headword, pos, text, example, source, word = ${word} own from (
      select *, row_number() over (partition by word order by n) place from (
        select *, 'simple' source from simple_meanings where word = any(${array([word, ...bases])})
        union all
        select *, 'wordnet' from wordnet_meanings w where word = any(${array([word, ...bases])}) and not exists(select 1 from simple_meanings s where s.word = w.word)) m
      where ${pos ? sql`pos = any(${array(pos)})` : sql`true`}) x
    where place <= case when word = ${word} then 3 else 2 end order by own desc, word, n limit 6`);
const basesOf = async (dictionary: "simple" | "wordnet", form: string) =>
  (await rows<{ word: string }>(sql`select word from ${sql.identifier(`${dictionary}_forms`)} where form = ${form}`)).map((r) => r.word);

async function meaningsOf(s: string): Promise<Row[]> {
  // "saw" is a tool, and also "see". What the simple dictionary knows, even only as a form, needs no WordNet.
  const simple = (await define(s, await basesOf("simple", s))).filter((m) => m.source === "simple");
  if (simple.length) return simple;
  const full = await define(s, await basesOf("wordnet", s));
  if (full.length) return full;
  // Neither lists every regular form.
  for (const { word, pos } of endings(s)) {
    const base = await define(word, [], pos);
    if (base.length) return base;
  }
  return [];
}

export async function findText(v: string, selected: string): Promise<Found | null> {
  const text = clean(selected);
  if (!text) return null;
  for (const s of spellings(text)) {
    const all = await meaningsOf(s);
    const own = new Set(all.filter((m) => m.own).map((m) => m.headword));
    const names = own.size ? own : new Set(all.map((m) => m.headword));
    // "Moors": the Moors or the moors, but one word in the dictionary.
    const words = new Set([...names].map((n) => n.toLowerCase()));
    const word = [names, words].find((x) => x.size === 1)?.values().next().value ?? s;
    const [entry] = await rows<{ id: string }>(sql`select id from vocabulary where v = ${v} and lower(word) in (${s}, ${word.toLowerCase()}) order by lower(word) = ${s} desc, id limit 1`);
    if (all.length || entry) return { word, send: word, meanings: all.map(({ own: _, ...m }) => m), entry: entry?.id ?? null };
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
