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

export type Client = { ip: string; kind: "public" | "tailnet" | "local" };

export function classify(forwardedFor: string | null): Client {
  const ip = forwardedFor?.split(",").at(-1)?.trim();
  if (!ip) return { ip: "127.0.0.1", kind: "local" };
  if (own.has(ip)) return { ip, kind: "public" };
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
  requests: { public: 1500, tailnet: 1500, local: 100_000, windowMs: 60_000 },
  signIn: { public: 20, tailnet: 20, local: 1000, windowMs: 10 * 60_000 },
} as const;
