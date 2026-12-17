import { expect, test } from "@playwright/test";

test("mobile: bottom tabs, menu drawer, no horizontal scroll", async ({ page }) => {
  for (const path of ["/", "/writing", "/vocabulary", "/library", "/progress"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `horizontal overflow on ${path}`).toBeLessThanOrEqual(1);
  }
  await page.getByRole("navigation", { name: "Quick" }).getByRole("link", { name: "Reading" }).click();
  await expect(page).toHaveURL(/\/reading$/);
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("link", { name: "Library" }).click();
  await expect(page).toHaveURL(/\/library$/);
});

for (const size of [
  { width: 375, height: 667 },
  { width: 667, height: 375 },
  { width: 768, height: 1024 },
]) {
  test(`no horizontal overflow at ${size.width}×${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    for (const path of ["/", "/writing", "/reading", "/vocabulary/review", "/settings"]) {
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, path).toBeLessThanOrEqual(1);
    }
  });
}

test("reduced motion: no running CSS animations or transitions beyond a frame", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const long = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("*")].filter((el) => {
      const s = getComputedStyle(el);
      return Number.parseFloat(s.transitionDuration) > 0.02 || Number.parseFloat(s.animationDuration) > 0.02;
    }).length,
  );
  expect(long).toBe(0);
});
