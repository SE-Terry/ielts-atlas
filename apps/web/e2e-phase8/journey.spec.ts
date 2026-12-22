/** One learner takes a full Academic mock, from the catalogue to the overall estimate. */
import { expect, test } from "@playwright/test";
import { api, finishRecording, handIn, SHOTS, signIn, start } from "./helpers";

test("a full Academic mock: four sections, queued estimates, one overall estimate", async ({ page }) => {
  await signIn(page, "learner");
  await page.goto("/exams");
  await page.getByText("Test conditions", { exact: true }).click();
  await page.getByRole("button", { name: "Set up the mock" }).click();
  await expect(page).toHaveURL(/\/exams\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("listitem").filter({ hasText: /^L?Listening|Reading|Writing|Speaking/ })).not.toHaveCount(0);
  await expect(page.getByText("Synthetic test material").first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}lobby.png`, fullPage: true });

  // Listening: once, no pause or seek controls; the two-minute check starts when it ends.
  await start(page, "Listening");
  await expect(page.getByRole("button", { name: "Pause" })).toHaveCount(0);
  await page.getByLabel("Answer for question 1", { exact: true }).fill("word1");
  await finishRecording(page);
  await expect(page.getByRole("timer")).toHaveText(/2 minutes left|1 minute left/);
  await page.screenshot({ path: `${SHOTS}listening.png` });
  await page.reload();
  await expect(page.getByText("The recording has finished.")).toBeVisible();
  await expect(page.getByLabel("Answer for question 1", { exact: true })).toHaveValue("word1");
  await handIn(page);

  await expect(page.getByRole("heading", { name: "Next: Reading" })).toBeVisible();
  await start(page, "Reading");
  await expect(page.getByRole("timer")).toHaveText(/60 minutes left/);
  await page.getByRole("button", { name: /^Question 2, / }).click();
  await page.getByLabel("Review").check();
  await expect(page.getByRole("button", { name: /Question 2, .*marked for review/ })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}reading.png` });
  await handIn(page);

  await expect(page.getByRole("heading", { name: "Next: Writing" })).toBeVisible();
  await start(page, "Writing");
  await expect(page.locator("img").first()).toBeVisible();
  await page.getByLabel("Your answer to Part 1", { exact: true }).locator("visible=true").last().fill(Array.from({ length: 155 }, (_, i) => `word${i}`).join(" "));
  await page.screenshot({ path: `${SHOTS}writing.png` });
  await page.getByRole("button", { name: /^Part 2/ }).click();
  await page.getByRole("textbox", { name: "Your answer to Part 2" }).fill(Array.from({ length: 255 }, (_, i) => `word${i}`).join(" "));
  await expect(page.getByText("minimum of 250 reached")).toBeVisible();
  await handIn(page);

  await expect(page.getByRole("heading", { name: "Next: Speaking" })).toBeVisible();
  await start(page, "Speaking");
  for (const n of [1, 2, 3]) {
    if (n === 2) {
      await expect(page.getByRole("button", { name: "Record your answer" })).toHaveCount(0);
      await page.getByRole("button", { name: "I am ready to speak" }).click();
    }
    await page.getByRole("button", { name: "Record your answer" }).click();
    await expect(page.getByText("Recording", { exact: true })).toBeVisible();
    await page.waitForTimeout(3500);
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    // One take: saved without asking, no delete, no second attempt.
    await expect(page.getByText(/^Saved · 0:0/)).toBeVisible();
    await expect(page.getByRole("button", { name: /Record again|Delete this recording/ })).toHaveCount(0);
    if (n === 1) await page.screenshot({ path: `${SHOTS}speaking.png` });
    if (n < 3) await page.getByRole("button", { name: `Go to Part ${n + 1}` }).click();
  }
  await handIn(page);

  await expect(page.getByRole("heading", { name: "No overall estimate" })).toBeVisible();
  await expect(page.getByText(/not official IELTS results/)).toBeVisible();
  await api(page, "PUT", "me/ai", { mode: "dual", cloudConsent: true });
  await api(page, "PUT", "me/ai/audio", { audioConsent: true });
  await page.reload();
  await page.getByRole("button", { name: "Assess all 5 answers" }).click();
  await expect(page.getByRole("heading", { name: "AI estimates are being prepared" })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}results-pending.png`, fullPage: true });
  // Reloading or asking again never creates a second assessment of the same answer.
  await page.reload();
  await expect(page.getByText(/because Listening and Reading have no section estimate/)).toBeVisible();
  const id = page.url().split("/").at(-1);
  await api(page, "POST", `exams/${id}/assess`, {});
  const jobs = await api<{ id: string }[]>(page, "GET", "assessments?limit=50");
  expect(jobs.length).toBeLessThanOrEqual(5);
});
