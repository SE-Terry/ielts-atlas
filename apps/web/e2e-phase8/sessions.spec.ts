/** Saving, recovery, the server's clock, and learners who are not on the Academic module. */
import { expect, test } from "@playwright/test";
import { api, fresh, handIn, setUp, signIn, start } from "./helpers";

test("answers survive a lost connection and a reload; a second window cannot overwrite newer ones", async ({ page, context }) => {
  await signIn(page, "other");
  await setUp(page, { kind: "reading", tier: "exam" });
  await start(page, "Reading");
  const box = page.locator("[data-item] input[type=text], [data-item] input:not([type])").first();
  const jump = page.getByRole("button", { name: /^Question 7, / });
  await jump.click();
  await box.fill("first");
  await expect(page.getByText(/^Saved/)).toBeVisible();
  await context.setOffline(true);
  await box.fill("typed offline");
  await expect(page.getByText(/Offline\. Kept on this device/)).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText(/^Saved/)).toBeVisible();
  await page.reload();
  await expect(box).toHaveValue("typed offline");

  const second = await context.newPage();
  await second.goto(page.url());
  await second.locator("[data-item] input[type=text], [data-item] input:not([type])").first().fill("newer window");
  await expect(second.getByText(/^Saved/)).toBeVisible();
  await box.fill("older window");
  await expect(page.getByText("This section is open in another window")).toBeVisible();
  await page.getByRole("button", { name: "Load the newest answers" }).click();
  await expect(box).toHaveValue("newer window");
  await second.close();
  await handIn(page);
  await expect(page.getByRole("heading", { name: "Your section results" })).toBeVisible();
  // The ordinary practice address leads back to the exam.
  const [row] = await api<{ id: string; exam: string }[]>(page, "GET", "practice?limit=1");
  await page.goto(`/practice/${row.id}`);
  await expect(page).toHaveURL(new RegExp(`/exams/${row.exam}$`));
});

test("a General Training learner is told, may switch, and loses nothing", async ({ page }) => {
  await signIn(page, "general");
  await api(page, "PUT", "me/preferences", { module: "General Training", target: 6 });
  await page.goto("/exams");
  await expect(page.getByText("These exams are IELTS Academic")).toBeVisible();
  expect((await api<{ preferences: { module: string } }>(page, "GET", "me")).preferences.module).toBe("General Training");
  await page.getByRole("button", { name: "Switch my plan to Academic" }).click();
  await expect(page.getByText("Your study plan now follows IELTS Academic")).toBeVisible();
  expect((await api<{ preferences: object }>(page, "GET", "me")).preferences).toMatchObject({ module: "Academic", target: 6 });
});

test("another learner and a signed-out visitor see nothing of an exam", async ({ page, browser }) => {
  await signIn(page, "general");
  const id = await setUp(page, { kind: "writing", tier: "exam" });
  const out = await fresh(browser);
  await out.goto(`/exams/${id}`);
  await expect(out).toHaveURL(/\/login/);
  await signIn(out, "other");
  await out.goto(`/exams/${id}`);
  await expect(out.getByRole("heading", { name: "Exam not found" })).toBeVisible();
  await out.context().close();
});

test("one question type without a time limit, from a result's recommendation", async ({ page }) => {
  await signIn(page, "general");
  await page.goto("/exams?skill=reading&type=headings#question-types");
  await expect(page.getByLabel("Question type", { exact: true })).toHaveValue("reading.headings");
  await page.getByRole("button", { name: "Without a limit" }).click();
  await expect(page.getByText("There is no time limit.")).toBeVisible();
  await start(page, "Reading");
  await expect(page.getByRole("timer")).toHaveText(/min elapsed/);
  await handIn(page);
  await expect(page.getByText("Practice sets are scored but never given a band.")).toBeVisible();
});
