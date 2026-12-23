import { expect, test } from "@playwright/test";
import { open, signIn } from "./helpers";

/** The textbook reader: a link to a page is where reading starts, not where it stays. */
test("turns pages from a linked page, keeps the place, zooms and remembers bookmarks", async ({ browser }) => {
  const page = await open(browser);
  await signIn(page, "mobile");
  await page.goto("/textbooks/mindset-2/reader?page=10");
  const at = page.getByLabel("Go to page");
  await expect(at).toHaveValue("10");
  await page.getByRole("button", { name: "Next page" }).first().click();
  await expect(at).toHaveValue("11");
  await expect(page).toHaveURL(/page=11/);
  await expect(page.getByRole("img", { name: /Page 11$/ })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(at).toHaveValue("12");
  // The last button on the page is below it; reading goes on at the top.
  await page.getByRole("button", { name: "Next page" }).last().click();
  await expect(at).toHaveValue("13");
  await expect(at).toBeInViewport();

  await page.getByRole("button", { name: "Bookmark this page" }).click();
  await at.selectOption("20");
  await page.getByRole("button", { name: "Saved page 13" }).click();
  await expect(at).toHaveValue("13");
  await page.getByRole("button", { name: "Remove bookmark" }).click();
  await expect(page.getByRole("button", { name: "Saved page 13" })).toHaveCount(0);

  const picture = page.getByRole("img", { name: /Page 13$/ });
  const before = (await picture.boundingBox())?.width ?? 0;
  await page.getByRole("button", { name: "Larger page" }).click();
  await expect.poll(async () => (await picture.boundingBox())?.width ?? 0).toBeGreaterThan(before * 1.2);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  // The size is this device's choice, the place belongs to the account: both are there next time.
  await page.goto("/textbooks/mindset-2/reader");
  await expect(at).toHaveValue("13");
  await expect(page.getByText("125%")).toBeVisible();
  await page.getByRole("button", { name: "Smaller page" }).click();
  await page.context().close();
});
