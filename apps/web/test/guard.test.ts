import { createHmac } from "node:crypto";
import { networkInterfaces } from "node:os";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { classify, hit, LIMITS, verifyEdge } from "@/lib/guard";

const SECRET = "test-secret-for-unit-tests-only";
const b64 = (s: string) => Buffer.from(s).toString("base64url");
function edge(ip: string, host: string, ts = Math.floor(Date.now() / 1000), secret = SECRET) {
  const payload = ["v1", ts, b64(ip), b64(host)].join(".");
  return `${payload}.${createHmac("sha256", secret).update(payload).digest("base64url")}`;
}
const ownTailnetIp = Object.values(networkInterfaces())
  .flat()
  .find((i) => i?.address.startsWith("100."))?.address;

describe("front-door signature", () => {
  it("accepts a fresh, correctly signed header", () => {
    expect(verifyEdge(edge("203.0.113.5", "atlas.example"), SECRET)).toEqual({ ip: "203.0.113.5", host: "atlas.example" });
  });
  it("rejects a wrong secret, a tampered address, a stale stamp and junk", () => {
    expect(verifyEdge(edge("203.0.113.5", "a.example", undefined, "other-secret"), SECRET)).toBeNull();
    const parts = edge("203.0.113.5", "a.example").split(".");
    parts[2] = b64("198.51.100.1");
    expect(verifyEdge(parts.join("."), SECRET)).toBeNull();
    expect(verifyEdge(edge("203.0.113.5", "a.example", Math.floor(Date.now() / 1000) - 600), SECRET)).toBeNull();
    expect(verifyEdge("v1.not.a.real.header", SECRET)).toBeNull();
    expect(verifyEdge(edge("203.0.113.5", "a.example"), undefined)).toBeNull();
  });
});

describe("client classification", () => {
  it("tells loopback, this machine, tailnet devices and internet traffic apart", () => {
    expect(classify(null)).toEqual({ ip: "127.0.0.1", kind: "local" });
    for (const loopback of ["127.0.0.1", "::1", "::ffff:127.0.0.1"]) expect(classify(loopback)).toMatchObject({ kind: "local" });
    if (ownTailnetIp) expect(classify(ownTailnetIp)).toEqual({ ip: ownTailnetIp, kind: "local" });
    expect(classify("100.101.102.103")).toEqual({ ip: "100.101.102.103", kind: "tailnet" });
    expect(classify("fd7a:115c:a1e0::1234")).toMatchObject({ kind: "tailnet" });
    expect(classify("198.51.100.20")).toEqual({ ip: "198.51.100.20", kind: "public" });
    // 100.x outside Tailscale's 100.64.0.0/10 range is an ordinary internet address.
    expect(classify("100.20.30.40")).toMatchObject({ kind: "public" });
  });
  it("trusts a signed visitor address only on internet traffic", () => {
    vi.stubEnv("ATLAS_EDGE_SECRET", SECRET);
    // Through the front door: X-Forwarded-For is Vercel's server address.
    expect(classify("18.163.40.67", edge("203.0.113.9", "front.example"))).toEqual({
      ip: "203.0.113.9",
      kind: "visitor",
      host: "front.example",
    });
    // A tailnet device cannot claim another address with a copied header.
    expect(classify("100.101.102.103", edge("203.0.113.9", "front.example"))).toMatchObject({ kind: "tailnet" });
    vi.unstubAllEnvs();
  });
});

describe("fixed-window limiter", () => {
  it("allows the limit, refuses the next, and resets after the window", () => {
    const key = `t:${Math.random()}`;
    for (let i = 0; i < 3; i++) expect(hit(key, 3, 1000, 10_000)).toBe(0);
    expect(hit(key, 3, 1000, 10_500)).toBe(1);
    expect(hit(key, 3, 1000, 11_000)).toBe(0);
  });
  it("lets an address try ten sign-ins in five minutes, then again", () => {
    const { visitor, windowMs } = LIMITS.signIn;
    const key = `s-${Math.random()}`;
    for (let i = 0; i < 10; i++) expect(hit(key, visitor, windowMs, 10_000)).toBe(0);
    expect(hit(key, visitor, windowMs, 10_000)).toBe(300);
    expect(hit(key, visitor, windowMs, 10_000 + 300_000)).toBe(0);
  });
});

