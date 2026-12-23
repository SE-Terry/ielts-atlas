import { afterEach, describe, expect, it, vi } from "vitest";
import { signIn, waitText } from "@/lib/auth";

const answer = (status: number, body: unknown = {}, headers: Record<string, string> = {}) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status, headers })));
afterEach(() => vi.unstubAllGlobals());

describe("sign-in", () => {
  it("sends the password in the body of a POST and nowhere else", async () => {
    answer(200);
    expect(await signIn("a@atlas.invalid", "made-up-value")).toEqual({ ok: true });
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/auth/sign-in/email");
    expect(init).toMatchObject({ method: "POST", credentials: "same-origin" });
    expect(JSON.stringify(init?.headers)).not.toContain("made-up-value");
  });
  it("says how long to wait instead of 'a minute'", async () => {
    answer(429, { error: "Too many requests" }, { "Retry-After": "287" });
    expect(await signIn("a", "b")).toMatchObject({ ok: false, message: "Too many attempts. Wait 5 minutes, then try again." });
    answer(429, { message: "Too many requests. Please try again later." }, { "X-Retry-After": "41" });
    expect(await signIn("a", "b")).toMatchObject({ message: "Too many attempts. Wait a minute, then try again." });
    answer(429, { message: "Too many failed attempts for this account. Try again in 15 minutes." });
    expect(await signIn("a", "b")).toMatchObject({ message: "Too many failed attempts for this account. Try again in 15 minutes." });
    expect(waitText(new Headers())).toBe("a few minutes");
  });
  it("gives up on a server that does not answer, and tells that from no connection", async () => {
    vi.stubGlobal("fetch", (_: string, init: RequestInit) => new Promise((_ok, fail) => init.signal?.addEventListener("abort", () => fail(init.signal?.reason))));
    expect(await signIn("a", "b", 30)).toMatchObject({ ok: false, message: expect.stringContaining("too long") });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    expect(await signIn("a", "b")).toMatchObject({ ok: false, message: expect.stringContaining("could not be reached") });
  });
});
