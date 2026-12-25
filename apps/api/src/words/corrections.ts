import { db, sql } from "../../../../packages/database";

/**
 * Loads the corrected Vietnamese in place of the list before, all or nothing. Lines of "text <tab> Vietnamese" after a
 * heading; the text is written as in `word_translations`. Google's own text is never changed: it carries Google's mark.
 */
export async function replaceCorrections(file: string) {
  const list = new Map<string, string>();
  for (const [i, line] of file.split(/\r?\n/).entries()) {
    if (!i || !line.trim()) continue;
    const [text, vietnamese, ...rest] = line.split("\t").map((x) => x.trim());
    if (!text || !vietnamese || rest.length || list.has(text)) throw new Error(`Line ${i + 1} is not one new text with its Vietnamese: the corrections were not changed`);
    list.set(text, vietnamese.normalize("NFC"));
  }
  if (!list.size) throw new Error("No corrections in this file: nothing was changed");
  const rows = JSON.stringify([...list].map(([text, vietnamese]) => ({ text, vietnamese })));
  await db.transaction(async (tx) => {
    await tx.execute(sql`delete from word_corrections`);
    await tx.execute(sql`insert into word_corrections(text, vietnamese) select text, vietnamese from jsonb_to_recordset(${rows}::jsonb) x(text text, vietnamese text)`);
  });
  return { corrections: list.size };
}
