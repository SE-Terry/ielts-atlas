/** Accessibility and layout of every exam screen: light, dark, phone, enlarged text, keyboard. */
import AxeBuilder from "@axe-core/playwright";
import { devices, expect, type Page, test } from "@playwright/test";
import { api, SHOTS, setUp, signIn, start } from "./helpers";

async function check(page: Page, name: string, fullPage = false) {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.screenshot({ path: `${SHOTS}${name}.png`, fullPage });
  expect(wide, `${name}: horizontal overflow`).toBeLessThanOrEqual(0);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${name}: ${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}
async function tour(page: Page, tag: string) {
  await page.goto("/exams");
  await expect(page.getByRole("heading", { name: "Full Academic mock" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await check(page, `catalogue-${tag}`, true);
  const skills = ["listening", "reading", "writing", "speaking"];
  const names = ["Listening", "Reading", "Writing", "Speaking"];
  for (const [i, s] of skills.entries()) {
    const id = await setUp(page, { kind: s, tier: "exam" });
    await expect(page.getByRole("heading", { name: `First: ${names[i]}` })).toBeVisible();
    if (i === 0) await check(page, `lobby-${tag}`, true);
    await start(page, names[i]);
    await expect(page.locator(".exam")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await check(page, `${s}-${tag}`);
    await api(page, "POST", `exams/${id}/end`, {});
    await page.reload();
    await expect(page.getByText(/not official IELTS results/)).toBeVisible();
    if (s === "reading" || s === "speaking") await check(page, `results-${s}-${tag}`, true);
  }
}

test.describe("desktop", () => {
  test("light and dark", async ({ page }) => {
    test.setTimeout(150_000);
    await signIn(page, "mobile");
    await tour(page, "light");
    await page.evaluate(() => localStorage.setItem("theme", "dark"));
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto("/exams");
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await check(page, "catalogue-dark", true);
  });
  test("keyboard only: set up and start an exam", async ({ page }) => {
    await signIn(page, "other");
    await page.goto("/exams");
    const button = page.getByRole("button", { name: "Set up Writing" });
    await button.focus();
    await page.keyboard.press("Enter");
    const go = page.getByRole("button", { name: "Start Writing" });
    await go.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Hand in", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  });
});

test.describe("phone", () => {
  const { defaultBrowserType: _, ...pixel } = devices["Pixel 7"];
  test.use({ ...pixel });
  test("every screen, then with text at 200%", async ({ page }) => {
    test.setTimeout(150_000);
    await signIn(page, "general");
    await tour(page, "phone");
    await page.goto("/exams");
    await page.addStyleTag({ content: "html{font-size:200%}" });
    await page.waitForTimeout(300);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.screenshot({ path: `${SHOTS}catalogue-phone-200.png`, fullPage: true });
    expect(wide).toBeLessThanOrEqual(0);
  });
});
