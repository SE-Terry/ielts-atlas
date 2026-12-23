/**
 * The database side of going back to a release before Phase 10, and of coming forward again. Such a release does not
 * know the learner gate of the study notes, nor which conversations must stay on this server, so it may start only
 * after "rollback" has succeeded. deploy/privacy-gate.mjs, asked by systemd before the API and the worker start,
 * looks for the record written here: without it, or after "forward", the earlier release does not start.
 *
 *   node --env-file=… --import tsx scripts/release-privacy.ts <status|check-rollback|rollback|forward> --database <name> [--authorization <file>]
 *
 * "check-rollback" only says whether that authorization would be accepted now; it writes nothing.
 *
 * Counts only; no text of a learner is read out.
 */
import { readFileSync } from "node:fs";
import { type Connection, db, pool, rows, sql } from "../packages/database";
import { assertStopped, authorise, identity, reasonOf, recordAct, releaseOf } from "./lib/authorised";

const root = new URL("..", import.meta.url).pathname;
const arg = (name: string) => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; };
const what = process.argv[2];

/** What the earlier release could still give away. All must be 0 before it starts. */
const exposed = async (c: Connection = db) => (await rows<Record<string, number>>(sql`select
  (select count(*)::int from knowledge_chunks where locator like 'p10c:%') "studyNoteRows",
  (select count(*)::int from tutor_messages where status = 'cancelled') "unreadableAnswers",
  (select count(*)::int from tutor_messages where status = 'pending') "unfinishedAnswers",
  (select count(*)::int from tutor_messages where status = 'complete' and conversation_id in (select conversation_id from tutor_messages where role = 'assistant' and (local_only or provider is null or provider not in ('gemini','atlas')))) "privateTurns",
  (select count(*)::int from assessment_jobs j where skill = 'writing' and mode = 'dual' and consent_version is not null and status not in ('completed','completed_with_uncertainty','cancelled')
    and (coalesce(jsonb_array_length(nullif(context->'referenceDifferences', 'null')), 0) > 0 or (context->'visual'->>'cloudEligible') = 'false')
    and exists(select 1 from assessment_runs r where r.job_id = j.id and r.provider = 'local' and r.role like 'review:%' and r.status in ('completed','running'))) "privateReports"`, c))[0];
/** What must be the same afterwards: every conversation and report, and the money. */
const kept = async (c: Connection = db) => (await rows<Record<string, string>>(sql`select
  (select count(*) from tutor_conversations) conversations, (select count(*) from tutor_messages) messages,
  (select md5(coalesce(string_agg(id::text || md5(content), '' order by id), '')) from tutor_messages where status <> 'pending' and status <> 'cancelled' and coalesce(error, '') not in ('interrupted','cancelled')) texts,
  (select count(*) from assessment_jobs where result is not null) reports, (select md5(coalesce(string_agg(id::text || md5(result::text), '' order by id), '')) from assessment_jobs where result is not null) "reportTexts",
  (select count(*) || ':' || coalesce(sum(actual_usd), 0) from ai_usage) "aiUse", (select count(*) || ':' || coalesce(sum(usd), 0) from ai_operational_costs) "otherCosts", (select count(*) from ai_holdout) "heldOut"`, c))[0];

async function main() {
  if (what === "status") {
    if ((await identity()).name !== arg("--database")) throw new Error(`Connected to ${(await identity()).name}: name that database with --database`);
    const [open] = await rows<{ assessments: number; answers: number }>(sql`select (select count(*)::int from assessment_jobs where finished is null) assessments, (select count(*)::int from tutor_messages where status = 'pending') answers`);
    const [last] = await rows(sql`select action, target_id release, at::text from admin_audit where action in ('release.rollback_privacy','release.forward') order by id desc limit 1`);
    return { database: (await identity()).name, open, exposed: await exposed(), last: last ?? null };
  }
  const checkOnly = what === "check-rollback", act = checkOnly ? "rollback" : what;
  if (act !== "rollback" && act !== "forward") throw new Error("status, check-rollback, rollback or forward");
  const file = `scripts/phase10d-${act}.sql`;
  const { createHash } = await import("node:crypto");
  const text = readFileSync(`${root}${file}`, "utf8");
  const grant = await authorise(`release-${act}`, { named: arg("--database"), file: arg("--authorization"), root, inputs: { script: createHash("sha256").update(text).digest("hex") } });
  if (checkOnly) return { authorized: true };
  return db.transaction(async (tx) => {
    await assertStopped(tx);
    const before = { kept: await kept(tx), exposed: await exposed(tx) };
    await tx.execute(sql.raw(text));
    const after = { kept: await kept(tx), exposed: await exposed(tx) };
    for (const [k, v] of Object.entries(before.kept)) if (after.kept[k] !== v) throw new Error(`${k} changed: nothing was written`);
    if (what === "rollback") for (const [k, n] of Object.entries(after.exposed)) if (n) throw new Error(`${k}: ${n} left: nothing was written`);
    const summary = { before: before.exposed, after: after.exposed };
    await recordAct(tx, { action: what === "rollback" ? "release.rollback_privacy" : "release.forward", type: "release", target: grant?.release ?? releaseName(), by: grant?.approvedBy ?? "a rehearsal", summary });
    // The earlier release counts its own calls only. It cannot see these when it applies the monthly limit.
    const [{ usd }] = await rows<{ usd: number }>(sql`select coalesce(sum(usd), 0)::float8 usd from ai_operational_costs where occurred >= date_trunc('month', now(), 'UTC')`, tx);
    return { done: what, ...summary, kept: "unchanged", otherCostsThisMonthUsd: usd };
  });
}
const releaseName = () => { try { return releaseOf(root); } catch { return "uncommitted"; } };
main()
  .then((r) => console.log(JSON.stringify(r, null, 2)))
  .catch((e) => { console.error(reasonOf(e)); process.exitCode = 1; })
  .finally(() => pool.end());
