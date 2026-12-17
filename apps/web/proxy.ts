import { type NextRequest, NextResponse } from "next/server";
import { LIMITS, classify, hit } from "@/lib/guard";

const SESSION = ["__Secure-better-auth.session_token", "better-auth.session_token"];

function tooMany(seconds: number, api: boolean) {
  const headers = { "Retry-After": String(seconds), "Cache-Control": "no-store" };
  return api
    ? NextResponse.json({ status: 429, error: "Too many requests. Wait a moment and try again." }, { status: 429, headers })
    : new NextResponse("Too many requests. Wait a moment and try again.", { status: 429, headers });
}

// Runs before every page and API request.
// 1. Throttle by client (see lib/guard.ts), with a stricter budget for sign-in attempts.
// 2. Tell the API who the client is, overwriting anything the browser sent.
// 3. Send visitors without a session cookie to the sign-in page (the server layout
//    still verifies the session with the API).
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const client = classify(request.headers.get("x-forwarded-for"));
  const api = pathname.startsWith("/api/");
  const bucket = client.kind === "public" ? "public" : `${client.kind}:${client.ip}`;

  const wait = hit(`req:${bucket}`, LIMITS.requests[client.kind], LIMITS.requests.windowMs);
  if (wait) return tooMany(wait, api);
  if (request.method === "POST" && pathname.startsWith("/api/auth/sign-in")) {
    const waitSignIn = hit(`signin:${bucket}`, LIMITS.signIn[client.kind], LIMITS.signIn.windowMs);
    if (waitSignIn) return tooMany(waitSignIn, true);
  }

  const forwarded = new Headers(request.headers);
  forwarded.set("x-atlas-client-ip", client.ip);
  forwarded.delete("x-real-ip");
  if (api) return NextResponse.next({ request: { headers: forwarded } });

  const signedIn = SESSION.some((name) => request.cookies.has(name));
  if (pathname !== "/login" && !signedIn) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  // Pass the requested path to server layouts so an expired session can return here.
  forwarded.set("x-atlas-path", pathname + search);
  return NextResponse.next({ request: { headers: forwarded } });
}

export const config = {
  // Everything except Next internals and static files.
  matcher: ["/((?!_next/|favicon.ico|icon.svg|robots.txt|fonts/).*)"],
};
