import { createHmac, timingSafeEqual } from "node:crypto";
import { networkInterfaces } from "node:os";

/**
 * Request throttling at the web server, the only process reachable from outside.
 *
 * Tailscale Serve and Funnel replace X-Forwarded-For with the connecting address. Tailnet
 * devices arrive with their own tailnet address. Public Funnel visitors arrive with this
 * machine's own tailnet address, because Funnel does not reveal the visitor's IP, so all
 * public traffic shares one bucket. Requests without the header come from this machine.
 */
const own = new Set(
  Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && (i.address.startsWith("100.") || i.address.toLowerCase().startsWith("fd7a:115c:a1e0:")))
    .map((i) => i?.address),
);

export type Client = { ip: string; kind: "visitor" | "public" | "tailnet" | "local"; host?: string };

/**
 * Requests through the Vercel front door (apps/edge) carry `x-atlas-edge`, signed with
 * ATLAS_EDGE_SECRET: `v1.<unix seconds>.<b64url ip>.<b64url host>.<b64url hmac>`. A valid,
 * fresh signature identifies the visitor's real IP and the public host they used.
 */
export function verifyEdge(header: string | null, secret = process.env.ATLAS_EDGE_SECRET, now = Date.now()) {
  if (!header || !secret) return null;
  const parts = header.split(".");
  if (parts.length !== 5 || parts[0] !== "v1") return null;
  const [, ts, ip64, host64, sig] = parts;
  const age = now / 1000 - Number(ts);
  if (!Number.isFinite(age) || age > 300 || age < -60) return null;
  const expected = createHmac("sha256", secret).update(parts.slice(0, 4).join(".")).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const ip = Buffer.from(ip64, "base64url").toString();
  const host = Buffer.from(host64, "base64url").toString();
  return ip && host ? { ip, host } : null;
}

export function classify(forwardedFor: string | null, edge: string | null = null): Client {
  const ip = forwardedFor?.split(",").at(-1)?.trim();
  if (!ip) return { ip: "127.0.0.1", kind: "local" };
  if (own.has(ip)) {
    const visitor = verifyEdge(edge);
    return visitor ? { ip: visitor.ip, kind: "visitor", host: visitor.host } : { ip, kind: "public" };
  }
  return { ip, kind: "tailnet" };
}

type Window = { start: number; count: number };
const buckets = new Map<string, Window>();

/** Fixed-window counter. Returns seconds to wait when over the limit, otherwise 0. */
export function hit(key: string, limit: number, windowMs: number, now = Date.now()): number {
  if (buckets.size > 20_000) for (const [k, w] of buckets) if (now - w.start > 3_600_000) buckets.delete(k);
  const w = buckets.get(key);
  if (!w || now - w.start >= windowMs) {
    buckets.set(key, { start: now, count: 1 });
    return 0;
  }
  w.count += 1;
  return w.count > limit ? Math.ceil((w.start + windowMs - now) / 1000) : 0;
}

// Generous for real use (pages, data, page images, audio ranges), low enough to blunt floods.
export const LIMITS = {
  requests: { visitor: 600, public: 1500, tailnet: 1500, local: 100_000, windowMs: 60_000 },
  signIn: { visitor: 10, public: 20, tailnet: 20, local: 1000, windowMs: 10 * 60_000 },
} as const;
