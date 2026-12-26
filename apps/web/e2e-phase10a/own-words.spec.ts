import type { Card } from "@atlas/contracts";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { accessible, api, fits, open, SHOTS, signIn, type Who } from "./helpers";

/**
 * Words a learner adds. "mitigate" is in a dictionary but not in the word list; "gig economy" is nowhere.
 */
const MEANING = "Many short jobs instead of one employer.";
const origin = { origin: "http://127.0.0.1:3720" };

async function learner(browser: Browser, options: Parameters<typeof open>[1] = {}, who: Who = "mobile") {
  const page = await open(browser, options);
  await signIn(page, who);
  const asked: string[] = [];
  page.on("request", (r) => r.url().endsWith("/words/translate") && asked.push(String(r.postData())));
  return { page, asked };
}
const own = async (page: Page) => (await api<Card[]>(page, "GET", "vocabulary/reviews/collection?limit=100")).filter((c) => c.own);
async function empty(page: Page) {
  for (const c of await own(page)) expect((await page.request.delete(`/api/v1/vocabulary/own/${c.id}`, { headers: origin, data: {} })).status()).toBe(200);
}
const add = (page: Page) => page.getByRole("button", { name: "Add to my words" });

// One learner, whose own words are deleted first: one test after the other.
test.describe("own words", () => {
  test.describe.configure({ mode: "serial" });

  test("a word nobody knows: the learner writes what it means", async ({ browser }) => {
    const { page, asked } = await learner(browser);
    await empty(page);
    await page.goto("/vocabulary?q=gig%20economy");
    await expect(page.getByText("No words match")).toBeVisible();
    await add(page).click();
    const meaning = page.getByLabel("What it means");
    await expect(meaning).toBeFocused();
    await expect(page.getByLabel("Word or phrase")).toHaveValue("gig economy");
    await add(page).click();
    await expect(page.getByRole("alert").filter({ hasText: "Write what it means" })).toBeVisible();
    await expect(meaning).toBeFocused();
    await meaning.fill(MEANING);
    await add(page).click();
    await expect(page.getByText("In your deck")).toBeVisible();
    await page.getByRole("link", { name: "Open gig economy" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "gig economy" })).toBeVisible();
    await expect(page.getByText(MEANING)).toBeVisible();
    expect(asked).toEqual([]);
    // It is there when the same word is searched again.
    await page.goto("/vocabulary?q=Gig%20Economy");
    await expect(page.getByText("In your deck")).toBeVisible();
    await expect(add(page)).toHaveCount(0);
    await page.context().close();
  });

  test("a word a dictionary knows takes one press, and its meaning is there", async ({ browser }) => {
    const { page } = await learner(browser);
    await page.goto("/vocabulary/dictionary?q=mitigated");
    await expect(page.getByText("Nothing found")).toHaveCount(0);
    await add(page).click();
    await page.getByRole("link", { name: "Open mitigate", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "mitigate" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Vietnamese and simple meaning" })).toBeVisible();
    // A search that finds other words only: the word itself can still be added.
    await page.goto("/vocabulary?q=adverse");
    await expect(page.getByRole("link", { name: /^adverse conditions/ }).first()).toBeVisible();
    await expect(page.getByText("“adverse” itself is not in this list.")).toBeVisible();
    await expect(add(page)).toBeVisible();
    await page.goto("/vocabulary?q=sustain");
    await expect(page.getByRole("link", { name: "sustain", exact: true }).first()).toBeVisible();
    await expect(page.getByText("itself is not in this list")).toHaveCount(0);
    await page.context().close();
  });

  test("from the look-up card", async ({ browser }) => {
    const { page } = await learner(browser);
    await page.goto("/vocabulary/dictionary?q=reluctant");
    const text = page.locator("ol li p").first();
    await text.waitFor();
    await text.evaluate((p) => {
      p.textContent = "biodiversity";
      const range = document.createRange();
      range.selectNodeContents(p);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(range);
    });
    const card = page.getByRole("dialog", { name: "Meaning of biodiversity" });
    await expect(card).toBeVisible();
    await page.screenshot({ path: `${SHOTS}own-card.png` });
    await card.getByRole("button", { name: "Add to my words" }).click();
    await expect(card.getByText("In your deck")).toBeVisible();
    expect((await own(page)).map((c) => c.own?.word).sort()).toEqual(["biodiversity", "gig economy", "mitigate"]);
    await page.context().close();
  });

  test("is reviewed with the others, changed, and deleted after a question", async ({ browser }) => {
    const { page } = await learner(browser);
    const due = (await api<Card[]>(page, "GET", "vocabulary/reviews/due?limit=100")).filter((c) => c.own?.word === "gig economy");
    await page.route("**/api/v1/vocabulary/reviews/due?*", (route) => route.fulfill({ json: due }));
    await page.goto("/vocabulary/review");
    await expect(page.getByText("Your own word")).toBeVisible();
    await expect(page.getByText(MEANING)).toHaveCount(0);
    await page.keyboard.press("Space");
    await expect(page.getByText(MEANING)).toBeVisible();
    await page.keyboard.press("3");
    await expect(page.getByRole("heading", { name: "Review finished" })).toBeVisible();

    await page.goto("/vocabulary/deck");
    await page.getByRole("link", { name: "gig economy" }).click();
    await expect(page.getByText("reviewed 1 time")).toBeVisible();
    await page.getByRole("button", { name: "Edit" }).click();
    await page.getByLabel("Example").fill("She works in the gig economy.");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("“She works in the gig economy.”")).toBeVisible();
    await page.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("Your review of it will be deleted too.")).toBeVisible();
    await page.getByRole("button", { name: "Keep it" }).click();
    await page.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("button", { name: "Delete word" }).click();
    await expect(page).toHaveURL(/\/vocabulary\/deck$/);
    await expect(page.getByRole("link", { name: "mitigate" })).toBeVisible();
    await expect(page.getByRole("link", { name: "gig economy" })).toHaveCount(0);
    await page.context().close();
  });
});

