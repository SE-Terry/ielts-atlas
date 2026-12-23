import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { first, startFrom } from "./helpers";

// Runs against the isolated stack with scripted AI providers (no model or Google calls).
type Prompt = { id: string };

const essay =
  "Some people believe that governments should spend money on public transport rather than on new roads. I agree with this view for two main reasons.\n\nFirstly, buses and trains can carry far more people than private cars, so they reduce traffic jams in large cities. For example, a single metro line can move thousands of commuters every hour.\n\nSecondly, public transport produces less pollution per passenger. Cities that invest in it often have cleaner air and healthier residents.\n\nIn conclusion, although some roads are still necessary, public transport is the better investment for most governments.";

test("writing: request AI feedback, follow progress, read the dual review", async ({ page }) => {
  test.setTimeout(120_000);
  // This scenario exercises first consent, even when the same synthetic learner has opted in before.
  expect((await page.request.put("/api/v1/me/ai", {data:{mode:"local",cloudConsent:false}})).ok()).toBe(true);
  const prompt = await first<Prompt>(page, "writing/questions?module=Academic&task=2&ready=true&limit=1&offset=30");
  await startFrom(page, `/writing/${prompt.id}`);
  await page.getByRole("textbox").fill(essay);
  await page.getByRole("button", { name: /^Submit$/ }).click();
  await page.getByRole("button", { name: "Submit answer" }).click();

  // Consent before anything goes to Google.
  const request = page.getByRole("region", { name: "Get AI feedback on this answer" });
  await expect(request).toContainText("We never send your name");
  const two = request.getByRole("button", { name: "Use two reviewers" });
  // Pressing it without consent sends nothing: it explains what is missing and moves focus to the box.
  await two.click();
  await expect(request.getByRole("alert")).toHaveText("Tick the box to agree first, or choose the local reviewer only.");
  const box = request.getByLabel("I agree to send my Writing answers and my tutor questions to Google Gemini.");
  await expect(box).toBeFocused();
  await expect(page).not.toHaveURL(/\/assessments\//);
  await box.check();
  await expect(request.getByRole("alert")).toHaveCount(0);
  await two.click();

  await expect(page).toHaveURL(/\/assessments\/[0-9a-f-]{36}$/);
  const url = page.url();
  // Either still in progress (message and stages) or already finished (scripted reviews are fast).
  const progress = page.getByText("Your response has been submitted successfully.");
  const ready = page.getByText("Consolidated estimated task band", { exact: true });
  await expect(progress.or(ready)).toBeVisible();
  if (await progress.isVisible()) {
    await expect(page.getByText("Estimated assessment time: 10–25 minutes.")).toBeVisible();
    await expect(page.getByText("You can continue studying or close this page. Your results will be available when you return.")).toBeVisible();
    await expect(page.getByText("Assessments may take longer when the local AI model is starting", { exact: false })).toBeVisible();
    await expect(page.getByText("Google Gemini independent review")).toBeVisible();
    await expect(page.getByText("Local Qwen independent review")).toBeVisible();
    // Leaving and coming back does not lose the assessment.
    await page.goto("/vocabulary");
    await page.goto(url);
  }
  await expect(ready).toBeVisible({ timeout: 60_000 });
  // The disclosure opens every report, and links to the methodology.
  await expect(page.getByText("This assessment is an AI-generated learning estimate, not an official IELTS examiner score.")).toBeVisible();
  await expect(page.getByText("often lower than the examiner for strong writing. The current reviewers have not been measured yet.", { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: "How estimates are made and their limits" })).toHaveAttribute("href", "/assessments/methodology");
  await expect(page.getByRole("tab", { name: "Consolidated review" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Resolved on evidence").filter({ visible: true })).toBeVisible();
  await expect(page.locator("mark").first()).toBeVisible();
  await expect(page.locator("#annotation-list li").first()).toContainText("Suggestion (AI)");

  // Each independent review is available as-is.
  await page.getByRole("tab", { name: "Google Gemini independent review" }).click();
  await expect(page.getByText("Google Gemini alone", { exact: false })).toBeVisible();
  await expect(page.getByText("After the cross-review", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("Google Gemini: independent estimate")).toBeVisible();
  await page.getByRole("tab", { name: "Local Qwen independent review" }).click();
  await expect(page.getByText("Local Qwen alone", { exact: false })).toBeVisible();
  await expect(page.getByText("This assessment is an AI-generated learning estimate", { exact: false })).toBeVisible();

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

test("speaking: record an answer, save it privately, and get a dual review with honest limits", async ({ page }) => {
  test.setTimeout(120_000);
  const prompt = await first<Prompt>(page, "speaking/questions?part=1&ready=true&limit=1&offset=7");
  await page.goto(`/speaking/${prompt.id}`);
  await page.getByRole("button", { name: /Practise all questions|Practise this cue card/ }).or(page.getByRole("link", { name: "Resume practice" })).first().click();
  await expect(page).toHaveURL(/\/practice\//);

  // Retry until hydrated: a click on the server-rendered button before hydration does nothing.
  await expect(async () => {
    await page.getByRole("button", { name: "Record your answer" }).click({ timeout: 2000 });
    await expect(page.getByText("Recording", { exact: true })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.locator("audio").first()).toBeVisible();
  await page.getByRole("button", { name: "Save recording" }).click();
  await expect(page.getByText(/^Saved · /)).toBeVisible();

  // A recorded prompt counts as answered.
  await page.getByRole("button", { name: "Finish practice" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
  await expect(page.getByText("Not assessed")).toBeVisible();

  const request = page.getByRole("region", { name: "Get AI feedback on this recording" });
  // Recording-specific consent: agreeing for Writing answers never covers recordings.
  const consent = request.getByLabel("I agree to send my Speaking recordings to Google Gemini for review.");
  await expect(request.getByRole("button", { name: /Local reviewer only|Keep this recording local/ })).toBeVisible();
  await expect(request).toContainText("A voice recording can identify you");
  if (await consent.isVisible()) {
    await expect(request.getByText("A voice recording can identify you", { exact: false })).toBeVisible();
    await consent.check();
    await request.getByRole("button", { name: "Use two reviewers" }).click();
  } else {
    await request.getByRole("button", { name: /Get feedback/ }).click();
  }
  await expect(page).toHaveURL(/\/assessments\//);
  await expect(page.getByText("Estimated practice band")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("have not yet been calibrated against examiner-marked Speaking recordings", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("Pronunciation rests on Google Gemini alone", { exact: false })).toBeVisible();
  await expect(page.getByText("0 words")).toHaveCount(0);
  // Timestamped transcript: each line can play the recording from its start time.
  await expect(page.getByRole("list", { name: "Transcript with times" }).getByRole("button", { name: "Play from 0:02" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Machine transcript" })).toBeVisible();
  await expect(page.getByText("It can mishear words", { exact: false })).toBeVisible();
  // The local reviewer could not hear the audio, so it did not rate pronunciation.
  await expect(page.getByRole("row", { name: /Pronunciation/ })).toContainText("Local Qwen not assessed");
  await page.getByRole("tab", { name: "Local Qwen independent review" }).click();
  await expect(page.getByText("could not hear the recording", { exact: false })).toBeVisible();
});

test("speaking: leaving the page while recording stops it and keeps what was recorded", async ({ page }) => {
  const prompt = await first<Prompt>(page, "speaking/questions?part=1&ready=true&limit=1&offset=9");
  await page.goto(`/speaking/${prompt.id}`);
  await page.getByRole("button", { name: /Practise all questions|Practise this cue card/ }).or(page.getByRole("link", { name: "Resume practice" })).first().click();
  await expect(page).toHaveURL(/\/practice\//);
  await expect(async () => {
    await page.getByRole("button", { name: "Record your answer" }).click({ timeout: 2000 });
    await expect(page.getByText("Recording", { exact: true })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await page.waitForTimeout(2500);
  // Simulate the phone putting the page in the background.
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByText("Recording stopped when you left the page", { exact: false })).toBeVisible();
  await expect(page.locator("audio").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Save recording" })).toBeEnabled();
});

test("methodology page explains estimates, calibration and limits", async ({ page }) => {
  await page.goto("/assessments/methodology");
  await expect(page.getByRole("heading", { name: "How AI estimates work", level: 1 })).toBeVisible();
  await expect(page.getByText("Every assessment is an AI-generated learning estimate, not an official IELTS examiner score.")).toBeVisible();
  await expect(page.getByRole("table").first()).toContainText("8 or above");
  const a11y = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(a11y.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
});
