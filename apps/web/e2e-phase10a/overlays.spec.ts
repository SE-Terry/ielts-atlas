import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { account, api, open, signIn } from "./helpers";

/** Every kind of layer over the page: opened with the keyboard, read by axe while open, closed with Escape, focus back where it was. */
const selector = (box: Locator) => box.evaluate((b) => { b.setAttribute("data-layer", ""); return "[data-layer]"; });
const TOP = "dialog[open], [popover]:popover-open";
async function layer(page: Page, trigger: Locator, name: string) {
  await expect(trigger, name).toBeVisible();
  await trigger.focus();
  await page.keyboard.press("Enter");
  const id = await trigger.getAttribute("aria-controls");
  const box = id ? page.locator(`[id="${id}"]`) : page.locator(TOP).last();
  await expect(box, `${name} opens`).toBeVisible();
  if (await box.evaluate((b) => b.tagName === "DIALOG")) {
    expect(await box.evaluate((b) => b.contains(document.activeElement)), `${name}: focus is inside`).toBe(true);
    // Around once: the page behind a dialog is never reached.
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press("Tab");
      expect(await box.evaluate((b) => b.contains(document.activeElement) || document.activeElement === document.body), `${name}: focus stays inside`).toBe(true);
    }
  }
  const view = await box.evaluate((b) => { const r = b.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1; });
  expect(view, `${name} is inside the window`).toBe(true);
  // An open menu may lie over the page; only a dialog makes the rest unreachable, so axe reads the layer itself.
  const r = await new AxeBuilder({ page }).include(await selector(box)).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${name}: ${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  await box.evaluate((b) => b.removeAttribute("data-layer"));
  await page.keyboard.press("Escape");
  await expect(box, `${name} closes`).toBeHidden();
  await expect(trigger, `${name}: focus returns`).toBeFocused();
}
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name }).first();

test("menus of the site, on a computer and on a phone", async ({ browser }) => {
  const page = await open(browser);
  await signIn(page, "learner");
  await page.goto("/writing", { waitUntil: "networkidle" });
  for (const name of ["Resources", "You", /^Account:/]) await layer(page, page.getByRole("banner").getByRole("button", { name }), String(name));
  await page.setViewportSize({ width: 375, height: 667 });
  await layer(page, button(page, "Open menu"), "menu drawer");
});

for (const size of [{ width: 1440, height: 900 }, { width: 375, height: 667 }])
  test(`tools of the test screen at ${size.width}`, async ({ browser }) => {
    const page = await open(browser, { viewport: size });
    await signIn(page, "speaker");
    const [s] = (await api<{ id: string; ready: boolean }[]>(page, "GET", "reading/passages?limit=100")).filter((x) => x.ready);
    const { id } = await api<{ id: string }>(page, "POST", "practice", { skill: "reading", selection: [{ id: s.id }] });
    await page.goto(`/practice/${id}`, { waitUntil: "networkidle" });
    for (const name of [/^Settings/, "Help", /^Notes/]) await layer(page, button(page, name), `${name}`);
    const field = page.getByRole("region", { name: "Questions" }).locator("input, select").first();
    if (size.width < 1000) await page.getByRole("tab", { name: /Questions/ }).click();
    if ((await field.getAttribute("type")) === "radio") await field.check({ force: true });
    else if (await field.evaluate((f) => f.tagName === "SELECT")) await field.selectOption({ index: 1 });
    else await field.fill("test");
    await layer(page, button(page, "Submit answers"), "hand-in question");
  });

test("dialogs of the portal", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await open(browser, { baseURL: "http://127.0.0.1:3722" });
  const { email, password } = account("owner");
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).not.toHaveURL(/login/);
  for (const [path, name] of [["/courses", "New course"], ["/courses/foundation", "Duplicate"], ["/courses/foundation", "Preview"], ["/textbooks", "New textbook"], ["/textbooks/mindset-1", "Edit"], ["/questions/writing", /^New writing/i]] as const) {
    await page.goto(path, { waitUntil: "networkidle" });
    await layer(page, button(page, name), `${path} ${name}`);
  }
  await page.goto("/questions/writing", { waitUntil: "networkidle" });
  await layer(page, page.getByRole("table").getByRole("button").first(), "edit a question");
  await page.goto("/exams", { waitUntil: "networkidle" });
  await page.getByLabel("Kind", { exact: true }).selectOption("speaking_scenario");
  await layer(page, button(page, "New scenario"), "new scenario");
  await page.goto("/users", { waitUntil: "networkidle" });
  await page.getByRole("table").getByRole("link").filter({ hasText: "Synthetic Fresh" }).first().click();
  for (const name of ["Reset password", /^Disable/]) await layer(page, button(page, name), `user ${name}`);
  await page.setViewportSize({ width: 375, height: 667 });
  await layer(page, button(page, "Open menu"), "portal drawer");
});
