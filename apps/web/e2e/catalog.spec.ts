import { expect, test } from "@playwright/test";

test("overview shows live catalogue counts that match the API", async ({ page }) => {
  const coverage = await (await page.request.get("/api/v1/catalog/coverage")).json();
  const aw2 = coverage.find((r: { area: string; unit: string }) => r.area === "Academic Writing Task 2" && r.unit === "canonical prompts");
  await page.goto("/");
  const drawer = page.getByRole("link", { name: /Academic Writing 2/ });
  await expect(drawer).toContainText(aw2.ready.toLocaleString("en-US"));
  await expect(drawer).toContainText(`ready of ${aw2.total.toLocaleString("en-US")}`);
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

test("reference-only prompts are labelled and not offered for practice", async ({ page }) => {
  const res = await page.request.get("/api/v1/writing/questions?ready=false&limit=1");
  const [prompt] = await res.json();
  test.skip(!prompt, "every prompt is ready in this import");
  await page.goto(`/writing/${prompt.id}`);
  await expect(page.getByText("Not offered for practice")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start practice" })).toHaveCount(0);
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
