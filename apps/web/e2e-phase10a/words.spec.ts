import { type Browser, expect, type Page, test } from "@playwright/test";
import type { PracticeDetail, WordLookUp } from "@atlas/contracts";
import { accessible, api, fits, open, signIn } from "./helpers";

/** Word look-up. The preview has the simple dictionary but no Google: its answers are played here, so nothing leaves this machine. */
const VIETNAMESE = "nghĩa tiếng Việt";
const CAMBRIDGE = "https://dictionary.cambridge.org/search/english/direct/?q=";
type Google = { asked: string[]; wait: Record<string, number>; down: boolean };

async function learner(browser: Browser, options: Parameters<typeof open>[1] = {}, who: "learner" | "sitter" = "learner"): Promise<{ page: Page; google: Google; lookedUp: string[] }> {
  const page = await open(browser, options);
  await signIn(page, who);
  const google: Google = { asked: [], wait: {}, down: false };
  const lookedUp: string[] = [];
  await page.route("**/api/v1/words/look-up", async (route) => {
    lookedUp.push(route.request().postDataJSON().text ?? "entry");
    const response = await route.fetch();
    const found = (await response.json()) as WordLookUp;
    if (found.vietnamese?.state === "unavailable" && found.state === "found") found.vietnamese.state = "ask";
    await route.fulfill({ response, json: found }).catch(() => {});
  });
  await page.route("**/api/v1/words/translate", async (route) => {
    const text = route.request().postDataJSON().text ?? "entry";
    google.asked.push(text);
    await new Promise((r) => setTimeout(r, google.wait[text] ?? 0));
    await route.fulfill({ json: google.down ? { state: "unavailable", text: null } : { state: "ready", text: `${VIETNAMESE}: ${text}` } }).catch(() => {});
  });
  // Cambridge is never opened by a test.
  await page.context().route("https://dictionary.cambridge.org/**", (route) => route.fulfill({ body: "Cambridge" }));
  return { page, google, lookedUp };
}
const card = (page: Page) => page.getByRole("dialog", { name: /^Meaning of/ });
const menu = (page: Page) => page.getByRole("menu", { name: "Text tools" });

/** Finds `word` in the text of `scope` and gives the middle of it, scrolled into view. */
async function find(page: Page, scope: string, word: string) {
  const at = await page.locator(scope).first().evaluate(async (root, word) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const hit = new RegExp(`\\b${word}\\b`).exec(n.textContent ?? "");
      if (!hit || !n.parentElement?.checkVisibility()) continue;
      const range = document.createRange();
      range.setStart(n, hit.index);
      range.setEnd(n, hit.index + word.length);
      n.parentElement.scrollIntoView({ block: "center" });
      // The Highlight menu closes when the page scrolls: let this scrolling end first.
      await new Promise((r) => setTimeout(r, 150));
      const r = range.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, right: r.right };
    }
    return null;
  }, word);
  if (!at) throw new Error(`"${word}" is not in ${scope}`);
  return at;
}
async function pick(page: Page, scope: string, word: string) {
  const at = await find(page, scope, word);
  await page.mouse.dblclick(at.x, at.y);
}
/** What a finger does: the phone selects the word itself, the page only sees the selection change. */
const press = (page: Page, scope: string, word: string) =>
  page.locator(scope).first().evaluate((root, word) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const hit = new RegExp(`\\b${word}\\b`).exec(n.textContent ?? "");
      if (hit) return getSelection()?.setBaseAndExtent(n, hit.index, n, hit.index + word.length);
    }
    throw new Error(`"${word}" is not in the text`);
  }, word);

/** A reading passage with its text, as practice, under test conditions or as a diagnostic. */
async function reading(page: Page, kind: "practice" | "test" | "diagnostic" = "practice") {
  const passages = await api<{ id: string; ready: boolean }[]>(page, "GET", "reading/passages?limit=100");
  for (const p of passages.filter((x) => x.ready)) {
    const { id } = await api<{ id: string }>(page, "POST", "practice", { skill: "reading", selection: [{ id: p.id }], ...(kind === "test" ? { seconds: 3600 } : {}) });
    const detail = await api<PracticeDetail>(page, "GET", `practice/${id}`);
    const [s] = detail.content as { passage: string | null; source: string }[];
    if (!s.passage || s.source.startsWith("cambridge-")) continue;
    // The server says which practice is a diagnostic; that answer has its own test.
    if (kind === "diagnostic") await page.route(`**/api/v1/practice/${id}`, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), diagnostic: true } });
    });
    await page.goto(`/practice/${id}`);
    await expect(page.locator(".exam-passage")).toBeVisible();
    // Two ordinary words of this passage that stand in it as whole words.
    const words = ["people", "world", "water", "years", "often", "between", "because", "research", "different", "important", "many", "other"].filter((w) => new RegExp(`\\b${w}\\b`).test(s.passage as string));
    return { id, words };
  }
  throw new Error("No reading passage with its text");
}
const WORD_PAGE = async (page: Page, word: string) => {
  const [hit] = (await api<{ id: string; word: string }[]>(page, "GET", `vocabulary?q=${encodeURIComponent(word)}&limit=50`)).filter((e) => e.word === word);
  return `/vocabulary/${hit.id}`;
};

