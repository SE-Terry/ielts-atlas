import express, { Router } from "express";
import { toNodeHandler } from "better-auth/node";
import { rows, sql } from "../../../../packages/database";
import { ai } from "./ai";
import { adminAuth } from "./auth";
import { catalog } from "./catalog";
import { courses } from "./courses";
import { exams } from "./exams";
import { adminEnv } from "./env";
import { handle, none } from "./http";
import { imports, resumeImports } from "./imports";
import { auditLog, overview } from "./overview";
import { system } from "./system";
import { textbooks } from "./textbooks";
import { users } from "./users";

const me = Router();
handle(me, "get", "/me", none, none, async ({ owner }) => {
  const sessions = await rows(sql`select s.id,s."createdAt" created,s."expiresAt" expires,s."userAgent" agent,s.id=${owner.session} current
    from session s join admin_sessions a on a.session_id=s.id where s."userId"=${owner.id} and s."expiresAt">now() order by s."createdAt" desc`);
  return { id: owner.id, name: owner.name, email: owner.email, sessions, learnerUrl: process.env.ADMIN_LEARNER_LINK ?? null };
});
handle(me, "post", "/me/sessions/revoke-others", none, none, async ({ owner, audit }) => {
  const r = await rows(sql`delete from session where "userId"=${owner.id} and id<>${owner.session}
    and id in (select session_id from admin_sessions) returning id`);
  await audit({ action: "admin.sessions_revoke", type: "session", target: owner.id, summary: { revoked: r.length } });
  return { revoked: r.length };
});

/**
 * The private admin API. Listens on loopback only; reached from the tailnet through Tailscale Serve
 * and the admin web app. Nothing here is imported by the learner API (apps/api/src/app.ts).
 */
export const isLoopback = (ip: string) => ip === "::1" || /^(::ffff:)?127\./.test(ip);
export function isTailnet(ip: string) {
  const v4 = /^(?:::ffff:)?100\.(\d+)\./.exec(ip);
  if (v4) return Number(v4[1]) >= 64 && Number(v4[1]) <= 127;
  return ip.toLowerCase().startsWith("fd7a:115c:a1e0:");
}

export function adminApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", false);
  app.use((req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
    });
    // Only loopback (the admin web server or Tailscale Serve on this host) may name the client.
    // Tailscale replaces any X-Forwarded-For a client sends; proxies on this host append loopback
    // hops, so the client is the rightmost non-loopback entry.
    const socket = req.socket.remoteAddress ?? "";
    const claimed = req.headers["x-forwarded-for"];
    const client = isLoopback(socket) && typeof claimed === "string" ? (claimed.split(",").map((s) => s.trim()).reverse().find((ip) => ip && !isLoopback(ip)) ?? socket) : socket;
    req.headers["x-atlas-client-ip"] = client;
    // Defence in depth: the portal is for this host and the tailnet only. A public address means it
    // was exposed by mistake (for example through Funnel); refuse before any route runs.
    if (!isLoopback(client) && !isTailnet(client)) {
      res.status(403).json({ status: 403, error: "The admin portal is only available on the private network" });
      return;
    }
    next();
  });
  app.get("/api/admin/health", (_req, res) => res.json({ ok: true }));
  app.all("/api/admin/auth/*splat", (req, res, next) => {
    // Sign-in and sign-out change state: same origin rule as every other write.
    if (req.method !== "GET" && req.headers.origin !== adminEnv.ADMIN_ORIGIN) {
      res.status(403).json({ status: 403, error: "Origin not allowed" });
      return;
    }
    next();
  }, toNodeHandler(adminAuth));
  const api = Router();
  // File chunks stream straight to disk unparsed; every other request (imports included) is JSON.
  const json = express.json({ limit: "2mb" });
  api.use((req, res, next) => (req.method === "PUT" && /^\/imports\/[^/]+\/files\//.test(req.path) ? next() : json(req, res, next)));
  api.use(imports);
  for (const r of [me, overview, users, textbooks, catalog, courses, exams, ai, system, auditLog]) api.use(r);
  app.use("/api/admin", api);
  app.use("/api/admin", (_req, res) => {
    res.status(404).json({ status: 404, error: "Not found" });
  });
  app.use(((err, _req, res, _next) => {
    const status = err.status === 413 ? 413 : 400;
    res.status(status).json({ status, error: status === 413 ? "Request too large" : "Invalid request" });
  }) as express.ErrorRequestHandler);
  return app;
}

export async function startAdmin() {
  const app = adminApp();
  await resumeImports();
  const server = app.listen(adminEnv.ADMIN_API_PORT, "127.0.0.1");
  server.keepAliveTimeout = 65_000; // longer than the portal keeps a connection, see main.ts
  return server;
}
