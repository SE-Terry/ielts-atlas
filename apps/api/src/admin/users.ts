import { randomInt } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { aiAccess, aiConfig } from "../../../../packages/ai";
import { preferences } from "../../../../packages/contracts";
import { db, rows, sql } from "../../../../packages/database";
import { learnerContext } from "./auth";
import { first, handle, idParam, none, Problem } from "./http";

export const users = Router();
const role = z.enum(["owner", "learner"]);
/** What the owner can set. 'pending' only comes from the sign-up form and ends with approve or decline. */
const status = z.enum(["active", "disabled", "archived"]);
const email = z.email().max(254).transform((e) => e.trim().toLowerCase());
const name = z.string().trim().min(1).max(100);
const password = z.string().min(10).max(128);

/** A readable one-time password: 4 groups of 4 from an unambiguous alphabet (~80 bits). */
export function temporaryPassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyzACDEFGHJKLMNPQRTUVWXY34679";
  return Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join("")).join("-");
}

const activity = sql`greatest(
  (select max("updatedAt") from session s where s."userId"=u.id),
  (select max(started) from practices p where p.owner=u.id),
  (select max(reviewed) from reviews r where r.owner=u.id))`;

handle(
  users,
  "get",
  "/users",
  none,
  z.object({ q: z.string().trim().max(200).optional(), status: z.enum(["pending", ...status.options]).optional(), role: role.optional() }),
  async ({ q }) => {
    const config = aiConfig();
    const list = await rows<{ id: string; name: string; email: string; role: string; status: string; created: string; last: string | null; module: string | null; ai_mode: string | null }>(sql`
      select u.id,u.name,u.email,u.role,u.status,u."createdAt" created,${activity} last,
        pr.preferences->>'module' module, ap.mode ai_mode
      from "user" u left join profiles pr on pr.owner=u.id left join learner_ai_preferences ap on ap.owner=u.id
      where (${q.q ?? null}::text is null or u.name ilike '%'||${q.q ?? ""}||'%' or u.email ilike '%'||${q.q ?? ""}||'%')
        and (${q.status ?? null}::text is null or u.status=${q.status ?? ""})
        and (${q.role ?? null}::text is null or u.role=${q.role ?? ""})
      order by u.status='active' desc, u.role='owner' desc, u.name limit 500`);
    return list.map((u) => ({ ...u, ai: aiAccess(config, u.id) }));
  },
);

handle(users, "get", "/users/:id", idParam, none, async ({ p }) => {
  const u = await first<Record<string, unknown>>(sql`
    select u.id,u.name,u.email,u.role,u.status,u.status_changed,u."createdAt" created,${activity} last,
      coalesce(pr.preferences,'{}') preferences, ap.mode ai_mode, ap.cloud_consent_at
    from "user" u left join profiles pr on pr.owner=u.id left join learner_ai_preferences ap on ap.owner=u.id where u.id=${p.id}`);
  const [counts] = await rows(sql`select
    (select count(*) from practices where owner=${p.id})::int practices,
    (select count(*) from submissions s join practices x on x.id=s.session_id where x.owner=${p.id})::int submissions,
    (select count(*) from assessment_jobs where owner=${p.id})::int assessments,
    (select count(*) from speech_recordings where owner=${p.id})::int recordings,
    (select count(*) from cards where owner=${p.id})::int cards,
    (select count(*) from reviews where owner=${p.id})::int reviews,
    (select count(*) from bookmarks where owner=${p.id})::int bookmarks,
    (select count(*) from wb_sessions where owner=${p.id})::int workbooks,
    (select count(*) from wb_notes where owner=${p.id})::int notes,
    (select count(*) from wb_positions where owner=${p.id})::int reading_positions,
    (select count(*) from session where "userId"=${p.id} and "expiresAt">now())::int sessions`);
  return { ...u, history: counts, ai: aiAccess(aiConfig(), p.id) };
});

/** The last active owner can never be demoted, disabled, archived or deleted. */
async function guardLastOwner(id: string, next: { role?: string; status?: string }) {
  const [u] = await rows<{ role: string; status: string }>(sql`select role,status from "user" where id=${id}`);
  if (!u) throw new Problem(404, "Not found");
  const losesOwner = u.role === "owner" && u.status === "active" && ((next.role && next.role !== "owner") || (next.status && next.status !== "active"));
  if (!losesOwner) return;
  const [{ n }] = await rows<{ n: number }>(sql`select count(*)::int n from "user" where role='owner' and status='active' and id<>${id}`);
  if (n === 0) throw new Problem(409, "This is the last active owner. Make another account an owner first.");
}

