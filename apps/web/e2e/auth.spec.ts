import { expect, test } from "@playwright/test";
import { credentials, knowsAtlas } from "./helpers";

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("protected pages redirect to sign-in and keep the destination", async ({ page }) => {
    await page.goto("/vocabulary");
    await expect(page).toHaveURL(/\/login\?next=%2Fvocabulary/);
  });

  test("API rejects requests without a session", async ({ request }) => {
    expect((await request.get("/api/v1/me")).status()).toBe(401);
  });

  test("wrong password shows a plain error", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(credentials().email);
    await page.getByLabel("Password").fill("definitely-not-the-password");
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("before the script of the page has loaded, nothing is submitted and the address stays clean", async ({ page }) => {
    await page.route(/\.js(\?|$)/, (r) => r.abort());
    await page.goto("/login");
    await page.getByLabel("Email").fill("nobody@atlas.invalid");
    await page.getByLabel("Password").fill("made-up-value");
    await expect(page.getByRole("button", { name: /sign in/i })).toBeDisabled();
    await page.getByLabel("Password").press("Enter");
    await page.locator("form").evaluate((f: HTMLFormElement) => f.submit()); // even if something submits it
    await page.waitForLoadState();
    expect(page.url()).not.toContain("made-up-value");
  });

  test("a slow script: the page explains the wait and works as soon as the script is there", async ({ page }) => {
    const go: (() => void)[] = [];
    let held = true;
    await page.route(/\.js(\?|$)/, async (r) => {
      if (held) await new Promise<void>((ok) => go.push(ok));
      await r.continue();
    });
    await page.goto("/login", { waitUntil: "commit" });
    await expect(page.getByRole("button", { name: /sign in/i })).toBeDisabled();
    await expect(page.getByText("has not finished loading")).toBeHidden();
    await expect(page.getByText("has not finished loading")).toBeVisible({ timeout: 12_000 });
    held = false;
    for (const f of go) f();
    await expect(page.getByRole("button", { name: /sign in/i })).toBeEnabled();
    await expect(page.getByText("has not finished loading")).toHaveCount(0);
  });

  test("a script that breaks: nothing can be submitted into the address", async ({ page }) => {
    await page.route(/\.js(\?|$)/, (r) => r.fulfill({ contentType: "text/javascript", body: "throw new Error('broken')" }));
    await page.goto("/login");
    await expect(page.getByRole("button", { name: /sign in/i })).toBeDisabled();
    expect(await page.locator("form").getAttribute("method")).toBe("post");
  });

  test("the connection breaks or stalls while signing in: a plain message, then the next try works", async ({ page, context }) => {
    const { email, password } = credentials();
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await context.setOffline(true);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByText("The study server could not be reached.")).toBeVisible();
    await context.setOffline(false);
    expect(new URL(page.url()).search).toBe("");
    await expect(page.getByLabel("Password")).toHaveValue(password);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("the script files of the next page never arrive: the page itself is there all the same", async ({ page }) => {
    const { email, password } = credentials();
    await page.goto("/login?next=%2Fvocabulary");
    await page.waitForLoadState("networkidle");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.route(/\/_next\/static\/.*\.js/, () => {}); // asked for, never answered
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/vocabulary/i, { timeout: 15_000 });
    await expect(page).toHaveURL(/\/vocabulary$/);
  });

  test("a password in the address is taken out and does not stay in the history", async ({ page }) => {
    await page.goto("/login?email=nobody%40atlas.invalid&password=made-up-value&next=%2Fhistory");
    await expect(page).toHaveURL(/\/login\?next=%2Fhistory$/);
    const seen: string[] = [];
    page.on("request", (r) => seen.push(r.url(), r.headers().referer ?? ""));
    await page.reload();
    await page.goto("/login");
    await page.goBack();
    expect(page.url()).not.toContain("made-up-value");
    expect(seen.join(" ")).not.toContain("made-up-value");
  });

  test("the session cookie cannot be read by a script; no address or history entry holds a credential", async ({ page, context }) => {
    const { email, password } = credentials();
    const urls: string[] = [];
    page.on("request", (r) => urls.push(r.url()));
    await page.goto("/history");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    const [sent] = await Promise.all([page.waitForRequest(/sign-in\/email/), page.getByRole("button", { name: /sign in/i }).click()]);
    expect(sent.method()).toBe("POST");
    await expect(page).toHaveURL(/\/history$/);
    for (const secret of [password, encodeURIComponent(email)]) expect(urls.filter((u) => u.includes(secret))).toEqual([]);
    const session = (await context.cookies()).find((c) => c.name.endsWith("better-auth.session_token"));
    expect(session).toMatchObject({ httpOnly: true, sameSite: "Lax" });
    expect(await page.evaluate(() => document.cookie)).not.toContain("session_token");
    await page.goBack(); // sign-in replaced itself: back does not show the form again
    expect(page.url()).not.toContain("/login");
  });

  test("signing out ends the session on the server, not only in this browser", async ({ page, context, playwright, baseURL }) => {
    const { email, password } = credentials();
    await knowsAtlas(page, email);
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/$/);
    const copied = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: (await context.cookies()).map((c) => `${c.name}=${c.value}`).join("; ") } });
    expect((await copied.get("/api/v1/me")).status()).toBe(200);
    await page.getByRole("button", { name: /^Account:/ }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);
    expect((await copied.get("/api/v1/me")).status()).toBe(401);
    await copied.dispose();
  });

  test("sign-in from a foreign origin is refused", async ({ request }) => {
    const res = await request.post("/api/auth/sign-in/email", {
      headers: { Origin: "https://attacker.example" },
      data: credentials(),
    });
    expect(res.status()).toBe(403);
  });

  test("sign in, return to the requested page, sign out", async ({ page }) => {
    const { email, password } = credentials();
    await page.goto("/history");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/history$/);
    await page.getByRole("button", { name: /^Account:/ }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("signed out, without JavaScript", () => {
  test.use({ storageState: { cookies: [], origins: [] }, javaScriptEnabled: false });
  test("the page says that it needs JavaScript and cannot send the password", async ({ page }) => {
    await page.goto("/login");
    // This switch of the test browser does not make Chromium show <noscript>, so the text is looked up in the page as sent.
    expect(await (await page.request.get("/login")).text()).toMatch(/<noscript><p[^>]*>Signing in needs JavaScript/);
    await expect(page.getByRole("button", { name: /sign in/i })).toBeDisabled();
    await page.getByLabel("Password").fill("made-up-value");
    await page.getByLabel("Password").press("Enter"); // a disabled button also stops the Enter key
    expect(new URL(page.url()).search).toBe("");
  });
});
