import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql, type SQL } from "drizzle-orm";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { z } from "zod";
import pino from "pino";
export const env = z
  .object({
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    API_PORT: z.coerce.number().int().min(1).max(65535),
    AUTH_SECRET: z.string().min(32),
    AUTH_BASE_URL: z.url(),
    ALLOWED_ORIGINS: z.string().transform((x) => x.split(",").map((s) => z.url().parse(s.trim()))),
    DATASET_ROOT: z.string().min(1),
    ASSET_ROOT: z.string().min(1),
    // Better Auth's own registration, which makes an active account at once: only for provisioning and tests.
    ALLOW_SIGNUP: z.enum(["true", "false"]).default("false"),
    // The sign-up form of the site: whoever asks waits for the owner's approval. "false" closes it.
    SIGNUP_REQUESTS: z.enum(["true", "false"]).default("true"),
  })
  .parse(process.env);
export const log = pino();
export const pool = new Pool({ connectionString: env.DATABASE_URL, options: "-c timezone=UTC" });
export const db = drizzle(pool);
export type Connection = Pick<typeof db, "execute">;
export async function rows<T extends Record<string, unknown> = Record<string, unknown>>(
  q: SQL,
  c: Connection = db,
) {
  return (await c.execute<T>(q)).rows;
}
/**
 * Per-account lockout: after 5 wrong passwords within 15 minutes, sign-in for that email is
 * refused for 15 minutes, whoever is trying. In memory: a restart clears it.
 */
export const lockout = (() => {
  const FAILS = 5;
  const WINDOW = 15 * 60_000;
  const LOCK = 15 * 60_000;
  const state = new Map<string, { fails: number[]; until: number }>();
  const key = (email: string) => email.trim().toLowerCase();
  return {
    key,
    remaining(email: string, now = Date.now()) {
      const s = state.get(key(email));
      return s && s.until > now ? Math.round((s.until - now) / 1000) : 0;
    },
    fail(email: string, now = Date.now()) {
      if (state.size > 10_000) state.clear();
      const k = key(email);
      const s = state.get(k) ?? { fails: [], until: 0 };
      s.fails = [...s.fails.filter((t) => now - t < WINDOW), now];
      const locked = s.fails.length >= FAILS;
      if (locked) {
        s.until = now + LOCK;
        s.fails = [];
      }
      state.set(k, s);
      return locked;
    },
    clear(email: string) {
      state.delete(key(email));
    },
  };
})();
/**
 * Only an active account gets a session: not one that waits for approval, nor one disabled or archived in the admin
 * portal. It runs after the password was checked, so nobody else learns that an account exists or what state it is in.
 * The database refuses such a session too (migration 071).
 */
export async function activeOnly({ userId }: { userId: string }) {
  // to_jsonb keeps sign-in working on a database that has not yet run migration 070.
  const [u] = await rows<{ status: string | null }>(sql`select to_jsonb(u)->>'status' status from "user" u where id=${userId}`);
  if (u?.status === "pending")
    throw new APIError("FORBIDDEN", { code: "ACCOUNT_PENDING", message: "Your account is waiting for approval. You can sign in as soon as the owner has approved it." });
  if (u?.status && u.status !== "active")
    throw new APIError("FORBIDDEN", { code: "ACCOUNT_INACTIVE", message: "This account is switched off. Ask the owner of this site." });
}
/** Recheck the session and account together before every protected learner request. */
export async function learnerSession(headers: Headers) {
  const current = await auth.api.getSession({ headers });
  if (!current) return null;
  const [active] = await rows(sql`select 1 from session s join "user" u on u.id=s."userId"
    where s.id=${current.session.id} and u.id=${current.user.id}
      and u.status='active' and s."expiresAt">now()
      and not exists(select 1 from admin_sessions a where a.session_id=s.id)`);
  return active ? current : null;
}
export const auth = betterAuth({
  database: pool,
  secret: env.AUTH_SECRET,
  baseURL: env.AUTH_BASE_URL,
  trustedOrigins: env.ALLOWED_ORIGINS,
  emailAndPassword: { enabled: true, disableSignUp: env.ALLOW_SIGNUP !== "true", minPasswordLength: 10 },
  rateLimit: {
    enabled: true,
    storage: "memory",
    // Per client address. Public Funnel visitors share one address (see apps/web/lib/guard.ts).
    customRules: { "/sign-in/email": { window: 60, max: 10 } },
  },
  advanced: { ipAddress: { ipAddressHeaders: ["x-atlas-client-ip"] } },
  databaseHooks: { session: { create: { before: activeOnly } } },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;
      const wait = lockout.remaining(String(ctx.body?.email ?? ""));
      if (wait)
        throw new APIError("TOO_MANY_REQUESTS", {
          message: `Too many failed attempts for this account. Try again in ${Math.ceil(wait / 60)} minutes.`,
        });
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;
      const email = String(ctx.body?.email ?? "");
      const result = ctx.context.returned;
      if (isAPIError(result) && result.statusCode === 401) {
        // The client address as the web server classified it (see apps/web/lib/guard.ts).
        const client = ctx.request?.headers.get("x-atlas-client-ip") ?? null;
        if (lockout.fail(email)) log.warn({ event: "account-locked", email: lockout.key(email), client });
        else log.info({ event: "sign-in-failed", email: lockout.key(email), client });
      } else if (!isAPIError(result)) lockout.clear(email);
    }),
  },
});
export { sql };