handle(
  users,
  "post",
  "/users",
  none,
  z.strictObject({
    name,
    email,
    password: password.optional(),
    role: role.default("learner"),
    status: z.enum(["active", "disabled"]).default("active"),
    preferences: preferences.optional(),
  }),
  async ({ q, audit }) => {
    const ctx = await learnerContext();
    if (await ctx.internalAdapter.findUserByEmail(q.email)) throw new Problem(409, "An account with this email already exists");
    const generated = q.password ? null : temporaryPassword();
    const secret = q.password ?? (generated as string);
    const hash = await ctx.password.hash(secret);
    const user = { id: crypto.randomUUID() };
    await db.transaction(async (tx) => {
      await tx.execute(sql`insert into "user"(id,name,email,"emailVerified","createdAt","updatedAt") values(${user.id},${q.name},${q.email},true,now(),now())`);
      await tx.execute(sql`insert into account(id,"accountId","providerId","userId",password,"createdAt","updatedAt")
        values(${crypto.randomUUID()},${user.id},'credential',${user.id},${hash},now(),now())`);
    });
    await rows(sql`update "user" set role=${q.role},status=${q.status},status_changed=now() where id=${user.id}`);
    if (q.preferences)
      await rows(sql`insert into profiles(owner,preferences) values(${user.id},${JSON.stringify(q.preferences)}) on conflict(owner) do update set preferences=excluded.preferences`);
    await audit({ action: "user.create", type: "user", target: user.id, summary: { email: q.email, role: q.role, status: q.status, generatedPassword: !!generated } });
    // A generated password is shown once to the owner and never stored or logged in clear.
    return { id: user.id, temporaryPassword: generated };
  },
);

handle(
  users,
  "patch",
  "/users/:id",
  idParam,
  z.strictObject({ name: name.optional(), email: email.optional(), role: role.optional(), preferences: preferences.optional() }),
  async ({ p, q, audit, owner }) => {
    await guardLastOwner(p.id, { role: q.role });
    if (q.role === "owner" && (await rows(sql`select 1 from "user" where id=${p.id} and status='pending'`)).length) throw new Problem(409, "Approve the request before you make this person an owner.");
    if (q.role && p.id === owner.id && q.role !== "owner") throw new Problem(409, "You cannot remove your own owner role. Ask another owner.");
    const before = await first<{ name: string; email: string; role: string }>(sql`select name,email,role from "user" where id=${p.id}`);
    if (q.email && q.email !== before.email && (await rows(sql`select 1 from "user" where lower(email)=${q.email} and id<>${p.id}`)).length)
      throw new Problem(409, "Another account already uses this email");
    await db.transaction(async (tx) => {
      await tx.execute(sql`update "user" set name=coalesce(${q.name ?? null},name), email=coalesce(${q.email ?? null},email),
        role=coalesce(${q.role ?? null},role), "updatedAt"=now() where id=${p.id}`);
      if (q.preferences)
        await tx.execute(sql`insert into profiles(owner,preferences) values(${p.id},${JSON.stringify(q.preferences)})
          on conflict(owner) do update set preferences=excluded.preferences`);
      // A changed sign-in identity or role ends existing sessions.
      if ((q.email && q.email !== before.email) || (q.role && q.role !== before.role))
        await tx.execute(sql`delete from session where "userId"=${p.id}`);
    });
    await audit({
      action: q.role && q.role !== before.role ? "user.role_change" : "user.update",
      type: "user",
      target: p.id,
      summary: { fields: Object.keys(q), role: q.role && q.role !== before.role ? { from: before.role, to: q.role } : undefined },
    });
    return { ok: true };
  },
);

handle(users, "post", "/users/:id/status", idParam, z.strictObject({ status }), async ({ p, q, audit, owner }) => {
  if (p.id === owner.id && q.status !== "active") throw new Problem(409, "You cannot disable your own account here");
  await guardLastOwner(p.id, { status: q.status });
  const [u] = await rows<{ status: string }>(sql`select status from "user" where id=${p.id}`);
  if (!u) throw new Problem(404, "Not found");
  if (u.status === "pending") throw new Problem(409, "This person is waiting for approval. Approve or decline the request.");
  await db.transaction(async (tx) => {
    await tx.execute(sql`update "user" set status=${q.status},status_changed=now(),"updatedAt"=now() where id=${p.id}`);
    // Study history is untouched; only the ability to sign in changes.
    if (q.status !== "active") await tx.execute(sql`delete from session where "userId"=${p.id}`);
  });
  await audit({ action: q.status === "active" ? "user.restore" : q.status === "archived" ? "user.archive" : "user.disable", type: "user", target: p.id, summary: { from: u.status, to: q.status } });
  return { ok: true };
});

