// Renders each hand-authored SVG in this folder to a 2x PNG with headless Chromium (Playwright).
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
const b = await chromium.launch();
const page = await b.newPage({ viewport: { width: 640, height: 480 }, deviceScaleFactor: 2 });
for (const name of process.argv.slice(2)) {
  const svg = readFileSync(new URL(`./${name}.svg`, import.meta.url), "utf8");
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
  await page.locator("svg").screenshot({ path: new URL(`./${name}.png`, import.meta.url).pathname, omitBackground: true });
}
await b.close();
