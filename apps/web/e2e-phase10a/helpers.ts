import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { type Browser, type BrowserContextOptions, expect, type Page } from "@playwright/test";
import { knowsAtlas } from "../e2e/helpers";

export type Who = "learner" | "fresh" | "sitter" | "speaker" | "mobile" | "owner";
export const SHOTS = new URL("../../../reports/phase10a-shots/", import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

export function account(who: Who): { email: string; password: string } {
  const lines = readFileSync(new URL("../e2e/.auth/p10a-learners.json", import.meta.url), "utf8").trim().split("\n");
  const found = lines.map((l) => JSON.parse(l)).find((l) => l.who === who);
  if (!found) throw new Error("Run scripts/phase10a-preview.sh db first");
  return found;
}
/** Signs in once for each learner and keeps the session (mode 600, ignored by Git): the sign-in limit stays as it is. */
export async function signIn(page: Page, who: Who) {
  const { email, password } = account(who);
  await knowsAtlas(page, email);
  const kept = new URL(`../e2e/.auth/p10a-session-${who}.json`, import.meta.url);
  try {
    const s = JSON.parse(readFileSync(kept, "utf8"));
    if (s.password === password) {
      await page.context().addCookies(s.cookies);
      await page.goto("/history");
      if (!page.url().includes("/login")) return;
    }
  } catch {}
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).not.toHaveURL(/\/login/);
  writeFileSync(kept, JSON.stringify({ password, cookies: await page.context().cookies() }), { mode: 0o600 });
}
export async function api<T>(page: Page, method: "GET" | "POST" | "PUT", path: string, data?: unknown, status = 200): Promise<T> {
  const r = await page.request.fetch(`/api/v1/${path}`, { method, headers: { origin: "http://127.0.0.1:3720" }, data });
  expect(r.status(), `${method} ${path}: ${(await r.text()).slice(0, 200)}`).toBe(status);
  return (await r.json()) as T;
}
export const open = (browser: Browser, options: BrowserContextOptions = {}) => browser.newContext(options).then((c) => c.newPage());
export async function accessible(page: Page, where: string) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${where}: ${v.id}: ${v.nodes[0]?.target} ${v.nodes[0]?.failureSummary?.slice(0, 160)}`)).toEqual([]);
}
export async function fits(page: Page, where: string) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, `${where} scrolls sideways`).toBeLessThanOrEqual(0);
}
/** A device voice for the test browser, which has none: records what is said and finishes after a moment. */
export const deviceVoice = (page: Page, voices: { lang: string; localService: boolean; name: string }[], ms = 350) =>
  page.addInitScript(
    ({ voices, ms }) => {
      const said: string[] = [];
      let timer: ReturnType<typeof setTimeout> | undefined;
      const synth = {
        paused: false, speaking: false, pending: false,
        getVoices: () => voices,
        speak(u: { text: string; voice: { name: string }; onend?: () => void }) {
          said.push(`${u.voice.name}: ${u.text}`);
          timer = setTimeout(() => u.onend?.(), ms);
        },
        cancel: () => clearTimeout(timer),
        pause() { this.paused = true; clearTimeout(timer); },
        resume() { this.paused = false; },
        addEventListener() {}, removeEventListener() {},
      };
      Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
      Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class { constructor(public text: string) {} }, configurable: true });
      (window as unknown as { said: string[] }).said = said;
    },
    { voices, ms },
  );
export const spoken = (page: Page) => page.evaluate(() => (window as unknown as { said: string[] }).said);
