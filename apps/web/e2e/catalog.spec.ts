import AxeBuilder from "@axe-core/playwright";
import { type Locator, expect, test } from "@playwright/test";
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
  await expect(page.getByText(/^Page 1 of \d+$/)).toBeVisible();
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

test("library: a long document is one sheet to scroll, and a quick look at its end asks only for the pages there", async ({ page }) => {
  const get = async <T,>(path: string) => (await (await page.request.get(`/api/v1/${path}`)).json()) as T;
  const files = await get<{ id: string; asset: string }[]>("supplements?limit=100");
  const long = (await Promise.all(files.map(async (f) => ({ ...f, pages: (await get<{ pages?: number[] }>(`assets/${f.asset}`)).pages?.length ?? 0 })))).sort((a, b) => b.pages - a.pages)[0];
  expect(long.pages).toBeGreaterThan(9);
  const asked = new Set<string>();
  page.on("request", (r) => /\/content\?page=/.test(r.url()) && asked.add(r.url()));
  await page.goto(`/library/documents/${long.id}`);
  const sheet = page.locator("section:has(> div > [data-page])");
  const drawn = (which: "first" | "last") => sheet.locator("[data-page]")[which]().locator("img").evaluate((i: HTMLImageElement) => i.naturalWidth);
  await expect(page.getByText(`Page 1 of ${long.pages}`)).toBeVisible();
  await expect.poll(() => drawn("first"), { timeout: 20_000 }).toBeGreaterThan(100);

  // Each page is drawn by the server: those that only rush by must not be.
  await sheet.evaluate(async (e) => {
    for (let i = 1; i <= 30; i++) {
      e.scrollTop = ((e.scrollHeight - e.clientHeight) * i) / 30;
      await new Promise((r) => setTimeout(r, 30));
    }
  });
  await expect(page.getByText(`Page ${long.pages} of ${long.pages}`)).toBeVisible();
  await expect.poll(() => drawn("last"), { timeout: 20_000 }).toBeGreaterThan(100);
  expect(asked.size).toBeLessThanOrEqual(5);

  for (const [width, height] of [[1440, 900], [820, 1180], [390, 844], [740, 360], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await expect(height < 480 ? page.getByRole("button", { name: `Open the ${long.pages} pages` }) : sheet).toBeVisible();
    if (height >= 480) {
      const edge = async (l: Locator) => l.evaluate((e) => e.getBoundingClientRect().right);
      expect(await edge(page.getByRole("button", { name: "Full screen" })), `${width}×${height} full screen button is cut off`).toBeLessThanOrEqual(await edge(sheet));
    }
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `${width}×${height} scrolls sideways`).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${width}×${height} ${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(`library-${width}.png`) });
  }
});

test("library: a sample script shows its own pages in the same sheet", async ({ page }) => {
  type Script = { id: string; page: number; end_page: number };
  const script = await first<Script>(page, "assessment/exemplars?limit=100", (all) => all.find((s) => s.end_page > s.page) ?? all[0]);
  await page.goto(`/library/scripts/${script.id}`);
  const sheet = page.getByRole("region", { name: "Sample script" });
  await expect(sheet.locator("[data-page]")).toHaveCount(script.end_page - script.page + 1);
  await expect.poll(() => sheet.locator("img").first().evaluate((i: HTMLImageElement) => i.naturalWidth), { timeout: 20_000 }).toBeGreaterThan(100);
  await page.getByRole("button", { name: "Full screen" }).click();
  await expect(page.getByRole("dialog", { name: "Sample script" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Sample script" })).toHaveCount(0);
});
