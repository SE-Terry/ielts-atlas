import { expect, test } from "@playwright/test";
import { accessible, api, fits, open, SHOTS, signIn } from "./helpers";

/** Every new screen in light and dark, desktop, tablet and phone: no sideways scroll, no axe violation, a picture for review. */
for (const [name, options] of [
  ["desktop-light", { viewport: { width: 1440, height: 900 }, colorScheme: "light" }],
  ["desktop-dark", { viewport: { width: 1440, height: 900 }, colorScheme: "dark" }],
  ["tablet-light", { viewport: { width: 820, height: 1180 }, hasTouch: true, colorScheme: "light" }],
  ["tablet-dark", { viewport: { width: 1180, height: 820 }, hasTouch: true, colorScheme: "dark" }],
  ["phone-light", { viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: "light", reducedMotion: "reduce" }],
  ["phone-dark", { viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: "dark", reducedMotion: "reduce" }],
] as const)
  test(`screens: ${name}`, async ({ browser }) => {
    test.setTimeout(100_000);
    const page = await open(browser, options);
    await signIn(page, "owner");
    const look = async (what: string) => {
      await page.waitForLoadState("networkidle");
      await fits(page, `${name} ${what}`);
      await accessible(page, `${name} ${what}`);
      await page.screenshot({ path: `${SHOTS}${what}-${name}.png`, fullPage: true });
    };
    await page.goto("/tutor");
    await expect(page.getByLabel("Your question")).toBeVisible();
    await look("tutor-new");
    const c = await api<{ id: string }>(page, "POST", "tutor/messages", { message: `How can I link my ideas better? (${name})`, requestId: crypto.randomUUID() });
    await page.goto(`/tutor?c=${c.id}`);
    await expect(page.getByText("This is AI advice, not official IELTS advice.")).toBeVisible({ timeout: 40_000 });
    await look("tutor-answer");
    await page.goto("/speaking");
    await expect(page.getByRole("link", { name: "Open the examiner" })).toBeVisible();
    await look("speaking");
    await page.goto("/speaking/examiner");
    await expect(page.getByRole("button", { name: "Start the interview" })).toBeVisible();
    await look("examiner-lobby");
    let i = await api<{ id: string; revision: number }>(page, "POST", "speaking/interviews", { mode: "guided" });
    const move = async (action: string) => { i = await api(page, "POST", `speaking/interviews/${i.id}/move`, { action, revision: i.revision }); };
    await move("begin");
    await page.goto(`/speaking/examiner/${i.id}`);
    await expect(page.getByRole("button", { name: "Start recording" })).toBeVisible();
    await look("examiner-question");
    // Every control on the phone is large enough to touch.
    if (name.startsWith("phone")) {
      const small = await page.locator("main button:visible, main summary:visible, header button:visible, header a:visible").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => e.textContent));
      expect(small).toEqual([]);
    }
    await move("skip_part");
    await move("begin");
    await page.reload();
    await expect(page.getByRole("heading", { name: "Time to prepare", exact: true })).toBeVisible();
    await look("examiner-prepare");
    await api(page, "POST", `speaking/interviews/${i.id}/end`, {});
    await page.goto("/");
    // No evidence yet: Overview keeps its single suggestion instead of adding a second, different one.
    await expect(page.getByRole("heading", { name: "A good next step" })).toHaveCount(0);
    await look("overview");
    await page.context().close();
  });
