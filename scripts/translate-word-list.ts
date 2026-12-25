// Vietnamese for the whole word list, once: about 8,700 texts and 97,000 characters, in batches of 100.
// It keeps to the monthly limit, can be stopped, and goes on where it stopped. Entries that are patterns
// ("compared to/with sb/sth") are written out first; --tidied writes those down for a person to read.
// Usage: node --env-file=.env --env-file=.env.ai --import tsx scripts/translate-word-list.ts [--dry-run] [--tidied <file.tsv>]
import { writeFileSync } from "node:fs";
import { tidy } from "../apps/api/src/words/text";
import { translateList } from "../apps/api/src/words/translate";
import { pool, rows, sql } from "../packages/database";

const args = process.argv.slice(2);
const file = args.includes("--tidied") ? args[args.indexOf("--tidied") + 1] : null;
try {
  const words = (await rows<{ word: string }>(sql`select distinct v.word from vocabulary v join publication p on p.v = v.v order by v.word`)).map((r) => r.word);
  const texts = [...new Set(words.map(tidy))].filter(Boolean);
  const changed = words.filter((w) => tidy(w) !== w);
  console.log(`${words.length} entries, ${texts.length} texts, ${texts.reduce((n, t) => n + t.length, 0)} characters, ${changed.length} written out`);
  if (!args.includes("--dry-run")) {
    const { translated, saved, left } = await translateList(texts);
    console.log(`${translated} translated now, ${saved} had one already, ${left} left${left ? ": the month's limit is reached" : ""}`);
  }
  if (file) {
    const known = new Map((await rows<{ text: string; vietnamese: string }>(sql`select text, vietnamese from word_translations`)).map((r) => [r.text, r.vietnamese]));
    writeFileSync(file, `entry\tsent as\tVietnamese\n${changed.map((w) => `${w}\t${tidy(w)}\t${known.get(tidy(w)) ?? ""}`).join("\n")}\n`, { mode: 0o600 });
    console.log(`${changed.length} written-out entries are in ${file}`);
  }
} finally {
  await pool.end();
}
