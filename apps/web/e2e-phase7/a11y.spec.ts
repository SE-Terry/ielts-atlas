import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { seeded, signIn } from "./helpers";

const paths = ["/", "/learning", "/learning/roadmap", "/learning/diagnostic", "/learning/review", "/learning/readiness", "/learning/settings", "/learning/setup"];
for (const scheme of ["light", "dark"] as const)
  test(`${scheme}: no WCAG 2.2 A/AA violations on Study plan pages`, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: scheme });
    const page = await context.newPage();
    await signIn(page, seeded("p7-experienced"));
    const found: string[] = [];
    for (const path of paths) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      // Open one explanation and one options row so their contents are checked too.
      if (path === "/learning") {
        await page.getByRole("button", { name: "Why this?" }).first().click();
        await page.getByRole("button", { name: /^More options for/ }).first().click();
      }
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      found.push(...r.violations.map((v) => `${path} ${v.id}: ${v.nodes.length} × ${v.nodes[0]?.target}`));
    }
    await context.close();
    expect(found).toEqual([]);
  });

test("keyboard: the plan can be reached and an activity explained without a mouse", async ({ page }) => {
  await signIn(page, seeded("p7-experienced"));
  await page.goto("/learning");
  await page.waitForLoadState("networkidle");
  const why = page.getByRole("button", { name: "Why this?" }).first();
  await why.focus();
  await page.keyboard.press("Enter");
  await expect(why).toHaveAttribute("aria-expanded", "true");
  const outline = await why.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
});
