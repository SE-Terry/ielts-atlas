// Run only against the isolated local stack. Never reuse a deployed learner account.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
const origin = new URL(process.env.DATABASE_URL).pathname === "/atlas_integration_e2e" ? "http://127.0.0.1:3632" : "http://127.0.0.1:3612";
const db = new URL(process.env.DATABASE_URL);
assert.equal(db.host, "127.0.0.1:55461");
assert.ok(["/atlas_integration_e2e", "/atlas_workbook_e2e"].includes(db.pathname));
assert.equal(process.env.AUTH_BASE_URL, origin);
assert.equal(process.env.AI_ENABLED, "false");
const dir = "reports/screens-6a1";
mkdirSync(dir, { recursive: true });
process.env.ALLOW_SIGNUP = "true";
const { auth, pool } = await import("../../packages/database/index.ts");
const browser = await chromium.launch();
const results = [];
try {
  for (const mobile of [true, false]) {
    const mode = mobile ? "mobile" : "desktop";
    const context = await browser.newContext({
      baseURL: origin,
      colorScheme: mobile ? "dark" : "light",
      reducedMotion: "reduce",
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    });
    const email = `${crypto.randomUUID()}@workbook.test`,
      password = crypto.randomUUID();
    await auth.api.signUpEmail({ body: { email, password, name: "Atlas Reader" } });
    const p = await context.newPage();
    p.setDefaultTimeout(10000);
    const login = await p.request.post("/api/auth/sign-in/email", {
      headers: { origin },
      data: { email, password },
    });
    assert.equal(login.status(), 200);
    const button = (name) => p.getByRole("button", { name, exact: true });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("response", (r) => {
      if (r.status() >= 400) console.log("HTTP", r.status(), r.url());
    });
    async function shot(name) {
      await p.evaluate(() => document.fonts.ready);
      await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await p.waitForTimeout(170);
      await p.screenshot({ path: `${dir}/${mode}-${name}.png`, fullPage: true });
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      const { violations } = await new AxeBuilder({ page: p })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      results.push({
        mode,
        name,
        overflow,
        errors: [...errors],
        violations: violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])]),
      });
      console.log(
        mode,
        name,
        overflow,
        violations.map((v) => v.id),
      );
      writeFileSync("reports/workbook-axe-6a1.json", JSON.stringify(results, null, 2));
    }
    await p.goto("/textbooks");
    await p.getByText("Foundation", { exact: true }).waitFor();
    await shot("textbooks");
    await p.locator('main a[href="/textbooks/mindset-1"]').click();
    await p.locator("#unit").fill("Unit 2");
    await p.locator("#ownPage").fill("19");
    await button("Save progress").click();
    await p.getByText("Study log saved").waitFor();
    await p.reload();
    await expect(p.locator("#unit")).toHaveValue("Unit 2");
    await shot("companion");
    await p.goto("/textbooks/field-guide/reader");
    await button("Next").click();
    await expect(p.getByLabel("Go to page")).toHaveValue("2");
    await button("Bookmark").click();
    await button("Bookmarked").waitFor();
    await p.reload();
    await button("Bookmarked").waitFor();
    await p.waitForFunction(() => document.querySelector("main img")?.naturalWidth > 0);
    await shot("reader");
    await button("Read as text").click();
    await p.locator("main div.whitespace-pre-wrap").first().waitFor();
    await expect(p.locator("main div.whitespace-pre-wrap")).toContainText("bookshop");
    await shot("reader-text");
    await p.goto("/courses");
    await p.locator('main a[href*="/courses/foundation"]').first().waitFor();
    await shot("courses");
    await p.locator('main a[href*="/courses/foundation"]').first().click();
    await button("Enroll").waitFor();
    await shot("path");
    await button("Enroll").click();
    await p.locator("#answer").fill("card");
    await p.locator("#note").fill("Check the document in the notice.");
    await p.getByText("Note saved", { exact: true }).waitFor();
    await p.reload();
    await expect(p.locator("#answer")).toHaveValue("card");
    await expect(p.locator("#note")).toHaveValue("Check the document in the notice.");
    await shot("reading");
    await button("Check answer").click();
    await button("Try again").waitFor();
    await shot("feedback");
    const workbook = p.url();
    await p.goto("/workbook/review");
    await p.locator("main details summary").first().click();
    await p.getByText("card", { exact: false }).first().waitFor();
    await shot("review");
    await p.goto(workbook);
    await button("Try again").click();
    await p.locator("#answer").fill("passport");
    await button("Check answer").click();
    await button("Try again").waitFor();
    for (const name of ["listening", "grammar", "vocabulary", "speaking", "writing"]) {
      const title = await p.locator("article h2").innerText();
      await button("Next activity").click();
      await expect(p.locator("article h2")).not.toHaveText(title);
      if (name === "listening")
        await p.waitForFunction(() => document.querySelector("audio")?.readyState >= 1);
      await shot(name);
    }
    await button("Pause course").click();
    await button("Resume course").click();
    await p.locator("article").waitFor();
    await p.goto("/workbook/history");
    await p.locator("#search").fill("notice");
    await shot("notes");
    await p.goto("/progress");
    await p.getByText("First steps in English", { exact: false }).first().waitFor();
    await shot("progress");
    await p.goto("/");
    await p.getByText("Continue workbook", { exact: true }).first().waitFor();
    await shot("dashboard");
    await context.close();
  }
  assert.deepEqual(
    results.filter((r) => r.errors.length || r.violations.length || r.overflow > 0),
    [],
  );
} finally {
  await browser.close();
  await pool.end();
}
