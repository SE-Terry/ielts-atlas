// Loads Simple English Wiktionary for the word look-up, in place of the copy before (all or nothing).
// The file: https://kaikki.org/simplewiktionary/English/kaikki.org-dictionary-English.jsonl (CC BY-SA and GFDL).
// It stays with the private data, never in Git.
// Usage: node --env-file=.env --import tsx scripts/import-simple-dictionary.ts <file.jsonl>
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { replaceDictionary } from "../apps/api/src/words/dictionary";
import { pool } from "../packages/database";

const file = process.argv[2];
if (!file) throw new Error("Which file? See the first lines of this script");
try {
  const { words, meanings, forms } = await replaceDictionary(createInterface({ input: createReadStream(file, "utf8"), crlfDelay: Number.POSITIVE_INFINITY }));
  console.log(`${words} words, ${meanings} meanings and ${forms} word forms loaded`);
} finally {
  await pool.end();
}
