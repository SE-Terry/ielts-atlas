import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Page, expect, test } from "@playwright/test";

// The questions and answers are textbook material: read from private storage, never stored in Git.
const ROOT = process.env.TEXTBOOK_INTEL_ROOT ?? "/mnt/data/ielts-atlas/release911/intel";
type Curated = { exercises: { ex_id: string; title: string; answer_spec: { items: Record<string, { accepted: string[] }> } }[] };
const curated = (JSON.parse(readFileSync(join(ROOT, "curated/textbook-exercises.json"), "utf8")) as Curated).exercises;
const exercise = (id: string) => {
  const e = curated.find((x) => x.ex_id === id);
  if (!e) throw new Error(`No curated exercise ${id}`);
  return e;
};
async function answer(page: Page, id: string) {
  for (const [n, a] of Object.entries(exercise(id).answer_spec.items)) {
    const field = page.locator(`#ex-item-${n}`);
    if ((await field.evaluate((x) => x.tagName)) === "SELECT") await field.selectOption(a.accepted[0]);
    else await field.fill(a.accepted[0]);
  }
}

test("Phase 9.5-9.6 representative Mindset L2 & Complete 5 pathways, reader integration, and Academic courses", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  // 1. Representative Unit 1: Mindset Level 2 -> Unit Map -> Reader -> Verified Exercise -> Submit -> Return to exact page
  await page.goto("/textbooks/mindset-2");
  await expect(page.getByRole("heading", { name: /Mindset for IELTS Level 2/i })).toBeVisible();
  await expect(page.getByText(/Academic units & interactive exercises/i)).toBeVisible();
  await expect(page.getByText(/Unit 1: The Man-Made Environment/i)).toBeVisible();

  await page.goto("/textbooks/mindset-2/reader?page=10");
  await expect(page.getByText(/Page 10 exercises/i)).toBeVisible();
  await expect(page.getByText(exercise("mindset-2-u1-reading-ex3-skim-scan").title)).toBeVisible();

  await page.goto("/textbooks/mindset-2/exercises/mindset-2-u1-reading-ex3-skim-scan");
  await expect(page.getByRole("heading", { name: exercise("mindset-2-u1-reading-ex3-skim-scan").title })).toBeVisible();
  await answer(page, "mindset-2-u1-reading-ex3-skim-scan");
  await page.getByRole("button", { name: /Save draft/i }).click();
  await expect(page.getByText(/Draft saved/i)).toBeVisible();
  await page.getByRole("button", { name: /Check answers on server/i }).click();
  await expect(page.getByText(/Score: 5 \/ 5/i)).toBeVisible();

  // Verify Return to exact textbook source page link works
  await page.getByRole("link", { name: /Source page 10/i }).click();
  await expect(page).toHaveURL(/\/textbooks\/mindset-2\/reader\?asset=.*&page=10/);

  // 2. Representative Unit 2: Complete IELTS 5-6.5 -> Verified Audio Exercise -> Hidden transcript -> Submit -> Revealed transcript
  await page.goto("/textbooks/complete-5/exercises/complete-5-u1-listening-ex3-form");
  await expect(page.getByText(/Verified Textbook Audio/i)).toBeVisible();
  await expect(page.getByText(/Transcript is withheld until you submit/i)).toBeVisible();
  await answer(page, "complete-5-u1-listening-ex3-form");
  await page.getByRole("button", { name: /Check answers on server/i }).click();
  await expect(page.getByText(/Score: 5 \/ 5/i)).toBeVisible();
  await expect(page.getByText(/Show publisher transcript/i)).toBeVisible();

  // 3. Expanded Academic Curriculum: 30 Grammar Lessons, Academic Vocabulary, 20 Pronunciation Activities
  await page.goto("/courses");
  await expect(page.getByText(/Academic IELTS Grammar Foundations \(30 Lessons\)/i)).toBeVisible();
  await expect(page.getByText(/Academic IELTS Vocabulary & Collocations/i)).toBeVisible();
  await expect(page.getByText(/IELTS Pronunciation & Fluency Pathway \(20 Activities\)/i)).toBeVisible();

  // Open Pronunciation course detail
  await page.goto("/courses/academic-pronunciation");
  await expect(page.getByRole("heading", { name: /IELTS Pronunciation & Fluency Pathway/i })).toBeVisible();

  expect(pageErrors).toEqual([]);
});
