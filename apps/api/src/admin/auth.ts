import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { deleteSessionCookie } from "better-auth/cookies";
import { activeOnly, auth as learnerAuth, db, lockout, log, pool, rows, sql } from "../../../../packages/database";
import { adminEnv } from "./env";

/**
 * A second Better Auth instance over the same accounts, for the admin portal only.
 * - Own secret and cookie prefix: learner and admin cookies are not interchangeable.
 * - Sign-up is impossible; sessions last ADMIN_SESSION_HOURS and are not extended.
 * - Only active owners get a session; every admin session is registered in admin_sessions.
 */
export const adminAuth = betterAuth({
  database: pool,
  secret: adminEnv.ADMIN_AUTH_SECRET,
  baseURL: adminEnv.ADMIN_ORIGIN,
  basePath: "/api/admin/auth",
  trustedOrigins: [adminEnv.ADMIN_ORIGIN],
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 10 },
  session: {
    expiresIn: adminEnv.ADMIN_SESSION_HOURS * 3600,
    updateAge: adminEnv.ADMIN_SESSION_HOURS * 3600,
    disableSessionRefresh: true,
  },
  rateLimit: { enabled: true, storage: "memory", window: 60, max: 60, customRules: { "/sign-in/email": { window: 60, max: 5 } } },
  advanced: {
    cookiePrefix: "atlas-admin",
    useSecureCookies: adminEnv.ADMIN_ORIGIN.startsWith("https:"),
    defaultCookieAttributes: { sameSite: "strict", httpOnly: true, path: "/" },
    ipAddress: { ipAddressHeaders: ["x-atlas-client-ip"] },
  },
  databaseHooks: { session: { create: { before: activeOnly } } },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // Only sign-in, sign-out and session reads are offered.
      if (!["/sign-in/email", "/sign-out", "/get-session"].includes(ctx.path))
        throw new APIError("NOT_FOUND", { message: "Not found" });
      if (ctx.path !== "/sign-in/email") return;
      const email = String(ctx.body?.email ?? "");
      const wait = lockout.remaining(email);
      if (wait)
        throw new APIError("TOO_MANY_REQUESTS", {
          message: `Too many failed attempts. Try again in ${Math.ceil(wait / 60)} minutes.`,
        });
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;
      const email = String(ctx.body?.email ?? "");
      const result = ctx.context.returned;
      if (isAPIError(result)) {
        if (result.statusCode === 401) {
          if (lockout.fail(email)) log.warn({ event: "admin-account-locked", email: lockout.key(email) });
          else log.info({ event: "admin-sign-in-failed", email: lockout.key(email) });
          await audit({ actor: null, label: lockout.key(email), action: "admin.sign_in", type: "session", outcome: "failed" });
        }
        // The right password of an account that waits for approval or is switched off (activeOnly).
        if (result.statusCode === 403) await audit({ actor: null, label: lockout.key(email), action: "admin.sign_in", type: "session", outcome: "denied" });
        return;
      }
      lockout.clear(email);
      const session = ctx.context.newSession;
      if (!session) return;
      const [u] = await rows<{ role: string; status: string }>(sql`select role,status from "user" where id=${session.user.id}`);
      if (u?.role !== "owner" || u.status !== "active") {
        // A correct password is not enough: remove the session before the cookie is used.
        await rows(sql`delete from session where id=${session.session.id}`);
        deleteSessionCookie(ctx);
        await audit({ actor: session.user.id, label: session.user.email, action: "admin.sign_in", type: "session", outcome: "denied" });
        throw new APIError("FORBIDDEN", { message: "This account cannot use the admin portal." });
      }
      await rows(sql`insert into admin_sessions(session_id) values(${session.session.id}) on conflict do nothing`);
      await audit({ actor: session.user.id, label: session.user.email, action: "admin.sign_in", type: "session", target: session.session.id.slice(0, 8), outcome: "success" });
    }),
  },
});

export type AuditEntry = {
  actor: string | null;
  label: string;
  action: string;
  type: string;
  target?: string | null;
  outcome: "success" | "denied" | "failed";
  summary?: Record<string, unknown>;
  requestId?: string;
};
const SECRET_KEYS = /pass|token|secret|key|cookie|essay|answer_text|transcript|audio_data|body/i;
/** Drop anything that looks sensitive before it reaches the audit log. */
export function sanitize(value: unknown, depth = 0): unknown {
  if (depth > 4) return "…";
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => sanitize(v, depth + 1));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, SECRET_KEYS.test(k) ? "[redacted]" : sanitize(v, depth + 1)]),
    );
  if (typeof value === "string") return value.length > 300 ? `${value.slice(0, 300)}…` : value;
  return value;
}
export async function audit(e: AuditEntry) {
  await db.execute(sql`insert into admin_audit(actor,actor_label,action,target_type,target_id,outcome,summary,request_id)
    values(${e.actor},${e.label},${e.action},${e.type},${e.target ?? null},${e.outcome},${JSON.stringify(sanitize(e.summary ?? {}))},${e.requestId ?? null})`);
}

/** Learner-side password hashing and adapter, used to provision and reset learner accounts. */
export const learnerContext = () => learnerAuth.$context;
