/**
 * How fast screens are, in the production build, on a slow computer (processor slowed four times) and a phone network.
 *   node --import tsx ui-audit/speed.mts name=http://127.0.0.1:3720 [other=http://127.0.0.1:3724]   isolated preview only
 * Sites are visited in turn, so that a busy computer slows all of them. Prints the median of RUNS (5) visits; ONLY=/a,/b limits the screens.
 */
import { knowsAtlas } from "../e2e/helpers.ts";
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const sites = process.argv.slice(2).map((a) => a.split("=") as [string, string]);
for (const [, url] of sites) if (!/^http:\/\/127\.0\.0\.1:37\d\d$/.test(url)) throw new Error("Isolated preview only");
const RUNS = Number(process.env.RUNS ?? 5);
const ROUTES = ["/login", "/", "/writing", "/reading", "/listening", "/vocabulary", "/learning", "/tutor", "/exams", "/library"].filter((r) => !process.env.ONLY || process.env.ONLY.split(",").includes(r));
const me = readFileSync(new URL("../e2e/.auth/p10a-learners.json", import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l)).find((x) => x.who === "learner");
const browser = await chromium.launch();
type Shot = { fcp: number; lcp: number; cls: number; block: number; js: number; all: number; requests: number };
const all: Record<string, Shot[]> = {};
const states: Record<string, Awaited<ReturnType<Awaited<ReturnType<typeof browser.newContext>>["storageState"]>>> = {};
for (const [name, url] of sites) {
  const c = await browser.newContext({ baseURL: url }), p = await c.newPage();
  await knowsAtlas(p, me.email);
  await p.goto("/login", { waitUntil: "networkidle" });
  await p.getByLabel("Email").fill(me.email);
  await p.getByLabel("Password").fill(me.password);
  await p.getByRole("button", { name: /sign in/i }).click();
  await p.waitForURL((u) => !u.pathname.startsWith("/login"));
  states[name] = await c.storageState();
  await c.close();
}
for (let run = 0; run < RUNS; run++)
  for (const route of ROUTES)
    for (const [name, url] of run % 2 ? [...sites].reverse() : sites) {
      const c = await browser.newContext({ baseURL: url, viewport: { width: 390, height: 844 }, storageState: route === "/login" ? undefined : states[name] });
      const p = await c.newPage(), s = await c.newCDPSession(p);
      await s.send("Network.enable");
      await s.send("Network.emulateNetworkConditions", { offline: false, latency: 80, downloadThroughput: 1_250_000, uploadThroughput: 500_000 });
      await s.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      const kind = new Map<string, string>(); let js = 0, total = 0, requests = 0;
      s.on("Network.responseReceived", (e) => { kind.set(e.requestId, e.type); requests++; });
      s.on("Network.loadingFinished", (e) => { total += e.encodedDataLength; if (kind.get(e.requestId) === "Script") js += e.encodedDataLength; });
      await p.addInitScript(() => {
        const w = window as unknown as { m: { lcp: number; cls: number; block: number } }; w.m = { lcp: 0, cls: 0, block: 0 };
        new PerformanceObserver((l) => { for (const e of l.getEntries()) w.m.lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
        new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.m.cls += e.value; }).observe({ type: "layout-shift", buffered: true });
        new PerformanceObserver((l) => { for (const e of l.getEntries()) w.m.block += Math.max(0, e.duration - 50); }).observe({ type: "longtask", buffered: true });
      });
      await p.goto(route, { waitUntil: "networkidle" });
      await p.waitForTimeout(300);
      const m = await p.evaluate(() => ({ ...(window as unknown as { m: { lcp: number; cls: number; block: number } }).m, fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0 }));
      const key = `${route} ${name}`;
      all[key] ??= [];
      all[key].push({ ...m, js: js / 1024, all: total / 1024, requests });
      await c.close();
    }
await browser.close();
const mid = (l: number[]) => l.sort((a, b) => a - b)[Math.floor(l.length / 2)];
console.log("screen | site | first text ms | main content ms | blocked ms | layout shift | script KB | all KB | requests");
for (const [k, v] of Object.entries(all)) console.log([k.replace(" ", " | "), ...(["fcp", "lcp", "block"] as const).map((x) => Math.round(mid(v.map((s) => s[x])))), mid(v.map((s) => s.cls)).toFixed(3), ...(["js", "all", "requests"] as const).map((x) => Math.round(mid(v.map((s) => s[x]))))].join(" | "));