test("a selected word opens a card with Vietnamese, a simple meaning and Cambridge", async ({ browser }) => {
  const { page, google, lookedUp } = await learner(browser);
  await page.goto("/vocabulary/dictionary?q=reluctant");
  await pick(page, "ol", "involved");
  await expect(card(page)).toBeVisible();
  await expect(card(page).locator('[lang="vi-x-mtfrom-en"]')).toHaveText(`${VIETNAMESE}: involved`);
  await expect(card(page).getByRole("link", { name: /Google Translate/ })).toHaveAttribute("href", "https://translate.google.com/");
  await expect.poll(() => card(page).locator("img").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
  await expect(card(page).getByRole("link", { name: /Simple English Wiktionary/ }).first()).toBeVisible();
  const cambridge = card(page).getByRole("link", { name: /Cambridge/ });
  await expect(cambridge).toHaveAttribute("href", /^https:\/\/dictionary\.cambridge\.org\/search\/english\/direct\/\?q=[a-z]+$/);
  // Whatever the length of the entry, the word stays in view and Cambridge is one press away.
  await expect(cambridge).toBeInViewport({ ratio: 1 });
  const word = await find(page, "ol", "involved");
  await expect.poll(async () => {
    const b = await card(page).boundingBox();
    return !!b && (b.y >= word.y || b.y + b.height <= word.y);
  }).toBe(true);
  await accessible(page, "card");
  const [popup] = await Promise.all([page.context().waitForEvent("page"), cambridge.click()]);
  expect(popup.url()).toContain(CAMBRIDGE);
  expect(await popup.evaluate(() => window.opener)).toBeNull();
  await popup.close();
  // Escape closes it, and it stays closed while the word is still selected.
  await page.bringToFront();
  await page.keyboard.press("Escape");
  await expect(card(page)).toBeHidden();
  await page.waitForTimeout(500);
  await expect(card(page)).toBeHidden();
  // A press anywhere else closes it too, also a press on a button, which leaves the selection as it is.
  await pick(page, "ol", "involved");
  await expect(card(page)).toBeVisible();
  await page.mouse.click(5, 400);
  await expect(card(page)).toBeHidden();
  expect(new Set(lookedUp)).toEqual(new Set(["reluctant", "involved"]));
  expect(new Set(google.asked)).toEqual(new Set(["reluctant", "involved"]));
  await page.context().close();
});

test("long selections, unknown words and text boxes open nothing", async ({ browser }) => {
  const { page, google, lookedUp } = await learner(browser);
  await page.goto("/settings");
  await page.getByText("Some people believe that unpaid community service").click({ clickCount: 3 });
  await page.waitForTimeout(600);
  await expect(card(page)).toBeHidden();
  expect(lookedUp.every((t) => t.split(" ").length <= 5)).toBe(true);
  await page.goto("/vocabulary/dictionary?q=zzyzx");
  await expect(page.getByText("Nothing found")).toBeVisible();
  await pick(page, "main", "zzyzx");
  await page.waitForTimeout(600);
  await expect(card(page)).toBeHidden();
  expect(google.asked).not.toContain("zzyzx");
  const before = lookedUp.length;
  await page.goto("/vocabulary/dictionary");
  await page.getByRole("searchbox").fill("policy");
  await page.getByRole("searchbox").dblclick();
  await page.waitForTimeout(1200);
  await expect(card(page)).toBeHidden();
  // The typed word itself is looked up once, for the block above the results.
  expect(lookedUp.slice(before)).toEqual(["policy"]);
  await page.context().close();
});

test("a late answer for an earlier word never replaces the newer one", async ({ browser }) => {
  const { page, google } = await learner(browser);
  google.wait.involved = 1500;
  await page.goto("/vocabulary/dictionary?q=reluctant");
  await pick(page, "ol", "involved");
  await expect(card(page).getByRole("heading").first()).toBeVisible();
  await pick(page, "ol", "become");
  const vietnamese = card(page).locator('[lang="vi-x-mtfrom-en"]');
  await expect(vietnamese).toHaveText(`${VIETNAMESE}: become`);
  await page.waitForTimeout(1800);
  await expect(vietnamese).toHaveText(`${VIETNAMESE}: become`);
  await page.context().close();
});

test("without Google the rest of the card is there", async ({ browser }) => {
  const { page, google } = await learner(browser);
  google.down = true;
  await page.goto("/vocabulary/dictionary?q=reluctant");
  await pick(page, "ol", "involved");
  await expect(card(page).getByText("Vietnamese is not available right now.")).toBeVisible();
  await expect(card(page).getByRole("link", { name: /Cambridge/ })).toBeVisible();
  await expect(card(page).getByRole("link", { name: /Google Translate/ })).toHaveCount(0);
  await page.context().close();
});

test("in Reading the Vietnamese stands in the Highlight menu, which works as before", async ({ browser }) => {
  const { page } = await learner(browser);
  const { words } = await reading(page);
  const [first, second] = words;
  await pick(page, ".exam-passage", first);
  await expect(menu(page)).toBeVisible();
  await expect(menu(page).getByRole("menuitem")).toHaveText(["Highlight", "Note"]);
  const highlight = menu(page).getByRole("menuitem", { name: "Highlight" });
  const before = await highlight.boundingBox();
  const tools = page.locator("[data-marks-menu]");
  await expect(tools.locator('[lang="vi-x-mtfrom-en"]')).toHaveText(`${VIETNAMESE}: ${first}`);
  // The answer comes in beside the buttons: they do not move under the pointer.
  expect((await highlight.boundingBox())?.y).toBeCloseTo(before?.y ?? 0, 0);
  await expect(card(page)).toBeHidden();
  await accessible(page, "highlight menu");
  await highlight.click();
  await expect(menu(page)).toBeHidden();
  await page.waitForTimeout(400);
  await expect(card(page)).toBeHidden();
  expect(await page.evaluate(() => CSS.highlights.get("exam-mark")?.size)).toBe(1);

  await pick(page, ".exam-passage", second);
  await tools.getByRole("button", { name: "Meaning" }).click();
  await expect(menu(page)).toBeHidden();
  await expect(card(page)).toBeVisible();
  await expect(card(page).locator('[lang="vi-x-mtfrom-en"]')).toHaveText(`${VIETNAMESE}: ${second}`);
  await page.keyboard.press("Escape");
  await expect(card(page)).toBeHidden();

  await pick(page, ".exam-passage", second);
  await menu(page).getByRole("menuitem", { name: "Note" }).click();
  await page.getByLabel("Your note").fill("A note");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByRole("button", { name: "Notes, 1" })).toBeVisible();

  // The original layout has no Highlight menu: the card itself opens there.
  await page.getByRole("button", { name: "Original layout" }).click();
  await pick(page, "pre.source-text", first);
  await expect(card(page)).toBeVisible();
  await expect(menu(page)).toBeHidden();
  await page.context().close();
});

