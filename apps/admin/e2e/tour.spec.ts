import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { asOwner, pages } from "./helpers";

/** Rendered review: full-page screenshots of every admin page in both themes. */
const out = process.env.ADMIN_TOUR_DIR ?? "/mnt/data/ielts-atlas/admin-dev/tour";
for (const theme of ["light", "dark"] as const) {
  test(`design tour (${theme})`, async ({ page }) => {
    test.setTimeout(180_000); // sixteen pages per test
    mkdirSync(out, { recursive: true });
    await page.addInitScript((t) => localStorage.setItem("atlas-admin-theme", t), theme);
    await asOwner(page);
    for (const [name, path] of pages) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `${out}/${name}-${theme}.png`, fullPage: true });
    }
  });
}
