import { expect, test } from "@playwright/test";
import { credentials } from "./helpers";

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
