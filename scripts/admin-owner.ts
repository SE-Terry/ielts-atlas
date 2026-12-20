/**
 * One-time owner bootstrap for the admin portal (Phase 6D). Runs on the server only.
 *   pnpm admin:owner <email>          make an existing account the first owner
 * Refuses when an active owner already exists: further owners are made in the portal by an owner,
 * so the action is audited. Creates no account and sets no password.
 */
import { z } from "zod";
import { pool, rows, sql } from "../packages/database";

try {
  const email = z.email().parse(process.argv[2]).toLowerCase();
  const [{ owners }] = await rows<{ owners: number }>(sql`select count(*)::int owners from "user" where role='owner' and status='active'`);
  if (owners > 0) {
    console.error("An active owner already exists. Use the admin portal (Users) to add another owner.");
    process.exitCode = 1;
  } else {
    const r = await rows<{ id: string }>(sql`update "user" set role='owner',status='active',status_changed=now() where lower(email)=${email} returning id`);
    if (!r.length) {
      console.error("No account with that email. Create it first (pnpm user:create).");
      process.exitCode = 1;
    } else {
      await rows(sql`insert into admin_audit(actor,actor_label,action,target_type,target_id,outcome,summary)
        values(null,'server bootstrap','user.bootstrap_owner','user',${r[0].id},'success','{}')`);
      console.log("Owner set. Sign in to the admin portal with this account.");
    }
  }
} catch {
  console.error("Bootstrap failed. Check the email and that migration 070 has run.");
  process.exitCode = 1;
} finally {
  await pool.end();
}
