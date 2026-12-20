// Run from apps/web with node design/social/render.mjs
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const path = (name) => fileURLToPath(new URL(name, import.meta.url));
const previews = "../../../../reports/social/";
await mkdir(path(previews), { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.goto(new URL("card.html", import.meta.url).href);
  await page.evaluate(() => document.fonts.ready);
  for (const id of ["flight", "folio", "ivory"]) {
    await page.evaluate(async (id) => {
      document.body.id = id;
      document.body.getBoundingClientRect();
      await document.fonts.ready;
    }, id);
    await page.screenshot({ path: path(`${previews + id}.png`) });
  }
  await page.evaluate(() => { document.body.id = "flight"; });
  await page.screenshot({ path: path("../../public/og-image.jpg"), quality: 93 });
  await page.setViewportSize({ width: 180, height: 180 });
  await page.goto(new URL("../../app/icon.svg", import.meta.url).href);
  await page.evaluate(() => document.querySelector("rect").removeAttribute("rx"));
  await page.screenshot({ path: path("../../public/apple-touch-icon.png") });
} finally {
  await browser.close();
}
