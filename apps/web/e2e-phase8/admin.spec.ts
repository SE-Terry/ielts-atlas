/** The private portal's exam page, on the preview's own admin API (3672/3673). */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { account, SHOTS } from "./helpers";

test.use({ baseURL: "http://127.0.0.1:3672" });
test("the owner reviews, approves and withdraws one Writing task", async ({ page }) => {
  const { email, password } = account("owner");
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await page.goto("/exams");
  await expect(page.getByRole("table", { name: "Exam modes and availability" })).toBeVisible();
  await page.getByLabel("Kind", { exact: true }).selectOption("writing_task");
  const row = page.getByRole("table", { name: "Material to review" }).getByRole("row").nth(1);
  const id = (await row.locator("[title]").first().getAttribute("title")) as string;
  await page.getByLabel("Search").fill(id);
  await expect(page.getByRole("table", { name: "Material to review" }).getByRole("row")).toHaveCount(2);
  await page.getByRole("button", { name: /^Review / }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Approve for exams" })).toBeDisabled();
  for (const box of await dialog.getByRole("checkbox").all()) await box.check();
  await dialog.getByLabel("What you compared it with").fill("Browser test on synthetic infrastructure");
  await page.screenshot({ path: `${SHOTS}admin-approve.png` });
  await dialog.getByRole("button", { name: "Approve for exams" }).click();
  await expect(dialog).toBeHidden();
  await page.getByLabel("Show").selectOption("approved");
  await page.getByRole("button", { name: /^Withdraw approval/ }).click();
  await dialog.getByLabel("Reason").fill("End of the browser test");
  await dialog.getByRole("button", { name: "Withdraw approval" }).click();
  await expect(page.getByText("Nothing here")).toBeVisible();
  await page.getByLabel("Search").fill("");
  await page.waitForLoadState("networkidle");
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => localStorage.setItem("atlas-admin-theme", t), theme);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Recent attempts" })).toBeVisible();
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => `${theme}: ${v.id} ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
    await page.screenshot({ path: `${SHOTS}admin-exams-${theme}.png`, fullPage: true });
  }
});
