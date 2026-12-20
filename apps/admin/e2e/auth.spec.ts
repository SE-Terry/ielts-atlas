import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

// These start signed out and sign in themselves.
test.use({ storageState: { cookies: [], origins: [] } });

test("an unauthenticated visitor is sent to sign-in", async ({ page }) => {
  await page.goto("/users");
  await expect(page).toHaveURL(/\/login/);
});

test("a learner cannot sign in to the admin portal", async ({ page }) => {
  await signIn(page, "learner");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  const r = await page.request.get("/api/admin/overview");
  expect(r.status()).toBe(401);
});

test("the owner signs in, sees the overview and signs out", async ({ page }) => {
  await signIn(page, "owner");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await page.getByRole("button", { name: /sign out/i }).first().click();
  await expect(page).toHaveURL(/\/login/);
  expect((await page.request.get("/api/admin/overview")).status()).toBe(401);
});

test("writes without the admin header are refused even with a session", async ({ page }) => {
  await signIn(page, "owner");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  const r = await page.request.post("/api/admin/users", { data: { name: "x", email: "x@atlas.test", role: "learner" } });
  expect(r.status()).toBe(403);
});
