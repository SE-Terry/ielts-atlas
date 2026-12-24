import { type NextRequest, NextResponse } from "next/server";
import { LIMITS, classify, hit } from "@/lib/guard";

// The pages for people without a session.
const DOORS = ["/login", "/signup"];
const SESSION = ["__Secure-better-auth.session_token", "better-auth.session_token"];
// Read per request, so one build can serve the real API or an isolated test API.
const API = () => process.env.API_INTERNAL_URL ?? "http://127.0.0.1:3100";

function tooMany(seconds: number, api: boolean) {
  const headers = { "Retry-After": String(seconds), "Cache-Control": "no-store" };
  return api
    ? NextResponse.json({ status: 429, error: "Too many requests. Wait a moment and try again." }, { status: 429, headers })
    : new NextResponse("Too many requests. Wait a moment and try again.", { status: 429, headers });
}

// Runs before every page and API request.
// 1. Throttle by client (see lib/guard.ts).
// 2. Redirect public traffic that skipped the signed front door to it (ATLAS_PUBLIC_URL).
// 3. Apply the stricter budgets for signing in and signing up.
// 4. Tell the API who the client is, overwriting anything the browser sent.
// 5. Send visitors without a session cookie to the sign-in page (the server layout
//    still verifies the session with the API).
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const client = classify(request.headers.get("x-forwarded-for"), request.headers.get("x-atlas-edge"));
  const api = pathname.startsWith("/api/");
  const bucket = `${client.kind}:${client.ip}`;
  const wait = hit(`req:${bucket}`, LIMITS.requests[client.kind], LIMITS.requests.windowMs);
  if (wait) return tooMany(wait, api);
  // Public traffic must come through the front door, which identifies each visitor. Direct
  // Funnel requests (no valid signature) are throttled above, then sent to the front door
  // before any page, API route or sign-in is reached.
  const front = process.env.ATLAS_PUBLIC_URL;
  if (client.kind === "public" && front)
    return new NextResponse(null, { status: 308, headers: { Location: new URL(pathname + search, front).toString() } });
  // Without regard to case: the API finds its routes that way too.
  for (const [path, limit] of [["/api/auth/sign-in", LIMITS.signIn], ["/api/auth/sign-up", LIMITS.signUp]] as const)
    if (request.method === "POST" && pathname.toLowerCase().startsWith(path)) {
      const longer = hit(`${path}:${bucket}`, limit[client.kind], limit.windowMs);
      if (longer) return tooMany(longer, true);
    }

  // A form sent without its script would put what was typed into the address. The form no longer does that, but a tab
  // opened before the fix, or anything else, must not leave a password in the history either.
  if (DOORS.includes(pathname) && ["password", "email", "name"].some((k) => request.nextUrl.searchParams.has(k))) {
    const clean = new URL(pathname, client.host ? `https://${client.host}` : request.nextUrl.origin);
    const next = request.nextUrl.searchParams.get("next");
    if (next) clean.searchParams.set("next", next);
    return new NextResponse(null, { status: 303, headers: { Location: clean.toString(), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  }

  const forwarded = new Headers(request.headers);
  forwarded.set("x-atlas-client-ip", client.ip);
  forwarded.delete("x-real-ip");
  forwarded.delete("x-atlas-edge");
  // Same origin for the browser: /api/v1 and /api/auth are forwarded to the loopback API.
  if (api) return NextResponse.rewrite(new URL(pathname + search, API()), { request: { headers: forwarded } });

  const signedIn = SESSION.some((name) => request.cookies.has(name));
  const branding = pathname === "/og-image.jpg" || pathname === "/apple-touch-icon.png";
  if (!DOORS.includes(pathname) && !branding && !signedIn) {
    // Stay on the host the visitor used: the front door's domain, or this server's own name.
    const origin = client.host ? `https://${client.host}` : request.nextUrl.origin;
    const target = pathname === "/" ? "/login" : `/login?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(new URL(target, origin));
  }
  // Pass the requested path to server layouts so an expired session can return here.
  forwarded.set("x-atlas-path", pathname + search);
  return NextResponse.next({ request: { headers: forwarded } });
}

export const config = {
  // Everything except Next internals and static files.
  matcher: ["/((?!_next/|favicon.ico|icon.svg|robots.txt|fonts/|illustrations/).*)"],
};
