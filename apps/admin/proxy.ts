import { type NextRequest, NextResponse } from "next/server";

/**
 * Defence in depth for the private portal: serve only this host and tailnet devices. Tailscale Serve
 * replaces any X-Forwarded-For a client sends, so a public address here means the portal was exposed
 * by mistake (for example through Funnel). Sign-in and backend authorization still apply to everyone.
 */
const isLoopback = (ip: string) => ip === "::1" || /^(::ffff:)?127\./.test(ip);
function isTailnet(ip: string) {
  const v4 = /^(?:::ffff:)?100\.(\d+)\./.exec(ip);
  if (v4) return Number(v4[1]) >= 64 && Number(v4[1]) <= 127;
  return ip.toLowerCase().startsWith("fd7a:115c:a1e0:");
}

export function proxy(request: NextRequest) {
  const chain = (request.headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const client = chain.reverse().find((ip) => !isLoopback(ip));
  if (client && !isTailnet(client))
    return new NextResponse("The admin portal is only available on the private network.", { status: 403, headers: { "content-type": "text/plain", "cache-control": "no-store" } });
  return NextResponse.next();
}

// /api/admin is excluded: the admin API applies the same address rule itself, and running this hook
// would make Next buffer (and cap at 10 MB) the streamed upload chunks.
export const config = { matcher: ["/((?!_next/static|icon.svg|api/admin).*)"] };
