import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { type Page, expect, test } from "@playwright/test";
import type { Prompt } from "@atlas/contracts";
import { first, startFrom } from "./helpers";

/**
 * Design tour (Phase 4.2): full-page screenshots of every main route at desktop and phone
 * sizes, light and dark, for before/after comparison. Not part of the regular suite: runs
 * only with TOUR_DIR set, against the isolated e2e stack (synthetic learner, scripted AI).
 */
const dir = process.env.TOUR_DIR;
test.skip(!dir, "design tour runs only with TOUR_DIR");
test.describe.configure({ mode: "serial" });
test.setTimeout(600_000);

type Section = { id: string; ready: boolean; audio: string | null };
const SIZES = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } } as const;

async function theme(page: Page, t: "light" | "dark") {
  await page.evaluate((v) => localStorage.setItem("atlas-theme", v), t);
}

async function shoot(page: Page, name: string, opts: { themes?: ("light" | "dark")[]; full?: boolean } = {}) {
  mkdirSync(dir as string, { recursive: true });
  for (const t of opts.themes ?? ["light", "dark"]) {
    await theme(page, t);
    await page.reload();
    await page.waitForLoadState("networkidle").catch(() => {});
    for (const [s, size] of Object.entries(SIZES)) {
      await page.setViewportSize(size);
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(dir as string, `${name}--${s}-${t}.png`), fullPage: opts.full ?? true });
    }
  }
  await theme(page, "light");
  await page.setViewportSize(SIZES.desktop);
}

test("seed a little synthetic history", async ({ page }) => {
  // A finished reading attempt, a vocabulary card and a saved question give the overview,
  // history, saved and progress pages something real to show.
  const passage = await first<Section>(page, "reading/passages?limit=100", (r) => r.find((s) => s.ready));
  await startFrom(page, `/reading/${passage.id}`);
  const questions = page.getByRole("region", { name: "Questions" });
  const label = questions.locator("fieldset label").first();
  await expect(label.or(questions.getByRole("textbox").first())).toBeVisible();
  if (await label.count()) await label.click();
  else await questions.getByRole("textbox").first().fill("test");
  await page.getByRole("button", { name: "Submit answers" }).click();
  await page.getByRole("button", { name: "Submit and see results" }).click();
  await expect(page.getByRole("heading", { name: "Raw score" })).toBeVisible();

  const [entry] = await (await page.request.get("/api/v1/vocabulary?status=exact_match&definition=true&limit=1&offset=40")).json();
  await page.goto(`/vocabulary/${entry.id}`);
  const add = page.getByRole("button", { name: /Add to review deck|Return to review deck/ });
  if (await add.count()) await add.click();

  await page.goto("/writing");
  const save = page.locator("main li").first().getByRole("button", { name: /Save this question|Remove this question/ });
  if ((await save.getAttribute("aria-pressed")) !== "true") await save.click();
});

test("learning pages", async ({ page }) => {
  for (const [name, path] of [
    ["01-overview", "/"],
    ["02-writing-bank", "/writing"],
    ["04-speaking-bank", "/speaking"],
    ["06-reading-list", "/reading"],
    ["08-listening-list", "/listening"],
    ["10-vocabulary", "/vocabulary"],
    ["11-vocabulary-review", "/vocabulary/review"],
    ["12-history", "/history"],
    ["13-saved", "/saved"],
    ["14-progress", "/progress"],
    ["15-library", "/library"],
    ["16-settings", "/settings"],
    ["17-assessments", "/assessments"],
    ["18-notifications", "/notifications"],
  ] as const) {
    await page.goto(path);
    await shoot(page, name);
  }
});

test("detail pages and practice workspaces", async ({ page }) => {
  const prompt = await first<Prompt>(page, "writing/questions?module=Academic&task=1&ready=true&limit=1");
  await page.goto(`/writing/${prompt.id}`);
  await shoot(page, "03-writing-question");
  await startFrom(page, `/writing/${prompt.id}`);
  await page.getByRole("textbox").fill("The chart shows how the number of visitors changed between 2000 and 2020. ".repeat(3));
  await shoot(page, "03b-writing-workspace", { full: false });

  const speaking = await first<Prompt>(page, "speaking/questions?part=2&ready=true&limit=1");
  await page.goto(`/speaking/${speaking.id}`);
  await shoot(page, "05-speaking-prompt");
  await page.getByRole("button", { name: /Practise this cue card|Start practice/ }).first().click();
  await expect(page).toHaveURL(/\/practice\/[0-9a-f-]{36}$/);
  await shoot(page, "05b-speaking-workspace", { full: false });

  const passage = await first<Section>(page, "reading/passages?limit=100", (r) => r.filter((s) => s.ready)[1]);
  await page.goto(`/reading/${passage.id}`);
  await shoot(page, "07-reading-item");
  await startFrom(page, `/reading/${passage.id}`);
  await shoot(page, "07b-reading-workspace", { full: false });

  const exercise = await first<Section>(page, "listening/exercises?limit=100", (r) => r.find((s) => s.ready && s.audio));
  await page.goto(`/listening/${exercise.id}`);
  await shoot(page, "09-listening-item");
  await startFrom(page, `/listening/${exercise.id}`);
  await shoot(page, "09b-listening-workspace", { full: false });
});

test("sign-in", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/login");
  await shoot(page, "00-sign-in");
});
