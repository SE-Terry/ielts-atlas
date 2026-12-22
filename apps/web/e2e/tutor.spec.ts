import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("tutor: ask a question, get a cited answer in the background, accessible", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/tutor");
  await expect(page.getByRole("heading", { name: "Tutor", level: 1 })).toBeVisible();
  // Retry until hydrated: a click on the server-rendered button before hydration does nothing.
  await expect(async () => {
    await page.getByRole("button", { name: "What is the difference between Band 6 and Band 7 for Coherence and Cohesion?" }).click({ timeout: 2000 });
    await expect(page.getByText("You asked:", { exact: false }).first()).toBeAttached({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByText("scripted tutor answer", { exact: false })).toBeVisible({ timeout: 30_000 });
  // The invented citation [R99] was removed by validation.
  await expect(page.getByText("[R99]")).toHaveCount(0);
  await expect(page.getByText("This is AI advice, not official IELTS advice.", { exact: false })).toBeVisible();
  // The conversation is listed and can be reopened.
  await expect(page.getByRole("navigation", { name: "Conversations" }).getByRole("link", { name: /difference between Band 6 and Band 7/ })).toBeVisible();
  const a11y = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(a11y.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
});
