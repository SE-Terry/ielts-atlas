import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { first, startFrom } from "./helpers";

// Runs against the isolated stack with scripted AI providers (no model or Google calls).
type Prompt = { id: string };

const essay =
  "Some people believe that governments should spend money on public transport rather than on new roads. I agree with this view for two main reasons.\n\nFirstly, buses and trains can carry far more people than private cars, so they reduce traffic jams in large cities. For example, a single metro line can move thousands of commuters every hour.\n\nSecondly, public transport produces less pollution per passenger. Cities that invest in it often have cleaner air and healthier residents.\n\nIn conclusion, although some roads are still necessary, public transport is the better investment for most governments.";

test("writing: request AI feedback, follow progress, read the dual review", async ({ page }) => {
  test.setTimeout(120_000);
  const prompt = await first<Prompt>(page, "writing/questions?module=Academic&task=2&ready=true&limit=1&offset=30");
  await startFrom(page, `/writing/${prompt.id}`);
  await page.getByRole("textbox").fill(essay);
  await page.getByRole("button", { name: /^Submit$/ }).click();
  await page.getByRole("button", { name: "Submit answer" }).click();

  // Consent before anything goes to Google.
  const request = page.getByRole("region", { name: "Get AI feedback on this answer" });
  await expect(request).toContainText("We never send your name");
  const two = request.getByRole("button", { name: "Use two reviewers" });
  await expect(two).toBeDisabled();
  await request.getByLabel("I agree to send this kind of work to Google Gemini for review.").check();
  await two.click();

  await expect(page).toHaveURL(/\/assessments\/[0-9a-f-]{36}$/);
  const url = page.url();
  // Either still in progress (message and stages) or already finished (scripted reviews are fast).
  const progress = page.getByText("Response submitted successfully.");
  const ready = page.getByText("Estimated task band", { exact: true });
  await expect(progress.or(ready)).toBeVisible();
  if (await progress.isVisible()) {
    await expect(page.getByText("The estimated assessment time is 5–15 minutes.")).toBeVisible();
    await expect(page.getByText("You can safely leave this page, close your browser, or continue studying.", { exact: false })).toBeVisible();
    await expect(page.getByText("Google Gemini independent review")).toBeVisible();
    await expect(page.getByText("Local Qwen independent review")).toBeVisible();
    // Leaving and coming back does not lose the assessment.
    await page.goto("/vocabulary");
    await page.goto(url);
  }
  await expect(ready).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("not an official IELTS score", { exact: false })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Consolidated review" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Resolved on evidence")).toBeVisible();
  await expect(page.locator("mark").first()).toBeVisible();
  await expect(page.locator("#annotation-list li").first()).toContainText("Suggestion (AI)");

  // Each independent review is available as-is.
  await page.getByRole("tab", { name: "Google Gemini independent review" }).click();
  await expect(page.getByText("Google Gemini alone", { exact: false })).toBeVisible();
  await expect(page.getByText("After the cross-review", { exact: false }).first()).toBeVisible();
  await page.getByRole("tab", { name: "Local Qwen independent review" }).click();
  await expect(page.getByText("Local Qwen alone", { exact: false })).toBeVisible();

  const a11y = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(a11y.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);

  // A notification was stored for this learner.
  await expect(page.getByRole("link", { name: /Notifications, \d+ unread/ }).first()).toBeVisible({ timeout: 70_000 });
  await page.goto("/notifications");
  await expect(page.getByRole("link", { name: /Assessment ready/ }).first()).toBeVisible();

  // Listed in Assessments.
  await page.goto("/assessments");
  await expect(page.locator("main li").first()).toContainText(/Ready/);
});

test("the assessment API refuses practice that was not submitted", async ({ page }) => {
  const prompt = await first<Prompt>(page, "writing/questions?module=General+Training&task=2&ready=true&limit=1&offset=5");
  await startFrom(page, `/writing/${prompt.id}`);
  const session = page.url().split("/").at(-1) as string;
  const early = await page.request.post("/api/v1/assessments", { data: { session } });
  expect(early.status()).toBe(409);
});
