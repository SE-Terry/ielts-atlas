import { createHmac } from "node:crypto";
import { networkInterfaces } from "node:os";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { classify, hit, verifyEdge } from "@/lib/guard";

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
  it("treats a missing forwarded address as this machine and a tailnet peer as itself", () => {
    expect(classify(null)).toEqual({ ip: "127.0.0.1", kind: "local" });
    expect(classify("100.101.102.103")).toEqual({ ip: "100.101.102.103", kind: "tailnet" });
  });
  it.runIf(Boolean(ownTailnetIp))("uses a signed visitor address only for Funnel traffic", () => {
    vi.stubEnv("ATLAS_EDGE_SECRET", SECRET);
    expect(classify(ownTailnetIp as string)).toMatchObject({ kind: "public" });
    expect(classify(ownTailnetIp as string, edge("203.0.113.9", "front.example"))).toEqual({
      ip: "203.0.113.9",
      kind: "visitor",
      host: "front.example",
    });
    // A tailnet peer cannot claim another address with a header.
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
