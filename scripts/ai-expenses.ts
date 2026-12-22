/**
 * Enters AI spending that happened outside this database (a benchmark on an isolated copy, an invoice) in the shared
 * ledger, so that it counts towards the daily and monthly limits. The same rules as the portal (packages/ai/budget.ts,
 * recordExpense): owner only, append-only, and an entry id is recorded once however often this runs.
 *
 *   node --env-file=… --import tsx scripts/ai-expenses.ts --database <name> --entries <file.json> --actor <owner id> [--check] [--authorization <file>]
 *
 * The file is a list of {entry, evidence, expense: {occurred, provider, purpose, usd}}. No learner, submission or
 * assessment is named or created.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { costEntry, recordExpense, spending } from "../packages/ai/budget";
import { db, pool, rows, sql } from "../packages/database";
import { authorise, reasonOf, recordAct } from "./lib/authorised";

const arg = (name: string) => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; };
async function main() {
  const file = arg("--entries"), actor = arg("--actor");
  if (!file || !actor) throw new Error("--entries and --actor are required");
  const text = readFileSync(file, "utf8");
  const entries = z.array(costEntry).min(1).max(50).parse(JSON.parse(text));
  if (new Set(entries.map((e) => e.entry)).size !== entries.length) throw new Error("An entry id is used twice");
  const grant = await authorise("record-expenses", { named: arg("--database"), file: arg("--authorization"), root: new URL("..", import.meta.url).pathname, inputs: { entries: createHash("sha256").update(text).digest("hex"), actor } });
  const before = await spending();
  const known = new Set((await rows<{ entry: string }>(sql`select entry::text from ai_operational_costs`)).map((r) => r.entry));
  const report = { database: arg("--database"), entries: entries.length, alreadyRecorded: entries.filter((e) => known.has(e.entry)).length, usd: entries.reduce((n, e) => n + ("usd" in e.expense ? e.expense.usd : 0), 0) };
  if (process.argv.includes("--check")) return { ...report, checked: true, before };
  const recorded: string[] = [];
  for (const e of entries) if ((await recordExpense(actor, e)).recorded) recorded.push(e.entry);
  // An id that was used before for something else, or a date in the future, records nothing: say so instead of passing.
  for (const e of entries) {
    const [r] = await rows<{ usd: number; occurred: string; reverses: string | null }>(sql`select usd::float8 usd, occurred::text, reverses::text from ai_operational_costs where entry = ${e.entry}`);
    const same = r && ("reverses" in e.expense ? r.reverses === e.expense.reverses : r.usd === e.expense.usd && Date.parse(r.occurred) === Date.parse(e.expense.occurred));
    if (!same) throw new Error(`Entry ${e.entry} is not recorded as written in the file`);
  }
  if (grant && recorded.length) await recordAct(db, { action: "ai.expense", type: "expense", target: recorded.join(",").slice(0, 200), by: grant.approvedBy, summary: { recorded: recorded.length, release: grant.release } });
  return { ...report, recorded: recorded.length, before, after: await spending() };
}
main()
  .then((r) => console.log(JSON.stringify(r, null, 2)))
  .catch((e) => { console.error(reasonOf(e)); process.exitCode = 1; })
  .finally(() => pool.end());