test.describe("screens", () => {
  test.describe.configure({ mode: "parallel" });
  const long = { word: "donaudampfschifffahrtsgesellschaft and a very long phrase of many more words", meaning: "A meaning that takes more than one line on a phone, because learners write what helps them.", example: "An example that is also quite long, as examples tend to be.", vietnamese: "một nghĩa tiếng Việt khá dài để xem nó có vừa không" };
  for (const [name, viewport] of Object.entries({ desktop: { width: 1440, height: 900 }, tablet: { width: 820, height: 1180 }, phone: { width: 390, height: 844 }, landscape: { width: 740, height: 360 }, small: { width: 320, height: 568 } }))
    for (const colorScheme of ["light", "dark"] as const)
      test(`fits and is accessible: ${name}, ${colorScheme}`, async ({ browser }) => {
        const { page } = await learner(browser, { viewport, colorScheme, hasTouch: viewport.width < 1000 }, "fresh");
        const { id } = await api<Card>(page, "POST", "vocabulary/own", long);
        const check = async (where: string) => {
          await page.waitForTimeout(350);
          await page.screenshot({ path: `${SHOTS}own-${where}-${name}-${colorScheme}.png`, fullPage: true });
          await fits(page, where);
          await accessible(page, where);
        };
        await page.goto("/vocabulary?q=upskilling%20course");
        await add(page).click();
        await expect(page.getByLabel("What it means")).toBeFocused();
        await check("search");
        await page.goto("/vocabulary/deck");
        await page.getByRole("button", { name: "Add a word of your own" }).click();
        await expect(page.getByLabel("Word or phrase")).toBeFocused();
        await check("deck");
        await page.goto(`/vocabulary/${id}`);
        await page.getByRole("button", { name: "Delete" }).click();
        await check("word");
        const due = (await own(page)).filter((c) => c.id === id);
        await page.route("**/api/v1/vocabulary/reviews/due?*", (route) => route.fulfill({ json: due }));
        await page.goto("/vocabulary/review");
        await page.getByRole("button", { name: /Show meaning/ }).click();
        await check("flashcard");
        await page.context().close();
      });
});
