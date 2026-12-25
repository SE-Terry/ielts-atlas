/** Sign-up with the owner's approval in both sites: ask, wait, be approved or declined, get in. Synthetic people only. */
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { account, fresh, SHOTS } from "./helpers";

const ADMIN = "http://127.0.0.1:3672";
const clean = async (page: Page) => expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
const narrow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const person = (name: string) => ({ name, email: `ask-${crypto.randomUUID().slice(0, 8)}@atlas.invalid`, password: `made-up ${crypto.randomUUID().slice(0, 12)}` });
type Person = ReturnType<typeof person>;

async function ask(page: Page, p: Person) {
  await page.goto("/login");
  await page.getByRole("link", { name: "Create an account" }).click();
  await page.getByLabel("Display name").fill(p.name);
  await page.getByLabel("Email").fill(p.email);
  await page.getByLabel("Password", { exact: true }).fill(p.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Waiting for approval" })).toBeFocused();
}
async function signIn(page: Page, p: Pick<Person, "email" | "password">, origin = "") {
  await page.goto(`${origin}/login`);
  await page.getByLabel("Email").fill(p.email);
  await page.getByLabel("Password").fill(p.password);
  await page.getByRole("button", { name: /sign in/i }).click();
}

test.describe.configure({ mode: "serial" });
// Requests an earlier run left behind would be counted too.
test.beforeAll(async ({ browser }) => {
  const portal = await fresh(browser);
  await signIn(portal, account("owner"), ADMIN);
  await expect(portal.getByRole("heading", { name: "Overview" })).toBeVisible();
  for (const { id } of await (await portal.request.get(`${ADMIN}/api/admin/users?status=pending`)).json())
    expect((await portal.request.post(`${ADMIN}/api/admin/users/${id}/decline`, { headers: { origin: ADMIN, "x-atlas-admin": "1" }, data: {} })).status()).toBe(200);
  await portal.context().close();
});

for (const [size, viewport] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 360, height: 740 }]] as const)
  for (const colorScheme of ["light", "dark"] as const)
    test(`${size}, ${colorScheme}: the form says what is wrong beside each field, and holds the size`, async ({ browser }) => {
      const page = await fresh(browser, { viewport, colorScheme });
      await page.goto("/signup");
      await expect(page).toHaveTitle(/Create an account/);
      await clean(page);
      await narrow(page);
      await page.screenshot({ path: `${SHOTS}signup-${size}-${colorScheme}.png`, fullPage: true });
      await page.getByRole("button", { name: "Create account" }).click();
      await expect(page.getByLabel("Display name")).toBeFocused();
      await expect(page.getByLabel("Display name")).toHaveAccessibleDescription("Enter the name you want to be called.");
      await expect(page.getByLabel("Email")).toHaveAccessibleDescription(/for example name@example.com/);
      await expect(page.getByLabel("Password", { exact: true })).toHaveAccessibleDescription("Use at least 10 characters.");
      await clean(page);
      await page.screenshot({ path: `${SHOTS}signup-wrong-${size}-${colorScheme}.png`, fullPage: true });
      await page.goto("/login");
      await clean(page);
      await narrow(page);
      await page.screenshot({ path: `${SHOTS}login-${size}-${colorScheme}.png`, fullPage: true });
      await page.context().close();
    });

