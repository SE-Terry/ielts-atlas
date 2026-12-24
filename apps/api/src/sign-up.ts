import type { Request, Response } from "express";
import { z } from "zod";
import { auth, db, env, log, rows, sql } from "../../../packages/database";

/** Enough for a family and its friends. A flood of requests ends here instead of in the list the owner reads. */
export const MAX_WAITING = 50;

const request = z.strictObject({
  // No control characters, and none that turn the direction of the text: the owner must see the name as it is.
  name: z.string().trim().min(1).max(100).regex(/^[^\p{Cc}\u202a-\u202e\u2066-\u2069]+$/u),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(10).max(128),
});

/**
 * POST /api/auth/sign-up/request: somebody asks for an account. It is made as a learner who waits ('pending') and can
 * do nothing until the owner approves it in the admin portal. The answer is the same whether the address is new,
 * waiting or has an account, and a second request changes nothing: otherwise whoever asks again for an address could
 * put their own password on the account that is then approved.
 */
export async function requestAccount(req: Request, res: Response) {
  res.set("Cache-Control", "no-store");
  const refuse = (status: number, code: string, error: string) => res.status(status).json({ status, code, error });
  if (req.headers.origin && !env.ALLOWED_ORIGINS.includes(req.headers.origin)) return refuse(403, "INVALID_ORIGIN", "Origin not allowed");
  if (env.SIGNUP_REQUESTS !== "true") return refuse(403, "SIGN_UP_CLOSED", "New accounts are closed at the moment.");
  const input = request.safeParse(req.body);
  if (!input.success) return refuse(400, "INVALID_REQUEST", "Give a name, an email address and a password of 10 to 128 characters.");
  const { name, email, password } = input.data;
  try {
    // Before the address is looked up, so the time does not tell either whether it has an account.
    const hash = await (await auth.$context).password.hash(password);
    const outcome = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(61140)`);
      const [now] = await rows<{ waiting: number; known: boolean }>(sql`select (select count(*)::int from "user" where status='pending') waiting,
        exists(select 1 from "user" where lower(email)=${email}) known`, tx);
      if (now.waiting >= MAX_WAITING) return "full";
      if (now.known) return "known";
      const id = crypto.randomUUID();
      const made = await rows(sql`insert into "user"(id,name,email,"emailVerified","createdAt","updatedAt",role,status,status_changed)
        values(${id},${name},${email},false,now(),now(),'learner','pending',now()) on conflict(email) do nothing returning id`, tx);
      if (!made.length) return "known"; // made in the admin portal in this very moment
      await tx.execute(sql`insert into account(id,"accountId","providerId","userId",password,"createdAt","updatedAt")
        values(${crypto.randomUUID()},${id},'credential',${id},${hash},now(),now())`);
      return "waiting";
    });
    log.info({ event: "sign-up-request", outcome, client: req.headers["x-atlas-client-ip"] ?? null });
    if (outcome === "full") return refuse(429, "SIGN_UP_FULL", "Too many requests are waiting for approval. Ask the owner, or try again another day.");
    res.json({ ok: true });
  } catch (e) {
    log.error({ event: "sign-up-request", reason: e instanceof Error ? e.name : "unknown" });
    refuse(500, "INTERNAL", "Internal error");
  }
}
