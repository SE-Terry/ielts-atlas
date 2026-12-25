import { expect, test } from "@playwright/test";
import { first } from "./helpers";

test("overview shows live catalogue counts that match the API", async ({ page }) => {
  const coverage = await (await page.request.get("/api/v1/catalog/coverage")).json();
  const aw2 = coverage.find((r: { area: string; unit: string }) => r.area === "Academic Writing Task 2" && r.unit === "canonical prompts");
  await page.goto("/");
  const drawer = page.getByRole("link", { name: /Academic Writing 2/ });
  await expect(drawer).toContainText(aw2.ready.toLocaleString("en-US"));
  expect(aw2.total).toBe(aw2.ready);
  await drawer.click();
  await expect(page).toHaveURL(/\/writing\?module=Academic&task=2/);
});

test("writing bank filters live in the URL and open a question", async ({ page }) => {
  await page.goto("/writing?module=General+Training&task=1");
  const rows = page.locator("main li");
  await expect(rows.first()).toContainText("General Training Writing Task 1");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Search question text").fill("letter");
  await expect(page).toHaveURL(/q=letter/);
  await rows.first().getByRole("link").first().click();
  await expect(page).toHaveURL(/\/writing\/[\w-]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("a writing task opens a Google search for sample answers", async ({ page }) => {
  type Row = { id: string; source: string };
  const essay = await first<Row>(page, "writing/questions?module=Academic&task=2&limit=5");
  await page.goto(`/writing/${essay.id}`);
  const link = page.getByRole("link", { name: "Find samples on Google (opens in a new tab)" });
  await expect(link).toHaveAttribute("href", /^https:\/\/www\.google\.com\/search\?q=IELTS\+Writing\+Task\+2\+sample\+answer\+\w/);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(page.getByText("Atlas has not checked these pages.")).toBeVisible();
  // Atlas drew this chart itself, so only samples for similar ones exist.
  const chart = await first<Row>(page, "writing/questions?module=Academic&task=1&visual=line&source=atlas-practice&limit=5");
  await page.goto(`/writing/${chart.id}`);
  const similar = page.getByRole("link", { name: /^Find similar samples on Google/ });
  await expect(similar).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 800 });
  expect(await similar.evaluate((e) => e.getBoundingClientRect().right - (e.closest("section")?.getBoundingClientRect().right ?? 0))).toBeLessThanOrEqual(0);
});

test("every listed question can be practised, even from an old link that asked for the others", async ({ page }) => {
  for (const [path, button] of [["/writing?ready=all", "Start practice"], ["/speaking?ready=all", /Practise/]] as const) {
    await page.goto(path);
    const rows = page.locator("main li").filter({ has: page.locator('a[href^="/writing/"],a[href^="/speaking/"]') });
    await expect(rows.first()).toBeVisible();
    await expect(page.getByText(/reference only/i)).toHaveCount(0);
    await rows.first().getByRole("link").first().click();
    await expect(page.getByRole("button", { name: button }).first()).toBeVisible();
  }
});

test("vocabulary search, entry and dictionary", async ({ page }) => {
  await page.goto("/vocabulary");
  await expect(page.getByRole("table")).toBeVisible();
  await page.getByLabel("Search words").fill("environment");
  await expect(page.getByRole("link", { name: "environment", exact: true }).first()).toBeVisible();
  await page.getByRole("link", { name: "environment", exact: true }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "environment" })).toBeVisible();
  await page.goto("/vocabulary/dictionary?q=pollution");
  await expect(page.locator("ol li").first()).toBeVisible();
});

test("library tabs show official resources and Vietnamese phrases", async ({ page }) => {
  await page.goto("/library");
  await expect(page.getByRole("link", { name: /band descriptors/i }).first()).toBeVisible();
  await page.getByRole("tab", { name: "Phrases" }).click();
  await expect(page.locator('[lang="vi"]').first()).toBeVisible();
});

test("an official PDF opens through the authenticated asset route", async ({ page }) => {
  const [resource] = await (await page.request.get("/api/v1/assessment/resources?limit=1")).json();
  await page.goto(`/library/resources/${resource.id}`);
  const open = page.getByRole("link", { name: /Open the PDF/ });
  await expect(open).toBeVisible();
  const res = await page.request.get((await open.getAttribute("href")) as string);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("application/pdf");
});

test("blocked assets are not delivered", async ({ request }) => {
  expect((await request.get("/api/v1/assets/not-a-real-asset/content")).status()).toBe(404);
});

test("unknown pages show the not-found screen", async ({ page }) => {
  await page.goto("/writing/does-not-exist");
  await expect(page.getByText("Question not found")).toBeVisible();
});
