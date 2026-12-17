import { test as setup } from "@playwright/test";
import { signIn } from "./helpers";

setup("sign in as the test learner", async ({ page }) => {
  await signIn(page);
  await page.context().storageState({ path: "e2e/.auth/state.json" });
});
