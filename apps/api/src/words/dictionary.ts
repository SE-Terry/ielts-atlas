import { db, sql } from "../../../../packages/database";
import { type Form, entryOf } from "./text";
import { type Row, wordnetOf } from "./wordnet";

const BATCH = 5000;

/** Puts one dictionary in place of its copy before, all or nothing. Readers see the old one until the new one is complete. */
async function replace(name: "simple" | "wordnet", meanings: Row[], forms: Form[], atLeast: number) {
  const words = new Set(meanings.map((m) => m.word)).size;
  if (words < atLeast) throw new Error(`Only ${words} ${words === 1 ? "word" : "words"} in this file, at least ${atLeast} expected: the dictionary was not changed`);
  const [meaningTable, formTable] = [sql.identifier(`${name}_meanings`), sql.identifier(`${name}_forms`)];
  await db.transaction(async (tx) => {
    await tx.execute(sql`delete from ${meaningTable}`);
    await tx.execute(sql`delete from ${formTable}`);
    for (let i = 0; i < meanings.length; i += BATCH)
      await tx.execute(sql`insert into ${meaningTable}(word, n, headword, pos, text, example)
        select word, n, headword, pos, text, example from jsonb_to_recordset(${JSON.stringify(meanings.slice(i, i + BATCH))}::jsonb) x(word text, n int, headword text, pos text, text text, example text)`);
    for (let i = 0; i < forms.length; i += BATCH)
      await tx.execute(sql`insert into ${formTable}(form, word) select form, word from jsonb_to_recordset(${JSON.stringify(forms.slice(i, i + BATCH))}::jsonb) x(form text, word text)`);
  });
  return { words, meanings: meanings.length, forms: forms.length };
}

/** Loads Simple English Wiktionary. A file that is cut off has a broken last line or too few words (the real one has over 24,000). */
export async function replaceDictionary(lines: AsyncIterable<string>, atLeast = 23_000) {
  const meanings: Row[] = [];
  const count = new Map<string, number>();
  const forms = new Map<string, Form>();
  let at = 0;
  for await (const line of lines) {
    at++;
    if (!line.trim()) continue;
    let e: ReturnType<typeof entryOf>;
    try {
      e = entryOf(line);
    } catch {
      throw new Error(`This file is damaged or cut off at line ${at}: the dictionary was not changed`);
    }
    if (!e) continue;
    const word = e.word.toLowerCase();
    for (const m of e.meanings) {
      const n = count.get(word) ?? 0;
      count.set(word, n + 1);
      meanings.push({ word, n, headword: e.word, ...m });
    }
    for (const f of e.forms) {
      const row = { form: f.form.toLowerCase(), word: f.word.toLowerCase() };
      forms.set(`${row.form}\n${row.word}`, row);
    }
  }
  return replace("simple", meanings, [...forms.values()].filter((f) => count.has(f.word)), atLeast);
}

/** Loads the full Open English WordNet, for the words the simple dictionary does not have. */
export async function replaceWordnet(lines: Iterable<string>, atLeast = 100_000) {
  const { meanings, forms } = wordnetOf(lines);
  return replace("wordnet", meanings, forms, atLeast);
}