test("from the request to the first page: the owner approves one person and declines another", async ({ browser }) => {
  const yes = person("Ana Approved"), no = person("Nils Declined");
  const learner = await fresh(browser, { viewport: { width: 390, height: 844 } }), other = await fresh(browser);
  await ask(learner, yes);
  expect(new URL(learner.url()).search).toBe("");
  await clean(learner);
  await narrow(learner);
  await learner.screenshot({ path: `${SHOTS}signup-sent.png`, fullPage: true });
  await learner.getByRole("link", { name: "Go to sign in" }).click();
  await signIn(learner, yes);
  await expect(learner.getByRole("alert").filter({ hasText: "Waiting for approval" })).toContainText("as soon as the owner has approved it");
  await clean(learner);
  await learner.screenshot({ path: `${SHOTS}login-waiting.png`, fullPage: true });
  await learner.goto("/vocabulary");
  await expect(learner).toHaveURL(/\/login/);
  await ask(other, no);

  const portal = await fresh(browser);
  await signIn(portal, account("owner"), ADMIN);
  await expect(portal.getByRole("link", { name: "2 people are waiting for your approval" })).toBeVisible();
  await expect(portal.getByRole("link", { name: /^Users\s*2 waiting for approval$/ })).toBeVisible();
  await portal.screenshot({ path: `${SHOTS}admin-overview.png` });
  await portal.getByRole("link", { name: "2 people are waiting for your approval" }).click();
  await expect(portal.getByRole("heading", { name: "Waiting for approval (2)" })).toBeVisible();
  await expect(portal.getByRole("table", { name: "Accounts" })).not.toContainText(yes.email);
  await clean(portal);
  await portal.screenshot({ path: `${SHOTS}admin-requests.png` });
  await portal.setViewportSize({ width: 360, height: 740 });
  await narrow(portal);
  await portal.screenshot({ path: `${SHOTS}admin-requests-phone.png` });
  await portal.setViewportSize({ width: 1440, height: 900 });

  await portal.getByRole("button", { name: "Decline Nils Declined" }).click();
  await clean(portal);
  await portal.screenshot({ path: `${SHOTS}admin-decline.png` });
  await portal.getByRole("dialog").getByRole("button", { name: "Decline" }).click();
  await expect(portal.getByRole("status").filter({ hasText: "The request of Nils Declined was declined and removed." })).toBeFocused();
  await portal.getByRole("button", { name: "Approve Ana Approved" }).click();
  await expect(portal.getByText("Ana Approved can sign in now. Atlas sends no email, so let them know.")).toBeVisible();
  await expect(portal.getByRole("heading", { name: /Waiting for approval/ })).toHaveCount(0);
  await expect(portal.getByRole("table", { name: "Accounts" })).toContainText(yes.email);
  await expect(portal.getByRole("link", { name: "Users", exact: true })).toBeVisible();

  await signIn(learner, yes);
  await expect(learner).toHaveURL(/127\.0\.0\.1:3670\/$/);
  await expect(learner.getByRole("heading", { level: 1 })).toBeVisible();
  // A new learner is shown where to begin, and can skip it.
  await expect(learner.getByRole("dialog", { name: "Welcome. This is your page" })).toBeVisible();
  await learner.getByRole("button", { name: "Skip" }).click();
  await expect(learner.getByRole("dialog")).toHaveCount(0);
  await signIn(other, no);
  await expect(other.getByText("That email and password do not match an account.")).toBeVisible();
  for (const p of [learner, other, portal]) await p.context().close();
});

test("the page of one request offers the answer, not the tools for an account", async ({ browser }) => {
  const p = person("Rosa Waiting"), page = await fresh(browser), portal = await fresh(browser);
  await ask(page, p);
  await signIn(portal, account("owner"), ADMIN);
  await expect(portal.getByRole("heading", { name: "Overview" })).toBeVisible();
  const [{ id }] = await (await portal.request.get(`${ADMIN}/api/admin/users?status=pending`)).json();
  await portal.goto(`${ADMIN}/users/${id}`);
  await expect(portal.getByText("They cannot sign in until you approve it.")).toBeVisible();
  for (const name of ["Reset password", "Restore access", "Delete permanently…"]) await expect(portal.getByRole("button", { name })).toHaveCount(0);
  await clean(portal);
  await portal.screenshot({ path: `${SHOTS}admin-request.png` });
  await portal.getByRole("button", { name: "Approve Rosa Waiting" }).click();
  await expect(portal.getByRole("button", { name: "Disable or archive" })).toBeVisible();
  await page.context().close();
  await portal.context().close();
});

test("no connection, and a request sent twice: a plain message, and one account", async ({ browser }) => {
  const p = person("Omar Offline"), page = await fresh(browser);
  await page.goto("/signup");
  await page.getByLabel("Display name").fill(p.name);
  await page.getByLabel("Email").fill(p.email);
  await page.getByLabel("Password", { exact: true }).fill(p.password);
  await page.getByLabel("Show password").check();
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "text");
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("The study server could not be reached.")).toBeVisible();
  await page.context().setOffline(false);
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue(p.password);
  let sent = 0;
  page.on("request", (r) => { if (r.url().endsWith("/sign-up/request")) sent++; });
  await page.getByRole("button", { name: "Create account" }).dblclick();
  await expect(page.getByRole("heading", { name: "Waiting for approval" })).toBeVisible();
  expect(sent).toBe(1);
  await ask(page, p); // the same answer the second time
  await page.context().close();
});
