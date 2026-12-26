import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { first, startFrom } from "./helpers";

type Prompt = { id: string; ready: boolean; asset: string | null };
type Section = { id: string; ready: boolean; page: number; end_page: number; audio: string | null; test_id: string | null };

test("writing: draft autosaves, survives a reload, submits as unassessed", async ({ page }) => {
  const prompt = await first<Prompt>(page, "writing/questions?module=Academic&task=2&ready=true&limit=5");
  await startFrom(page, `/writing/${prompt.id}`);
  const editor = page.getByRole("textbox");
  const samples = page.getByRole("link", { name: /samples on Google/ });
  await expect(editor).toBeVisible();
  await expect(samples).toHaveCount(0); // never while writing
  const text = `E2E essay ${Date.now()} ` + "Governments should weigh long-term benefits carefully. ".repeat(6);
  await editor.fill(text);
  await expect(page.getByText(/Saved/)).toBeVisible({ timeout: 10_000 });
  await page.reload();
  await expect(page.getByRole("textbox")).toHaveValue(text);
  await page.getByRole("button", { name: /^Submit$/ }).click();
  await page.getByRole("button", { name: "Submit answer" }).click();
  await expect(page.getByText("Not assessed")).toBeVisible();
  await expect(page.getByText(text.trim().slice(0, 30))).toBeVisible();
  await expect(samples).toBeVisible();
});

test("writing: a draft typed while offline is kept and saved when back online", async ({ page, context }) => {
  const prompt = await first<Prompt>(page, "writing/questions?module=General+Training&task=2&ready=true&limit=5");
  await startFrom(page, `/writing/${prompt.id}`);
  await context.setOffline(true);
  const text = `Offline draft ${Date.now()}`;
  await page.getByRole("textbox").fill(text);
  await expect(page.getByText(/offline|not saved|retry/i).first()).toBeVisible({ timeout: 15_000 });
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByText(/Saved/)).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect(page.getByRole("textbox")).toHaveValue(text);
  await page.getByRole("link", { name: /Leave practice/ }).click();
});

