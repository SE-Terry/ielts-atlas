/**
 * Asked by systemd before the API and the worker of a release start (ExecStartPre, see deploy/systemd/privacy-gate.conf).
 * A release before Phase 10 may serve a database of Phase 10 only after scripts/release-privacy.ts rollback: it would
 * search the private study notes without their learner check and could send conversations to Gemini that must stay here.
 * Phase 10 itself may serve it again only after "forward". Anything unclear, a database that does not answer included,
 * means no.
 *
 * Installed outside the releases (~/atlas/bin), because the earlier releases do not contain it. Runs in the directory
 * of the release that is about to start, with that service's own settings.
 */
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const release = process.cwd();
const phase10 = existsSync(join(release, "packages/database/migrations/130_shared_ai.sql"));
const refuse = (why) => { console.error(`privacy gate: ${why}. This release does not start.`); process.exit(1); };
let client;
try {
  const { Client } = createRequire(join(release, "packages/database/package.json"))("pg");
  client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000, statement_timeout: 10_000 });
  await client.connect();
  const one = async (q) => (await client.query(q)).rows[0];
  const { migrated } = await one("select to_regclass('public.ai_tutor_requests') is not null migrated");
  if (!migrated) {
    if (phase10) refuse("the database has not been migrated");
  } else {
    const last = await one("select action from admin_audit where action in ('release.rollback_privacy','release.forward') order by id desc limit 1");
    const back = last?.action === "release.rollback_privacy";
    if (phase10 && back) refuse("the database is prepared for an earlier release: run release-privacy.ts forward and publish again");
    if (!phase10) {
      if (!back) refuse("the database holds private study notes and conversations of Phase 10: run release-privacy.ts rollback first");
      const { n } = await one("select (select count(*) from knowledge_chunks where locator like 'p10c:%')::int + (select count(*) from tutor_messages where status = 'cancelled')::int n");
      if (n) refuse("the private rows are back: run release-privacy.ts rollback again");
    }
  }
} catch (e) {
  refuse(`the database could not be checked (${e?.code ?? e?.name ?? "error"})`);
}
await client.end();
console.log(`privacy gate: passed for ${phase10 ? "Phase 10" : "an earlier release"}`);
