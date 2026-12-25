// Loads the Vietnamese that Atlas corrected for the word look-up, in place of the list before (all or nothing).
// The file: a heading, then lines of "text <tab> Vietnamese". It stays with the private data, never in Git: the texts are the word list's.
// Usage: node --env-file=.env --import tsx scripts/correct-vietnamese.ts <file.tsv>
import { readFileSync } from "node:fs";
import { replaceCorrections } from "../apps/api/src/words/corrections";
import { pool } from "../packages/database";

const file = process.argv[2];
if (!file) throw new Error("Which file? See the first lines of this script");
try {
  const { corrections } = await replaceCorrections(readFileSync(file, "utf8"));
  console.log(`${corrections} corrections loaded`);
} finally {
  await pool.end();
}