test("reading: answers are scored against the keys only after submitting", async ({ page }) => {
  const passage = await first<Section>(page, "reading/passages?limit=100", (r) => r.find((s) => s.ready));
  await startFrom(page, `/reading/${passage.id}`);
  const questions = page.getByRole("region", { name: "Questions" });
  await expect(page.getByText("Accepted answer")).toHaveCount(0);
  // Wait for the answer controls to render before deciding which kind this passage uses.
  const label = questions.locator("fieldset label").first();
  await expect(label.or(questions.getByRole("textbox").first())).toBeVisible();
  if (await label.count()) await label.click();
  else await questions.getByRole("textbox").first().fill("test");
  await expect(page.getByText(/1 of \d+ answered/)).toBeVisible();
  // The approved source pages render as images through the authenticated asset route.
  await page.getByRole("button", { name: "Source pages" }).click();
  const img = page.getByRole("region", { name: "Source pages" }).locator("img").first();
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
  await page.getByRole("button", { name: "Submit answers" }).click();
  await page.getByRole("button", { name: "Submit and see results" }).click();
  await expect(page.getByRole("heading", { name: "Raw score" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Accepted answer" })).toBeVisible();
  // The same sheet on the results page, where it is a window of its own height.
  await page.getByRole("button", { name: "Source pages" }).click();
  const sheet = page.getByRole("region", { name: "Source pages" });
  await expect.poll(() => sheet.locator("img").first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
  const height = await sheet.evaluate((e) => ({ window: e.clientHeight, all: e.scrollHeight, screen: innerHeight }));
  expect(height.window).toBeGreaterThan(300);
  expect(height.window).toBeLessThan(height.screen);
  expect(height.all).toBeGreaterThan(height.window);
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.waitForTimeout(400);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  await page.screenshot({ path: test.info().outputPath("results-dark.png") });
});

test("reading: the source pages are one sheet to scroll, as in a PDF viewer", async ({ page }) => {
  const passage = await first<Section>(page, "reading/passages?limit=100", (r) => r.find((s) => s.ready && s.end_page - s.page >= 3));
  const asked = new Set<string>();
  page.on("request", (r) => /\/content\?page=/.test(r.url()) && asked.add(r.url()));
  await startFrom(page, `/reading/${passage.id}`);
  const text = page.getByRole("button", { name: "Source pages" });
  const sheet = page.getByRole("region", { name: "Source pages" });
  await expect(page.getByRole("region", { name: "Passage" })).toBeVisible();
  if (await text.count()) await text.click();
  await expect(sheet.locator("img").first()).toBeVisible();
  const pages = await sheet.locator("[data-page]").count();
  expect(pages).toBeGreaterThan(3);
  await expect(page.getByText(`Page 1 of ${pages}`)).toBeVisible();
  // Pages far away are not asked for yet.
  await expect.poll(() => sheet.locator("img").evaluateAll((all) => all.filter((i) => (i as HTMLImageElement).naturalWidth > 100).length)).toBe(2);
  expect(asked.size).toBe(2);

  // With the keyboard, to the last page.
  await sheet.focus();
  await expect(async () => {
    await page.keyboard.press("End");
    await expect(page.getByText(`Page ${pages} of ${pages}`)).toBeVisible({ timeout: 1000 });
  }).toPass();
  const last = sheet.locator("[data-page]").last().locator("img");
  await expect.poll(() => last.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);

  // Larger, and the same page stays in sight.
  await page.getByRole("button", { name: "Larger" }).click();
  await expect(page.getByText("125%")).toBeVisible();
  await expect.poll(() => sheet.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
  await expect(page.getByText(`Page ${pages} of ${pages}`)).toBeVisible();

  // The full screen opens at the same page, and closes where the reader was.
  await page.getByRole("button", { name: "Full screen" }).click();
  const full = page.getByRole("dialog", { name: "Source pages" });
  await expect(full.getByText(`Page ${pages} of ${pages}`)).toBeVisible();
  await expect(full.getByRole("region")).toBeFocused();
  await full.getByRole("region").evaluate((e) => e.scrollTo({ top: 0 }));
  await expect(full.getByText(`Page 1 of ${pages}`)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(full).toHaveCount(0);
  await expect(page.getByText(`Page 1 of ${pages}`)).toBeVisible();

  for (const [width, height] of [[1440, 900], [820, 1180], [390, 844], [740, 360], [320, 568]]) {
    await page.setViewportSize({ width, height });
    if (height < 480) {
      // No room beside the test's own bars: the pages open over the whole screen.
      await expect(sheet).toBeHidden();
      await page.getByRole("button", { name: `Open the ${pages} pages` }).click({ trial: true });
    } else {
      await expect(sheet.locator("img").first()).toBeVisible();
      await expect(page.getByRole("button", { name: /^Open the/ })).toBeHidden();
      // Enlarged, the middle of the page stays in the middle, whatever the width.
      await expect.poll(() => sheet.evaluate((e) => Math.abs((e.scrollLeft + e.clientWidth / 2) / e.scrollWidth - 0.5))).toBeLessThan(0.02);
    }
    const submit = await page.getByRole("button", { name: "Submit answers" }).boundingBox();
    expect(submit && submit.x + submit.width, `${width}×${height}: Submit answers is cut off`).toBeLessThanOrEqual(width);
    const size = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(size, `${width}×${height} scrolls sideways`).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${width}×${height} ${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(`pages-${width}.png`) });
    await page.getByRole("button", { name: height < 480 ? /^Open the/ : "Full screen" }).click();
    await expect(full.locator("img").first()).toBeVisible();
    await expect.poll(() => full.locator("img").first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
    await page.screenshot({ path: test.info().outputPath(`full-${width}.png`) });
    await full.getByRole("button", { name: "Close full screen" }).click();
    await expect(full).toHaveCount(0);
  }
});

test("listening: audio streams with byte ranges and can seek", async ({ page }) => {
  const exercise = await first<Section>(page, "listening/exercises?limit=100", (r) => r.find((s) => s.ready && s.audio));
  const ranges: number[] = [];
  page.on("response", (r) => r.url().includes("/content") && ranges.push(r.status()));
  await startFrom(page, `/listening/${exercise.id}`);
  await expect(page.getByText(/Keyboard: K play/)).toBeVisible({ timeout: 15_000 });
  const audio = page.locator("audio").first();
  const duration = await audio.evaluate((a: HTMLAudioElement) => a.duration);
  expect(duration).toBeGreaterThan(10);
  await audio.evaluate((a: HTMLAudioElement) => {
    a.currentTime = a.duration / 2;
  });
  await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => Math.round(a.currentTime))).toBe(Math.round(duration / 2));
  expect(ranges).toContain(206);
  await expect(page.getByText(/transcript/i)).toHaveCount(0);
  await page.getByRole("link", { name: /Leave practice/ }).click();
});

test("speaking: part 2 cue card with countdowns, text notes, finish", async ({ page }) => {
  const prompt = await first<Prompt>(page, "speaking/questions?part=2&ready=true&limit=5");
  await page.goto(`/speaking/${prompt.id}`);
  await page.getByRole("button", { name: "Practise this cue card" }).or(page.getByRole("link", { name: "Resume practice" })).first().click();
  await expect(page).toHaveURL(/\/practice\//);
  await expect(page.getByText("Preparation")).toBeVisible();
  await page.getByRole("button", { name: "Start preparation timer" }).click();
  await expect(page.getByRole("timer").filter({ hasText: /0:5\d|0:59/ }).first()).toBeVisible({ timeout: 5_000 });
  await page.getByRole("textbox", { name: "Your notes or answer" }).fill("Notes: who, how I found them, what they post, why I follow.");
  await page.getByRole("button", { name: "Finish practice" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
  await expect(page.getByText("Not assessed")).toBeVisible();
  await expect(page.locator("audio")).toHaveCount(0);
});

test("history lists sessions and opens a review", async ({ page }) => {
  await page.goto("/history");
  const row = page.locator("main li a").first();
  await expect(row).toBeVisible();
  await row.click();
  await expect(page).toHaveURL(/\/practice\//);
});
