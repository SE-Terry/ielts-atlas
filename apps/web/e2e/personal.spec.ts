import { expect, test } from "@playwright/test";

test("vocabulary: add a word, review it with an FSRS grade", async ({ page }) => {
  const [entry] = await (await page.request.get("/api/v1/vocabulary?status=exact_match&definition=true&limit=1&offset=" + Math.floor(Math.random() * 500))).json();
  await page.goto(`/vocabulary/${entry.id}`);
  const add = page.getByRole("button", { name: /Add to review deck|Return to review deck/ });
  const remove = page.getByRole("button", { name: "Remove from review" });
  await expect(add.or(remove)).toBeVisible();
  if (await add.count()) await add.click();
  await expect(page.getByRole("button", { name: "Remove from review" })).toBeVisible();
  await page.goto("/vocabulary/review");
  await expect(page.getByRole("button", { name: /Show meaning/ })).toBeVisible();
  await page.keyboard.press("Space");
  // The previous card count remains visible until the grade commits.
  const graded = page.waitForResponse(r => r.request().method() === "POST" && /\/api\/v1\/vocabulary\/[^/]+\/review$/.test(r.url()));
  await page.getByRole("button", { name: /Good/ }).click();
  expect((await graded).status()).toBe(200);
  await expect(page.getByText(/Word \d+ of \d+|Review finished/).first()).toBeVisible();
  const history = await (await page.request.get("/api/v1/vocabulary/reviews/history?limit=1")).json();
  expect(history[0].algorithm).toContain("fsrs");
});

test("bookmarks: save from the bank, find it in Saved, remove it", async ({ page }) => {
  await page.goto("/writing");
  const save = page.locator("main li").first().getByRole("button", { name: /Save this question|Remove this question/ });
  await expect(save).toBeEnabled();
  if ((await save.getAttribute("aria-pressed")) === "true") {
    await save.click();
    await expect(save).toHaveAttribute("aria-pressed","false");
    await expect(save).toBeEnabled();
  }
  await save.click();
  await expect(save).toHaveAttribute("aria-pressed", "true");
  await expect(save).toBeEnabled();
  await page.goto("/saved");
  const removal = page.getByRole("button", { name: /^Remove / }).first();
  await expect(removal).toBeVisible();
  const before = await page.getByRole("button", { name: /^Remove / }).count();
  await removal.click();
  await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(before - 1);
});

test("settings: study plan persists, theme switches", async ({ page }) => {
  await page.goto("/settings");
  const target = page.getByLabel("Target band");
  const next = (await target.inputValue()) === "7" ? "7.5" : "7";
  await target.selectOption(next);
  await page.getByRole("button", { name: "Save study plan" }).click();
  await expect(page.getByRole("main").getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Target band")).toHaveValue(next);
  await page.getByText("Dark", { exact: true }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByText("Match device", { exact: true }).click();
});

test("progress shows real totals, never a band estimate", async ({ page }) => {
  await page.goto("/progress");
  await expect(page.getByRole("heading", { name: "By skill" })).toBeVisible();
  await expect(page.getByText(/estimated band|predicted band/i)).toHaveCount(0);
});
