import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { markKey } from "../lib/walkthrough/marks";
import { FIRST, SECTIONS, type Tour, tourById } from "../lib/walkthrough/tours";
import { credentials } from "./helpers";

// The tours only read, so their checks can run next to each other: pnpm test:e2e walkthrough --workers=4
test.describe.configure({ mode: "parallel" });

const SIZES = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1180 },
  sideways: { width: 740, height: 360 },
  small: { width: 320, height: 568 },
};
type Size = keyof typeof SIZES;
/** ATLAS_TOURS=all takes every tour at every size; ATLAS_TOUR_SHOTS=<directory> keeps a picture of every step. */
const everywhere = process.env.ATLAS_TOURS === "all";
const shots = process.env.ATLAS_TOUR_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });

const card = (page: Page) => page.locator("dialog[open]").filter({ has: page.locator(".spotlight") });
const forward = (page: Page) => card(page).getByRole("button", { name: /^(Next|Done|Back to the walkthrough|Close)$/ });
const ready = (page: Page) => expect(card(page).getByRole("button", { name: "Next" })).not.toHaveAttribute("aria-disabled", "true", { timeout: 15_000 });

/** What must hold for each step at each size: something is lit, the card is whole and does not hide it. */
async function look(page: Page, where: string) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const light = document.querySelector<HTMLElement>(".spotlight");
          const card = document.querySelector(".spotlight-card");
          const box = card?.getBoundingClientRect();
          if (!light || !card || !box) return "no spotlight";
          if (card.scrollHeight > card.clientHeight + 1) return "a part of the card is cut off";
          const l = light.getBoundingClientRect();
          if (light.dataset.on !== "true" || l.width < 20 || l.height < 20) return `nothing is lit (${l.width}×${l.height})`;
          if (l.left < 0 || l.top < 0 || l.right > innerWidth + 1 || l.bottom > innerHeight + 1) return "the light leaves the window";
          if (box.left < 0 || box.top < 0 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1) return "the card leaves the window";
          const over = Math.max(0, Math.min(l.right, box.right) - Math.max(l.left, box.left)) * Math.max(0, Math.min(l.bottom, box.bottom) - Math.max(l.top, box.top));
          if (over / (l.width * l.height) > 0.45) return `the card hides ${Math.round((100 * over) / (l.width * l.height))}% of the light`;
          return "good";
        }),
      { message: where, timeout: 5000 },
    )
    .toBe("good");
}

async function take(page: Page, tour: Tour, size: Size) {
  await expect(page.locator(`#start-overview`)).toBeEnabled();
  // The examiner and the tutor can be switched off, and then have no tour.
  if (tour.needs && !(await page.locator(`#start-${tour.id}`).count())) return;
  await page.locator(`#start-${tour.id}`).click();
  const hint = page.getByRole("listitem").filter({ has: page.locator(`#start-${tour.id}`) }).getByRole("status");
  await expect(card(page).or(hint)).toBeVisible({ timeout: 15_000 });
  if (await hint.isVisible()) return expect(hint).toHaveText(tour.find?.none ?? "-");
  await ready(page);
  const [, of] = /of (\d)$/.exec((await card(page).locator("p.sr-only").textContent()) ?? "") ?? [];
  if (process.env.ATLAS_TOURS && Number(of) !== tour.steps.length) console.log(`${size} ${tour.id}: ${of} of ${tour.steps.length} steps`);
  // The pages of a tour that is worth its name are not almost empty.
  expect(Number(of), tour.id).toBeGreaterThanOrEqual(2);
  for (let n = 1; n <= Number(of); n++) {
    await expect(card(page).getByText(`Step ${n} of ${of}`)).toBeAttached();
    await look(page, `${size}: ${tour.id}, step ${n}`);
    if (shots) await page.screenshot({ path: `${shots}/${size}-${tour.id}-${n}.png` });
    await forward(page).click();
  }
  await expect(page).toHaveURL(/\/walkthrough$/);
  await expect(page.locator(`#start-${tour.id}`)).toBeFocused();
  await expect(page.locator(`#start-${tour.id}`)).toHaveAccessibleName(`Start again: ${tour.title}`);
}

for (const size of Object.keys(SIZES) as Size[])
  for (const section of SECTIONS)
    test(`${section.title}: every tour (${size})`, async ({ browser }) => {
      const tours = everywhere || size === "desktop" || size === "phone" ? section.tours : section.tours.slice(0, 1);
      test.setTimeout(20_000 + tours.length * 15_000);
      const page = await (await browser.newContext({ storageState: "e2e/.auth/state.json", viewport: SIZES[size], hasTouch: size !== "desktop", reducedMotion: "reduce" })).newPage();
      const writes: string[] = [];
      const errors: string[] = [];
      page.on("request", (r) =>
        // The word look-up asks by POST and only reads.
        r.method() !== "GET" && !r.url().endsWith("/api/v1/words/look-up") && writes.push(`${r.method()} ${new URL(r.url()).pathname}`),
      );
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto("/walkthrough");
      const before = await page.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith("atlas-walkthrough")));
      for (const tour of tours) await take(page, tour, size);
      // A tour looks at the pages. It sends nothing and leaves no draft behind.
      expect(writes).toEqual([]);
      expect(errors).toEqual([]);
      expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith("atlas-walkthrough")))).toEqual(before);
      await page.context().close();
    });

