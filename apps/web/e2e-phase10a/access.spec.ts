import { expect, type Locator, type Page, test } from "@playwright/test";
import { api, open, signIn } from "./helpers";

/** Moves with Tab only, as someone without a mouse does. */
async function tabTo(page: Page, to: Locator, most = 60) {
  for (let i = 0; i < most; i++) {
    if (await to.evaluate((e) => e === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${to}`);
}
/** The focused control is drawn differently from the same control without focus. */
async function seen(to: Locator) {
  const [on, off] = await to.evaluate((e) => {
    const look = () => { const s = getComputedStyle(e); return `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor} ${s.boxShadow} ${s.borderColor}`; };
    const on = look();
    (e as HTMLElement).blur();
    const off = look();
    (e as HTMLElement).focus({ focusVisible: true } as FocusOptions);
    return [on, off];
  });
  expect(on).not.toBe(off);
}

test("the examiner and the tutor work with the keyboard alone", async ({ browser }) => {
  const page = await open(browser, { permissions: ["microphone"] });
  await signIn(page, "mobile");
  await page.goto("/speaking/examiner");
  const start = page.getByRole("button", { name: "Start the interview" });
  await expect(start).toBeVisible();
  await tabTo(page, start);
  await seen(start);
  await page.keyboard.press("Enter");
  const begin = page.getByRole("button", { name: "Begin Part 1" });
  await expect(begin).toBeVisible();
  await tabTo(page, begin);
  await page.keyboard.press("Enter");
  const next = page.getByRole("button", { name: "Next question" });
  await expect(next).toBeVisible();
  await tabTo(page, next);
  await seen(next);
  await page.keyboard.press("Enter");
  // The new question is where reading goes on, not the top of the page.
  await expect(page.getByText(/^Question 2 of/)).toBeVisible();
  await expect(page.locator("main :is(h1, h2):focus")).toHaveCount(1);
  const end = page.getByRole("button", { name: "End the interview here" });
  await tabTo(page, end);
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "End this interview?" });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(end).toBeFocused(); // back to where it was opened
  await page.keyboard.press("Enter");
  await tabTo(page, dialog.getByRole("button", { name: "End interview" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Interview finished" })).toBeVisible();

  await page.goto("/tutor");
  const box = page.getByLabel("Your question");
  await expect(box).toBeVisible();
  await tabTo(page, box);
  await page.keyboard.type("How do I plan an essay?");
  const ask = page.getByRole("button", { name: "Ask", exact: true });
  await tabTo(page, ask);
  await seen(ask);
  await page.keyboard.press("Enter");
  await expect(page.getByText("This is AI advice, not official IELTS advice.")).toBeVisible({ timeout: 40_000 });
  await page.context().close();
});

test("with reduced motion nothing keeps moving while recording", async ({ browser }) => {
  const moving = (page: Page) =>
    page.evaluate(() =>
      document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getComputedTiming().iterations === Infinity).map((a) => ((a.effect as KeyframeEffect).target as Element | null)?.className?.toString().slice(0, 80)),
    );
  const page = await open(browser, { permissions: ["microphone"], reducedMotion: "reduce" });
  await signIn(page, "mobile");
  const i = await api<{ id: string; revision: number }>(page, "POST", "speaking/interviews", { mode: "guided" });
  await api(page, "POST", `speaking/interviews/${i.id}/move`, { action: "begin", revision: i.revision });
  await page.goto(`/speaking/examiner/${i.id}`);
  await page.getByRole("button", { name: "Start recording" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  expect(await moving(page)).toEqual([]);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect((await moving(page)).length).toBeGreaterThan(0); // the check can see movement
  await api(page, "POST", `speaking/interviews/${i.id}/end`, {});
  await page.context().close();
});