describe("proxy", () => {
  it("overwrites client-supplied identity headers before they reach the API", async () => {
    const { proxy } = await import("../proxy");
    const request = new NextRequest("http://127.0.0.1:3000/api/v1/me", {
      headers: {
        "x-forwarded-for": "100.101.102.104",
        "x-atlas-client-ip": "1.2.3.4",
        "x-real-ip": "5.6.7.8",
        "x-atlas-edge": "v1.forged",
      },
    });
    const response = proxy(request);
    expect(response.headers.get("x-middleware-request-x-atlas-client-ip")).toBe("100.101.102.104");
    expect(response.headers.get("x-middleware-rewrite")).toBe("http://127.0.0.1:3100/api/v1/me");
    const overridden = response.headers.get("x-middleware-override-headers") ?? "";
    expect(overridden).not.toContain("x-real-ip");
    expect(overridden).not.toContain("x-atlas-edge");
  });
  it("sends a signed-out visitor to sign-in on the host they used", async () => {
    const { proxy } = await import("../proxy");
    const response = proxy(new NextRequest("http://127.0.0.1:3000/history"));
    expect(response.status).toBe(307);
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.port).toBe("3000");
    expect(location.pathname + location.search).toBe("/login?next=%2Fhistory");
  });
});

describe("credentials in the address", () => {
  it("are taken out by a redirect that keeps only the destination, before any page is made", async () => {
    const { proxy } = await import("../proxy");
    for (const query of ["email=a%40atlas.invalid&password=made-up-value&next=%2Fhistory", "password=&next=%2Fhistory", "email=a%40atlas.invalid&next=%2Fhistory"]) {
      const response = proxy(new NextRequest(`http://127.0.0.1:3000/login?${query}`));
      expect(response.status).toBe(303);
      expect(new URL(response.headers.get("location") ?? "").search).toBe("?next=%2Fhistory");
      expect(response.headers.get("referrer-policy")).toBe("no-referrer");
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    expect(proxy(new NextRequest("http://127.0.0.1:3000/login?next=%2Fhistory&expired=1")).headers.get("x-middleware-next")).toBe("1");
    const response = proxy(new NextRequest("http://127.0.0.1:3000/signup?name=A&email=a%40atlas.invalid&password=made-up-value"));
    const to = new URL(response.headers.get("location") ?? "");
    expect([response.status, to.pathname, to.search]).toEqual([303, "/signup", ""]);
  });
});

describe("creating an account", () => {
  it("has its page without a session, and nothing beside it", async () => {
    const { proxy } = await import("../proxy");
    expect(proxy(new NextRequest("http://127.0.0.1:3000/signup")).headers.get("x-middleware-next")).toBe("1");
    for (const path of ["/signup/more", "/signups"]) expect(proxy(new NextRequest(`http://127.0.0.1:3000${path}`)).headers.get("location")).toContain("/login?next=");
  });
  it("has its own budget per visitor, and does not use up the one for signing in", async () => {
    vi.stubEnv("ATLAS_EDGE_SECRET", SECRET);
    const { proxy } = await import("../proxy");
    const send = (path: string, ip: string) =>
      proxy(new NextRequest(`https://atlas.ts.example:8443/api/auth/${path}`, { method: "POST", headers: { "x-forwarded-for": "18.163.40.67", "x-atlas-edge": edge(ip, "front.example") } }));
    for (let i = 0; i < LIMITS.signUp.visitor; i++) expect(send("sign-up/request", "203.0.113.77").status).toBe(200);
    // Express answers to any spelling of its path, so the budget has to know them too.
    expect(send("SIGN-UP/Request", "203.0.113.77").status).toBe(429);
    const refused = send("sign-up/request", "203.0.113.77");
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(3500);
    expect(send("sign-in/email", "203.0.113.77").status).toBe(200);
    expect(send("sign-up/request", "203.0.113.78").status).toBe(200);
    vi.unstubAllEnvs();
  });
});

describe("direct Funnel access cannot bypass the front door", () => {
  const FRONT = "https://front.example";
  const funnel = (path: string, init: { method?: string; headers?: Record<string, string> } = {}) =>
    new NextRequest(`https://atlas.ts.example:8443${path}`, {
      method: init.method ?? "GET",
      // A direct internet request through Funnel: Tailscale writes the visitor's address.
      headers: { "x-forwarded-for": "198.51.100.20", ...init.headers },
    });
  async function run(path: string, init?: Parameters<typeof funnel>[1]) {
    vi.stubEnv("ATLAS_PUBLIC_URL", FRONT);
    vi.stubEnv("ATLAS_EDGE_SECRET", SECRET);
    try {
      const { proxy } = await import("../proxy");
      return proxy(funnel(path, init));
    } finally {
      vi.unstubAllEnvs();
    }
  }

  it("permits only exact branding paths through the signed front door without a session", async () => {
    const headers = { "x-atlas-edge": edge("203.0.113.5", "front.example"), "user-agent": "Twitterbot/1.0" };
    for (const path of ["/og-image.jpg", "/apple-touch-icon.png"]) {
      const response = await run(path, { headers });
      expect(response.headers.get("x-middleware-next")).toBe("1");
      expect(response.headers.get("location")).toBeNull();
      expect((await run(path)).status).toBe(308);
    }
    for (const path of ["/textbooks", "/og-image.jpg/private", "/apple-touch-icon.png.bak"]) {
      expect((await run(path, { headers })).headers.get("location")).toBe(
        `${FRONT}/login?next=${encodeURIComponent(path)}`,
      );
    }
  });

  it("redirects unsigned pages, API calls, file requests and sign-in to the front door", async () => {
    for (const [path, method] of [
      ["/history", "GET"],
      ["/api/v1/me", "GET"],
      ["/api/v1/assets/x/content?page=1", "GET"],
      ["/api/auth/sign-in/email", "POST"],
      ["/api/auth/sign-up/email", "POST"],
    ]) {
      const res = await run(path, { method });
      expect(res.status, path).toBe(308); // 308 keeps the method, so nothing is processed here
      expect(res.headers.get("location"), path).toBe(`${FRONT}${path}`);
      expect(res.headers.get("x-middleware-rewrite"), path).toBeNull();
    }
  });

  it("treats a forged, stale or wrongly keyed signature as unsigned", async () => {
    const now = Math.floor(Date.now() / 1000);
    for (const header of [
      "v1.forged.header.value.x",
      edge("203.0.113.5", "front.example", now - 600),
      edge("203.0.113.5", "front.example", now, "not-the-secret"),
    ]) {
      const res = await run("/api/v1/me", { headers: { "x-atlas-edge": header } });
      expect(res.status).toBe(308);
    }
  });

  it("passes a valid signed request with the visitor's address and strips the signature", async () => {
    const res = await run("/api/v1/me", {
      headers: {
        "x-forwarded-for": "18.163.40.67",
        "x-atlas-edge": edge("203.0.113.5", "front.example"),
        "x-atlas-client-ip": "9.9.9.9",
      },
    });
    expect(res.headers.get("x-middleware-request-x-atlas-client-ip")).toBe("203.0.113.5");
    expect(res.headers.get("x-middleware-override-headers") ?? "").not.toContain("x-atlas-edge");
    expect(new URL(res.headers.get("x-middleware-rewrite") ?? "").origin).toBe("http://127.0.0.1:3100");
  });

  it("never lets a tailnet device claim a visitor address with a copied signature", async () => {
    vi.stubEnv("ATLAS_EDGE_SECRET", SECRET);
    const { proxy } = await import("../proxy");
    const res = proxy(
      new NextRequest("https://atlas.ts.example:8443/api/v1/me", {
        headers: { "x-forwarded-for": "100.101.102.105", "x-atlas-edge": edge("203.0.113.5", "front.example") },
      }),
    );
    vi.unstubAllEnvs();
    expect(res.headers.get("x-middleware-request-x-atlas-client-ip")).toBe("100.101.102.105");
  });

  it("only ever forwards /api to the Atlas API, whatever the path says", async () => {
    for (const path of ["/api/v1/%2e%2e/%2e%2e/v1/models", "/api/../../v1/chat/completions", "/api/v1/..%2f..%2fadmin"]) {
      const res = await run(path, { headers: { "x-atlas-edge": edge("203.0.113.5", "front.example") } });
      const target = res.headers.get("x-middleware-rewrite");
      if (target) expect(new URL(target).origin, path).toBe("http://127.0.0.1:3100");
    }
  });
});
