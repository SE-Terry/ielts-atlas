import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response, Router } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { z } from "zod";
import { log, rows, sql } from "../../../../packages/database";
import { adminAuth, audit, type AuditEntry } from "./auth";
import { adminEnv } from "./env";

export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
    public detail?: unknown,
  ) {
    super(message);
  }
}
export type Owner = { id: string; name: string; email: string; session: string };
export type Ctx<P, Q> = {
  req: Request;
  res: Response;
  owner: Owner;
  p: P;
  q: Q;
  requestId: string;
  /** Record a privileged action in the append-only audit log. */
  audit: (e: Omit<AuditEntry, "actor" | "label" | "requestId" | "outcome"> & { outcome?: AuditEntry["outcome"] }) => Promise<void>;
};

/**
 * Authenticate an admin request: a valid admin-instance session (own secret and cookie), registered
 * in admin_sessions, for a user who is still an active owner. Checked on every request, so a demoted
 * or disabled owner loses access at once.
 */
export async function owner(req: Request): Promise<Owner> {
  const session = await adminAuth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session) throw new Problem(401, "Sign in to the admin portal");
  const [u] = await rows<{ role: string; status: string; registered: boolean }>(sql`
    select u.role,u.status,exists(select 1 from admin_sessions a where a.session_id=${session.session.id}) registered
    from "user" u where u.id=${session.user.id}`);
  if (!u?.registered || u.role !== "owner" || u.status !== "active") throw new Problem(403, "Owner access required");
  return { id: session.user.id, name: session.user.name, email: session.user.email, session: session.session.id };
}

/** CSRF and origin defence for state-changing requests. */
export function checkWrite(req: Request) {
  if (req.method === "GET" || req.method === "HEAD") return;
  if (req.headers.origin !== adminEnv.ADMIN_ORIGIN) throw new Problem(403, "Origin not allowed");
  // A custom header cannot be sent cross-site without a CORS preflight, which this API never grants.
  if (req.headers["x-atlas-admin"] !== "1") throw new Problem(403, "Missing admin request header");
}

type Method = "get" | "post" | "put" | "patch" | "delete";
export function handle<P extends z.ZodType, Q extends z.ZodType>(
  router: Router,
  method: Method,
  path: string,
  params: P,
  input: Q,
  run: (c: Ctx<z.infer<P>, z.infer<Q>>) => Promise<unknown>,
  opts: { raw?: boolean } = {},
) {
  router[method](path, async (req: Request, res: Response, _next: NextFunction) => {
    const start = performance.now();
    const requestId = randomUUID();
    res.set("Cache-Control", "no-store");
    res.set("X-Request-Id", requestId);
    let who: Owner | null = null;
    try {
      checkWrite(req);
      who = await owner(req);
      const p = params.safeParse(req.params);
      const q = input.safeParse(method === "get" ? req.query : opts.raw ? {} : (req.body ?? {}));
      if (!p.success || !q.success)
        throw new Problem(400, "Check the highlighted fields", (q.success ? p.error : q.error)?.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
      const actor = who;
      const result = await run({
        req,
        res,
        owner: actor,
        p: p.data,
        q: q.data,
        requestId,
        audit: (e) => audit({ ...e, outcome: e.outcome ?? "success", actor: actor.id, label: actor.email, requestId }),
      });
      if (!res.headersSent) res.json(result ?? { ok: true });
    } catch (e) {
      const problem = e instanceof Problem ? e : new Problem(500, "Something went wrong. The details are in the admin API log.");
      if (problem.status === 500) log.error({ admin: path, requestId, error: e instanceof Error ? `${e.name}: ${e.message.split("\n")[0].slice(0, 120)}` : "unknown", cause: e instanceof Error && e.cause instanceof Error ? e.cause.message.slice(0, 300) : undefined });
      if (problem.status === 403 && who === null && req.method !== "GET")
        await audit({ actor: null, label: "unauthenticated", action: `${method} ${path}`, type: "request", outcome: "denied", requestId }).catch(() => {});
      if (!res.headersSent) res.status(problem.status).json({ status: problem.status, error: problem.message, detail: problem.detail });
    } finally {
      log.info({ admin: `${method.toUpperCase()} ${path}`, status: res.statusCode, ms: Math.round(performance.now() - start) });
    }
  });
}

/** A text[] parameter. Drizzle would expand a JS array into a tuple, so pass an array literal. */
export const textArray = (values: string[]) =>
  sql`${`{${values.map((x) => `"${x.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`).join(",")}}`}::text[]`;

export const none = z.object({});
export const idParam = z.object({ id: z.string().min(1).max(200) });
export const uuidParam = z.object({ id: z.uuid() });
export const paging = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  q: z.string().trim().max(200).optional(),
});
export async function first<T extends Record<string, unknown>>(q: ReturnType<typeof sql>) {
  const r = (await rows<T>(q))[0];
  if (!r) throw new Problem(404, "Not found");
  return r;
}
