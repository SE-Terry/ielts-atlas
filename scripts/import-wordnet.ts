// Loads the full Open English WordNet for the word look-up, in place of the copy before (all or nothing).
// The file: https://en-word.net/downloads (CC BY 4.0), the same one as in data/sources.json. It stays with the private data, never in Git.
// Usage: node --env-file=.env --import tsx scripts/import-wordnet.ts <english-wordnet-2026.xml.gz>
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { replaceWordnet } from "../apps/api/src/words/dictionary";
import { pool } from "../packages/database";

const file = process.argv[2];
if (!file) throw new Error("Which file? See the first lines of this script");
try {
  const { words, meanings, forms } = await replaceWordnet(gunzipSync(readFileSync(file)).toString("utf8").split("\n"));
  console.log(`${words} words, ${meanings} meanings and ${forms} word forms loaded`);
} finally {
  await pool.end();
}
