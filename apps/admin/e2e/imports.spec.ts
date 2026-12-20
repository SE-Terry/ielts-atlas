import { expect, test } from "@playwright/test";
import { asOwner } from "./helpers";

test("create an import, upload a file through the browser, cancel it with confirmation and clean up", async ({ page }) => {
  await asOwner(page);
  await page.goto("/imports");
  await page.getByLabel("Label").fill(`E2E import ${Date.now()}`);
  await page.getByRole("button", { name: "Create and upload" }).click();
  await expect(page.getByRole("heading", { name: /E2E import/ })).toBeVisible();
  await page.locator("#file-input").setInputFiles({ name: "track-list.txt", mimeType: "text/plain", buffer: Buffer.from("1.01 Introduction\n1.02 Interview\n") });
  await expect(page.getByText("track-list.txt").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Check files" })).toBeEnabled();

  await page.getByRole("button", { name: "Cancel import" }).click();
  const dialog = page.getByRole("dialog", { name: "Cancel this import" });
  await dialog.getByRole("button", { name: "Cancel import" }).click();
  await expect(page.getByText("Cancelled", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Remove staged copies" }).click();
  await page.getByRole("dialog", { name: "Remove the staged copies" }).getByRole("button", { name: "Remove copies" }).click();
  await expect(page.getByRole("button", { name: "Remove staged copies" })).toHaveCount(0);
});
