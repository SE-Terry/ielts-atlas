import { expect, test as setup } from "@playwright/test";
import { signIn } from "./helpers";

setup("owner signs in once", async ({ page }) => {
  await signIn(page, "owner");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await page.context().storageState({ path: "e2e/.auth/owner.json" });
});
