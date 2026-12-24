import { afterEach, describe, expect, it, vi } from "vitest";
import { signIn, signUp, waitText } from "@/lib/auth";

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
  it("tells an account that waits for approval and one that is switched off from a wrong address", async () => {
    answer(403, { code: "ACCOUNT_PENDING", message: "Your account is waiting for approval." });
    expect(await signIn("a", "b")).toEqual({ ok: false, waiting: true, message: "Your account is waiting for approval." });
    answer(403, { code: "ACCOUNT_INACTIVE", message: "This account is switched off." });
    expect(await signIn("a", "b")).toEqual({ ok: false, message: "This account is switched off." });
    answer(403, { code: "INVALID_ORIGIN", message: "Invalid origin" });
    expect(await signIn("a", "b")).toMatchObject({ message: expect.stringContaining("usual address") });
  });
});

describe("sign-up", () => {
  it("sends the request in the body of a POST and nowhere else", async () => {
    answer(200, { ok: true });
    expect(await signUp("Name", "a@atlas.invalid", "made-up-value")).toEqual({ ok: true });
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/auth/sign-up/request");
    expect(JSON.parse(String(init?.body))).toEqual({ name: "Name", email: "a@atlas.invalid", password: "made-up-value" });
  });
  it("says why it did not work", async () => {
    answer(429, { error: "Too many requests are waiting for approval.", code: "SIGN_UP_FULL" });
    expect(await signUp("n", "a", "b")).toEqual({ ok: false, message: "Too many requests are waiting for approval." });
    answer(429, { error: "Too many requests" }, { "Retry-After": "1500" });
    expect(await signUp("n", "a", "b")).toMatchObject({ message: "Too many requests from your connection. Wait 25 minutes, then try again." });
    answer(403, { error: "New accounts are closed at the moment.", code: "SIGN_UP_CLOSED" });
    expect(await signUp("n", "a", "b")).toMatchObject({ message: "New accounts are closed at the moment." });
    answer(500);
    expect(await signUp("n", "a", "b")).toMatchObject({ message: expect.stringContaining("server problem") });
  });
});
