import { expect, test } from "@playwright/test";
import { asOwner } from "./helpers";

test("navigation works from the mobile drawer without horizontal scroll", async ({ page }) => {
  await asOwner(page);
  await page.getByRole("button", { name: /menu/i }).click();
  await page.getByRole("link", { name: "Users" }).click();
  await expect(page.getByRole("heading", { name: "Users" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
