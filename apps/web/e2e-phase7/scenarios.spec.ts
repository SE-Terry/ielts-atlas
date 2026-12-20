/**
 * Phase 7 learner scenarios (brief §51) in the browser, with fresh synthetic learners.
 * D, E (AI-driven adaptation), F (FSRS) and G (weekly counts) are asserted at the API level in
 * apps/api/test/learning-http.test.ts; here the same pages are checked as a learner sees them.
 */
import { expect, test } from "@playwright/test";
import { newLearner, seeded, signIn } from "./helpers";

test("A, B, H: onboarding builds a plan, the roadmap opens a real course, a goal change revises the plan", async ({ page }) => {
  await signIn(page, await newLearner("a"), true);
  await page.goto("/");
  await page.getByRole("link", { name: "Set up a plan" }).click();
  await expect(page.getByRole("heading", { name: "Your goal" })).toBeVisible();
  await page.getByLabel(/An IELTS exam/).check();
  await page.getByLabel("Module").selectOption("Academic");
  await page.getByLabel(/Target band/).selectOption("6.5");
  await page.getByRole("button", { name: /Save and continue/ }).click();
  await page.getByLabel(/I am not sure/).check();
  await page.getByRole("button", { name: /Save and continue/ }).click();
  for (const d of ["Mon", "Wed", "Fri"]) await page.getByText(d, { exact: true }).click();
  await page.getByLabel("Time on a study day").selectOption("30");
  await page.getByRole("button", { name: /Save and continue/ }).click();
  await page.getByRole("button", { name: "Skip this step" }).click();
  await page.getByRole("button", { name: "Build my plan without a check" }).click();
  await expect(page).toHaveURL(/\/learning$/);
  await expect(page.getByRole("heading", { name: /^Today/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Why this?" }).first()).toBeVisible();
  await page.getByRole("button", { name: "Why this?" }).first().click();
  await expect(page.locator("[id$='-why']:visible").first()).not.toBeEmpty();

  await page.getByRole("navigation", { name: "Study plan" }).getByRole("link", { name: "Roadmap" }).click();
  await expect(page.getByText("You are here")).toBeVisible();
  await expect(page.getByText(/does not guarantee|not a requirement/).first()).toBeVisible();
  await page.getByRole("link", { name: "View course" }).first().click();
  await expect(page).toHaveURL(/\/courses\//);
  await expect(page.locator("main h1").first()).toBeVisible();

  await page.goto("/learning/settings");
  await page.getByLabel("Time on a study day").selectOption("45");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible();
  await page.goto("/learning");
  await expect(page.getByText("Study time changed from 30 to 45 minutes a day.")).toBeVisible();
  await expect(page.getByText("Plan created")).toBeVisible();
});

test("C: today's plan starts real practice, resumes it, and lets the learner skip and restore", async ({ page }) => {
  await signIn(page, await newLearner("c"));
  await page.goto("/learning");
  await page.getByRole("button", { name: "Build one from what I have done" }).click();
  await expect(page.getByRole("heading", { name: /^Today/ })).toBeVisible();
  const start = page.getByRole("button", { name: /^Start( timed)?$/ }).first();
  await start.click();
  await expect(page).toHaveURL(/\/practice\/[0-9a-f-]{36}$/);
  const practice = page.url();
  await page.goto("/learning");
  await expect(page.getByText("In progress").first()).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).first().click();
  await expect(page).toHaveURL(practice);
  await page.goto("/learning");
  const more = page.getByRole("button", { name: /^More options for/ }).nth(1);
  await more.click();
  await page.getByRole("button", { name: "Skip", exact: true }).first().click();
  await expect(page.getByText("Skipped").first()).toBeVisible();
  await page.getByRole("button", { name: "Restore" }).first().click();
  await expect(page.getByText("Skipped")).toHaveCount(0);
});

test("Diagnostic: optional check opens in the practice frame and can be continued; no band is shown", async ({ page }) => {
  await signIn(page, await newLearner("d"));
  await page.goto("/learning/diagnostic");
  await expect(page.getByText(/never turned into a band/)).toBeVisible();
  await page.getByRole("button", { name: /Start check/ }).first().click();
  await expect(page).toHaveURL(/\/practice\/[0-9a-f-]{36}$/);
  await page.goto("/learning/diagnostic");
  await expect(page.getByRole("link", { name: /Continue check/ })).toBeVisible();
  await expect(page.getByText(/What this check cannot tell you/)).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/\bband \d/i);
});

test("I: readiness shows uncertainty, not a score, for a learner without evidence", async ({ page }) => {
  await signIn(page, await newLearner("i"));
  await page.goto("/learning/readiness");
  await expect(page.getByText("No practice yet").first()).toBeVisible();
  await expect(page.getByText(/does not predict/).first()).toBeVisible();
  await expect(page.locator("main")).not.toContainText("AI ESTIMATE");
  await expect(page.locator("main")).not.toContainText(/probability|chance of/i);
});

test("J and K: another learner sees none of this plan; ordinary pages stay open without one", async ({ page }) => {
  await signIn(page, await newLearner("j"));
  await page.goto("/learning");
  await expect(page.getByText("Plan your study, if you want to")).toBeVisible();
  const other = seeded("p7-experienced");
  const leak = await page.request.get("/api/v1/learning/plan");
  expect((await leak.json()).exists).toBe(false);
  expect(JSON.stringify(await (await page.request.get("/api/v1/learning/evidence")).json())).not.toContain(other.email);
  for (const path of ["/reading", "/listening", "/writing", "/textbooks", "/courses", "/vocabulary"]) {
    await page.goto(path);
    await expect(page.locator("main h1").first()).toBeVisible();
  }
});

test("G: weekly review summarises the seeded learner's week from records", async ({ page }) => {
  await signIn(page, seeded("p7-experienced"));
  await page.goto("/learning/review");
  await expect(page.getByText(/You studied on \d+ day/)).toBeVisible();
  await expect(page.getByText("Reading").first()).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/streak|\d+ missed|days? missed/i);
});