/**
 * The answer to a request from the sign-up form. Both act only while it is waiting, so a request that was answered in
 * another tab stays as it was answered. Approving keeps the password the person chose. Declining removes the account:
 * it never had a session, so there is nothing to keep, and the person may ask again.
 */
const answered = () => new Problem(409, "This request is not waiting any more. Reload the page.");
handle(users, "post", "/users/:id/approve", idParam, none, async ({ p, audit }) => {
  const [u] = await rows<{ email: string }>(sql`update "user" set status='active',status_changed=now(),"updatedAt"=now() where id=${p.id} and status='pending' returning email`);
  if (!u) throw answered();
  await audit({ action: "user.approve", type: "user", target: p.id, summary: { email: u.email } });
  return { ok: true };
});
handle(users, "post", "/users/:id/decline", idParam, none, async ({ p, audit }) => {
  const [u] = await rows<{ email: string }>(sql`delete from "user" where id=${p.id} and status='pending' returning email`);
  if (!u) throw answered();
  await audit({ action: "user.decline", type: "user", target: p.id, summary: { email: u.email } });
  return { ok: true };
});

handle(
  users,
  "post",
  "/users/:id/password",
  idParam,
  z.strictObject({ password: password.optional() }),
  async ({ p, q, audit }) => {
    await first(sql`select id from "user" where id=${p.id}`);
    const ctx = await learnerContext();
    const generated = q.password ? null : temporaryPassword();
    const hash = await ctx.password.hash(q.password ?? (generated as string));
    const updated = await rows(sql`update account set password=${hash},"updatedAt"=now() where "userId"=${p.id} and "providerId"='credential' returning id`);
    if (!updated.length)
      await rows(sql`insert into account(id,"accountId","providerId","userId",password,"createdAt","updatedAt")
        values(${crypto.randomUUID()},${p.id},'credential',${p.id},${hash},now(),now())`);
    await rows(sql`delete from session where "userId"=${p.id}`);
    await audit({ action: "user.password_reset", type: "user", target: p.id, summary: { generated: !!generated, sessionsRevoked: true } });
    return { temporaryPassword: generated };
  },
);

handle(users, "post", "/users/:id/sessions/revoke", idParam, none, async ({ p, audit, owner }) => {
  const removed = await rows(sql`delete from session where "userId"=${p.id} and (${p.id}<>${owner.id} or id<>${owner.session}) returning id`);
  await audit({ action: "user.sessions_revoke", type: "user", target: p.id, summary: { revoked: removed.length } });
  return { revoked: removed.length };
});

/**
 * Permanent deletion: only for a disabled or archived learner, never an owner, and only with the
 * email typed back. Learner tables cascade from "user"; practices and their submissions do not, so
 * they are removed explicitly in the same transaction. The dependency counts are returned first by
 * GET /users/:id (history) and must be confirmed in the request.
 */
handle(
  users,
  "delete",
  "/users/:id",
  idParam,
  z.strictObject({ confirmEmail: email, acknowledgeHistory: z.literal(true) }),
  async ({ p, q, audit }) => {
    const u = await first<{ email: string; role: string; status: string }>(sql`select email,role,status from "user" where id=${p.id}`);
    if (u.role === "owner") throw new Problem(409, "Owners cannot be deleted. Change the role first.");
    if (u.status === "active") throw new Problem(409, "Disable or archive the account before deleting it.");
    if (q.confirmEmail !== u.email) throw new Problem(400, "The confirmation email does not match");
    const [counts] = await rows<Record<string, number>>(sql`select
      (select count(*) from practices where owner=${p.id})::int practices,
      (select count(*) from assessment_jobs where owner=${p.id})::int assessments,
      (select count(*) from cards where owner=${p.id})::int cards`);
    await db.transaction(async (tx) => {
      await tx.execute(sql`delete from reviews where owner=${p.id}`);
      await tx.execute(sql`delete from cards where owner=${p.id}`);
      const words = await rows<{ id: string }>(sql`delete from own_words where owner=${p.id} returning id`, tx);
      if (words.length) await tx.execute(sql`delete from identities where id in ${words.map((w) => w.id)}`);
      await tx.execute(sql`delete from submissions where session_id in (select id from practices where owner=${p.id})`);
      await tx.execute(sql`delete from selections where session_id in (select id from practices where owner=${p.id})`);
      // Before practices: an attempt can name a practice, and attempts may only be deleted, not changed.
      await tx.execute(sql`delete from wb_exercise_attempts where owner=${p.id}`);
      await tx.execute(sql`delete from practices where owner=${p.id}`);
      await tx.execute(sql`delete from "user" where id=${p.id}`);
    });
    await audit({ action: "user.delete", type: "user", target: p.id, summary: { email: u.email, removed: counts } });
    return { ok: true };
  },
);