for (const kind of ["test", "diagnostic"] as const)
  test(`nothing is looked up in ${kind === "test" ? "practice under test conditions" : "a diagnostic test"}`, async ({ browser }) => {
    const { page, google, lookedUp } = await learner(browser);
    const { words } = await reading(page, kind);
    await pick(page, ".exam-passage", words[0]);
    await expect(menu(page).getByRole("menuitem")).toHaveText(["Highlight", "Note"]);
    await page.waitForTimeout(700);
    await expect(page.locator("[data-marks-menu]").getByRole("button", { name: "Meaning" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Original layout" }).click();
    await pick(page, "pre.source-text", words[0]);
    await page.waitForTimeout(700);
    await expect(card(page)).toBeHidden();
    expect([...lookedUp, ...google.asked]).toEqual([]);
    await page.context().close();
  });

test("nothing is looked up in a mock exam, and every other page says that look-up is paused", async ({ browser }) => {
  const { page, google, lookedUp } = await learner(browser, {}, "sitter");
  const e = await api<{ id: string }>(page, "POST", "exams", { request: crypto.randomUUID(), kind: "reading", tier: "exam" });
  try {
    await api(page, "POST", `exams/${e.id}/sections/0/start`, {});
    await page.goto(`/exams/${e.id}`);
    const passage = page.locator(".exam-passage");
    await expect(passage).toBeVisible();
    const word = /\b[a-z]{4,}\b/.exec(await passage.innerText())?.[0] ?? "";
    await pick(page, ".exam-passage", word);
    await expect(menu(page).getByRole("menuitem")).toHaveText(["Highlight", "Note"]);
    await page.waitForTimeout(700);
    await expect(page.locator("[data-marks-menu]").getByRole("button")).toHaveCount(0);
    await expect(card(page)).toBeHidden();
    expect([...lookedUp, ...google.asked]).toEqual([]);
    // The server refuses as well, so another tab does not help.
    await page.goto("/vocabulary/dictionary?q=reluctant");
    await expect(page.getByText(/paused while your mock exam is open/)).toBeVisible();
    await api(page, "POST", "words/translate", { text: "reluctant" }, 409);
    expect(google.asked).toEqual([]);
  } finally {
    await api(page, "POST", `exams/${e.id}/end`, {});
  }
  await page.context().close();
});

test("on a phone the card is a sheet at the bottom", async ({ browser }) => {
  const { page } = await learner(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await page.goto("/vocabulary/dictionary?q=reluctant");
  await expect(page.locator("ol")).toBeVisible();
  await press(page, "ol", "involved");
  await expect(card(page)).toBeVisible();
  await expect(card(page).locator('[lang="vi-x-mtfrom-en"]')).toHaveText(`${VIETNAMESE}: involved`);
  const box = await card(page).boundingBox();
  expect([Math.round(box?.x ?? -1), Math.round(box?.width ?? 0), Math.round((box?.y ?? 0) + (box?.height ?? 0))]).toEqual([0, 390, 844]);
  await expect(card(page).getByRole("link", { name: /Cambridge/ })).toBeInViewport({ ratio: 1 });
  await fits(page, "sheet");
  await accessible(page, "sheet");
  await page.getByRole("button", { name: "Close" }).tap();
  await expect(card(page)).toBeHidden();
  // In a passage the phone's own selection opens the sheet as well.
  const { words } = await reading(page);
  await press(page, ".exam-passage", words[0]);
  await expect(card(page)).toBeVisible();
  await page.context().close();
});

test("word pages and flashcards show it without selecting; the front of a card stays clean", async ({ browser }) => {
  const { page, google, lookedUp } = await learner(browser);
  const url = await WORD_PAGE(page, "policy");
  await page.goto(url);
  const block = page.getByRole("region", { name: "Vietnamese and simple meaning" });
  await expect(block.locator('[lang="vi-x-mtfrom-en"]')).toHaveText(`${VIETNAMESE}: entry`);
  await expect(block.getByRole("link", { name: /Cambridge/ })).toHaveAttribute("href", `${CAMBRIDGE}policy`);
  await accessible(page, "word page");
  const add = page.getByRole("button", { name: /to review deck/ });
  await expect(add.or(page.getByText(/In your deck/))).toBeVisible();
  if (await add.isVisible()) await add.click();
  await expect(page.getByText(/In your deck/)).toBeVisible();

  lookedUp.length = google.asked.length = 0;
  await page.goto("/vocabulary/review");
  await expect(page.getByRole("button", { name: /Show meaning/ })).toBeVisible();
  const front = page.getByRole("region", { name: "Flashcard" });
  await pick(page, '[aria-label="Flashcard"]', (await front.locator("p").first().innerText()).split(" ")[0]);
  await page.waitForTimeout(700);
  expect([...lookedUp, ...google.asked]).toEqual([]);
  await expect(card(page)).toBeHidden();
  await page.getByRole("button", { name: /Show meaning/ }).click();
  await expect(front.getByRole("region", { name: "Vietnamese and simple meaning" }).locator('[lang="vi-x-mtfrom-en"]')).toBeVisible();
  await page.context().close();
});

test("the dictionary search shows it for a whole known word only", async ({ browser }) => {
  const { page } = await learner(browser);
  await page.goto("/vocabulary/dictionary?q=policies");
  const block = page.getByRole("region", { name: "Vietnamese and simple meaning" });
  await expect(block.getByText("policy").first()).toBeVisible();
  await page.goto("/vocabulary/dictionary?q=disinclined%20to%20become%20involved");
  await expect(page.locator("ol > li").first()).toBeVisible();
  await expect(block).toHaveCount(0);
  await page.context().close();
});

test("a learner can switch the Vietnamese off", async ({ browser }) => {
  const { page, google } = await learner(browser);
  await page.goto("/settings");
  const section = page.getByRole("region", { name: "Word look-up" });
  const box = section.getByRole("checkbox", { name: "Show Vietnamese from Google Translate" });
  await expect(box).toBeChecked();
  await expect(section.getByText(/never the sentence/)).toBeVisible();
  await expect(section.getByText(/THIS SERVICE MAY CONTAIN TRANSLATIONS POWERED BY GOOGLE/)).toBeAttached();
  await accessible(page, "settings");
  try {
    await box.uncheck();
    await expect(section.getByText("Saved")).toBeVisible();
    google.asked.length = 0;
    await page.goto("/vocabulary/dictionary?q=reluctant");
    const block = page.getByRole("region", { name: "Vietnamese and simple meaning" });
    await expect(block.getByRole("link", { name: /Cambridge/ })).toBeVisible();
    await expect(block.getByText("Tiếng Việt")).toHaveCount(0);
    expect(google.asked).toEqual([]);
  } finally {
    await api(page, "PUT", "words/settings", { vietnamese: true });
  }
  await page.context().close();
});
