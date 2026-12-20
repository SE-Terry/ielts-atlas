import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { asOwner, pages } from "./helpers";

for (const theme of ["light", "dark"] as const) {
  test(`every admin page passes axe (WCAG 2.2 AA) in ${theme}`, async ({ page }) => {
    test.setTimeout(180_000); // sixteen pages per test
    await page.addInitScript((t) => localStorage.setItem("atlas-admin-theme", t), theme);
    await asOwner(page);
    const failures: string[] = [];
    for (const [name, path] of pages) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      for (const v of r.violations) failures.push(`${name}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target.join(" ")}`);
    }
    expect(failures, failures.join("\n")).toEqual([]);
  });
}