test("from the You menu: keys, focus, the page behind, and the way back", async ({ page }) => {
  await page.goto("/writing");
  await page.getByRole("button", { name: "You" }).click();
  await page.getByRole("link", { name: /^Walkthrough/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Walkthrough" })).toBeVisible();
  // The page the learner was on is offered first, and Done leaves them there.
  await page.getByRole("button", { name: "Show me the page I was on" }).click();
  await ready(page);
  await expect(page).toHaveURL(/\/writing$/);
  const dialog = page.getByRole("dialog", { name: "Find a question" });
  await expect(dialog.getByRole("button", { name: "Next" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("dialog", { name: "Find a question" })).toHaveCount(0);
  await page.keyboard.press("ArrowLeft");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Next" })).toBeFocused();
  for (let i = 0; i < 6; i++) await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement === document.body || Boolean(document.activeElement?.closest("dialog")))).toBe(true);
  await page.mouse.click(30, 300); // the dimmed page
  await expect(page).toHaveURL(/\/writing$/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/writing$/);
  await page.goBack();
  await expect(page.getByRole("button", { name: "Start: Writing", exact: true })).toBeVisible(); // closed half way: not seen
});

test("the keys of a page do nothing while its tour is open", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", (r) => r.method() !== "GET" && writes.push(r.url()));
  await page.goto("/walkthrough");
  await page.locator("#start-vocabulary-review").click();
  await ready(page);
  for (const key of ["1", "2", "3", "4", "u"]) await page.keyboard.press(key);
  expect(writes).toEqual([]);
  await expect(card(page)).toBeVisible();
});

test("leaving the page ends the tour; turning the device keeps the light on its element", async ({ page }) => {
  await page.goto("/walkthrough");
  await page.locator("#start-overview").click();
  await ready(page);
  for (const size of [SIZES.phone, SIZES.sideways, SIZES.tablet, SIZES.desktop]) {
    await page.setViewportSize(size);
    await look(page, `turned to ${size.width}×${size.height}`);
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/walkthrough$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("First steps open once for a new learner, and Skip closes them for good", async ({ page }) => {
  const key = markKey(credentials().email);
  await page.route(/\/api\/v1\/practice\?/, (r) => r.fulfill({ json: [] }));
  await page.route("**/api/v1/progress/vocabulary", (r) => r.fulfill({ json: { cards: 0, due: 0, reviews: 0, studied: 0 } }));
  await page.route("**/api/v1/learning/plan", async (r) => r.fulfill({ json: { ...(await (await r.fetch()).json()), exists: false } }));
  await page.goto("/library");
  await page.evaluate((k) => localStorage.removeItem(k), key);
  await page.goto("/history");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0); // only on the first page
  await page.goto("/");
  await expect(page.getByRole("dialog", { name: tourById(FIRST)?.steps[0].title })).toBeVisible();
  await ready(page);
  await expect(card(page).getByRole("button", { name: "Skip" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await card(page).getByRole("button", { name: "Skip" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a learner who has practised before is not stopped by First steps", async ({ page }) => {
  await page.route("**/api/v1/progress/vocabulary", (r) => r.fulfill({ json: { cards: 3, due: 0, reviews: 0, studied: 0 } }));
  const key = markKey(credentials().email);
  await page.goto("/library");
  await page.evaluate((k) => localStorage.removeItem(k), key);
  await page.goto("/");
  await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), key)).toContain(FIRST);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

for (const [size, scheme] of [["desktop", "light"], ["phone", "dark"]] as const)
  test(`accessible, and nothing wider than the screen (${size}, ${scheme})`, async ({ browser }) => {
    const page = await (await browser.newContext({ storageState: "e2e/.auth/state.json", viewport: SIZES[size], colorScheme: scheme, reducedMotion: "reduce" })).newPage();
    const clean = async (where: string) => {
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect(r.violations.map((v) => `${where}: ${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBeLessThanOrEqual(0);
    };
    await page.goto("/walkthrough");
    await expect(page.locator("#start-overview")).toBeEnabled();
    await clean("the Walkthrough screen");
    for (const id of ["overview", "reading-test"]) {
      await page.goto("/walkthrough");
      await page.locator(`#start-${id}`).click();
      await ready(page);
      await look(page, id);
      await clean(id);
    }
    await page.context().close();
  });
