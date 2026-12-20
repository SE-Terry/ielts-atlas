/** Screenshots of the Phase 7 pages with real isolated fixture data, for the design review. */
import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { seeded, signIn } from "./helpers";

const out = "../../reports/phase7-screens";
mkdirSync(out, { recursive: true });
const pages = [
  ["overview", "/"],
  ["today", "/learning"],
  ["roadmap", "/learning/roadmap"],
  ["diagnostic", "/learning/diagnostic"],
  ["review", "/learning/review"],
  ["readiness", "/learning/readiness"],
  ["settings", "/learning/settings"],
] as const;
const sizes = [
  ["desktop", 1440, 1000],
  ["tablet", 834, 1112],
  ["mobile", 390, 844],
] as const;

for (const who of ["p7-experienced", "p7-foundation"] as const)
  test(`tour: ${who}`, async ({ page }) => {
    await signIn(page, seeded(who));
    for (const [size, width, height] of sizes) {
      await page.setViewportSize({ width, height });
      for (const [name, path] of pages) {
        if (size !== "desktop" && who === "p7-foundation" && name !== "today") continue;
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        await expect(page.locator("main h1").first()).toBeVisible();
        await page.screenshot({ path: `${out}/${who}-${name}-${size}.png`, fullPage: true });
      }
    }
  });

test("tour: dark theme and larger text", async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: "dark", reducedMotion: "reduce", viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  await signIn(page, seeded("p7-experienced"));
  for (const [name, path] of pages) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: `${out}/dark-${name}.png`, fullPage: true });
  }
  await page.addStyleTag({ content: "html{font-size:200%}" });
  await page.goto("/learning");
  await page.waitForLoadState("networkidle");
  await page.addStyleTag({ content: "html{font-size:200%}" });
  await page.screenshot({ path: `${out}/dark-today-text200.png`, fullPage: true });
  await context.close();
});

test("tour: new learner onboarding", async ({ page }) => {
  await signIn(page, seeded("p7-new"));
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${out}/new-overview.png`, fullPage: true });
  await page.goto("/learning");
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${out}/new-learning-empty.png`, fullPage: true });
  await page.goto("/learning/setup");
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${out}/new-setup-step1.png`, fullPage: true });
});
