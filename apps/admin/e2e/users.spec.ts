import { expect, test } from "@playwright/test";
import { asOwner } from "./helpers";

test("create a learner, disable and restore it, reset its password", async ({ page }) => {
  await asOwner(page);
  const email = `e2e-${Date.now()}@atlas.test`;
  await page.goto("/users/new");
  await page.getByLabel("Display name").fill("E2E Learner");
  await page.getByLabel("Email (sign-in name)").fill(email);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Temporary password (shown once)")).toBeVisible();
  await page.getByRole("link", { name: "Open account" }).click();
  await expect(page.getByRole("heading", { name: "E2E Learner" })).toBeVisible();

  await page.getByRole("button", { name: "Disable or archive" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Disable account" }).click();
  await expect(page.getByText("Disabled", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Restore access" }).click();
  await expect(page.getByRole("button", { name: "Disable or archive" })).toBeVisible();

  await page.getByRole("button", { name: "Reset password" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Reset password" }).click();
  await expect(page.getByRole("dialog").getByText("Temporary password (shown once)")).toBeVisible();
});

test("the last owner cannot be demoted", async ({ page }) => {
  await asOwner(page);
  const me = await (await page.request.get("/api/admin/me")).json();
  const r = await page.request.patch(`/api/admin/users/${me.id}`, { data: { role: "learner" }, headers: { "x-atlas-admin": "1", origin: new URL(page.url()).origin } });
  expect(r.status()).toBeGreaterThanOrEqual(400);
  expect(r.status()).toBeLessThan(500);
});
