import { db, sql } from "../../../../packages/database";
import { entryOf } from "./text";

const BATCH = 5000;

/**
 * Loads Simple English Wiktionary, in place of the one before, all or nothing. A file that is cut off or is not
 * the dictionary has too few words: then nothing changes. Readers see the old one until the new one is complete.
 */
export async function replaceDictionary(lines: AsyncIterable<string>, atLeast = 20_000) {
  const meanings: { word: string; n: number; headword: string; pos: string; text: string; example: string | null }[] = [];
  const count = new Map<string, number>();
  const forms = new Map<string, { form: string; word: string }>();
  for await (const line of lines) {
    const e = entryOf(line);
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
  if (count.size < atLeast) throw new Error(`Only ${count.size} ${count.size === 1 ? "word" : "words"} in this file, at least ${atLeast} expected: the dictionary was not changed`);
  const known = [...forms.values()].filter((f) => count.has(f.word));
  await db.transaction(async (tx) => {
    await tx.execute(sql`delete from simple_meanings`);
    await tx.execute(sql`delete from simple_forms`);
    for (let i = 0; i < meanings.length; i += BATCH)
      await tx.execute(sql`insert into simple_meanings(word, n, headword, pos, text, example)
        select word, n, headword, pos, text, example from jsonb_to_recordset(${JSON.stringify(meanings.slice(i, i + BATCH))}::jsonb) x(word text, n int, headword text, pos text, text text, example text)`);
    for (let i = 0; i < known.length; i += BATCH)
      await tx.execute(sql`insert into simple_forms(form, word) select form, word from jsonb_to_recordset(${JSON.stringify(known.slice(i, i + BATCH))}::jsonb) x(form text, word text)`);
  });
  return { words: count.size, meanings: meanings.length, forms: known.length };
}
