import { ipAddress, rewrite } from "@vercel/functions";

/**
 * IELTS Atlas front door. Every request is forwarded to the home server (ATLAS_ORIGIN,
 * reached through Tailscale Funnel) with `x-atlas-edge`, which carries the visitor's IP
 * and the host they used, signed with ATLAS_EDGE_SECRET. The home server trusts the
 * address only when the signature is valid and fresh (apps/web/lib/guard.ts). Nothing
 * is stored or cached here beyond what the home server's Cache-Control allows.
 */
const encoder = new TextEncoder();
let key: Promise<CryptoKey> | undefined;

function b64url(bytes: Uint8Array) {
  return Buffer.from(bytes).toString("base64url");
}

async function sign(payload: string) {
  key ??= crypto.subtle.importKey(
    "raw",
    encoder.encode(process.env.ATLAS_EDGE_SECRET ?? ""),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", await key, encoder.encode(payload))));
}

export default async function proxy(request: Request) {
  const origin = process.env.ATLAS_ORIGIN;
  if (!origin || !process.env.ATLAS_EDGE_SECRET)
    return new Response("IELTS Atlas front door is not configured.", { status: 503 });
  const url = new URL(request.url);
  const ip = ipAddress(request) ?? "";
  const payload = [
    "v1",
    Math.floor(Date.now() / 1000),
    b64url(encoder.encode(ip)),
    b64url(encoder.encode(url.host)),
  ].join(".");
  const headers = new Headers(request.headers);
  headers.set("x-atlas-edge", `${payload}.${await sign(payload)}`);
  return rewrite(new URL(url.pathname + url.search, origin), { request: { headers } });
}
