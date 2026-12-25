import { mkdirSync, readFileSync } from "node:fs";
import { type Browser, expect, type Page } from "@playwright/test";
import { knowsAtlas } from "../e2e/helpers";

export type Who = "learner" | "mobile" | "general" | "other" | "finisher" | "owner";
export const SHOTS = new URL(`../../../reports/${process.env.ATLAS_SHOTS ?? "phase8-shots"}/`, import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

export function account(who: Who): { email: string; password: string } {
  const lines = readFileSync(new URL(`../e2e/.auth/${process.env.ATLAS_LEARNERS ?? "p8-learners.json"}`, import.meta.url), "utf8").trim().split("\n");
  const found = lines.map((l) => JSON.parse(l)).find((l) => l.who === who);
  if (!found) throw new Error("Run scripts/phase8-preview.sh db first");
  return found;
}
export async function signIn(page: Page, who: Who) {
  const { email, password } = account(who);
  await knowsAtlas(page, email);
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).not.toHaveURL(/\/login/);
}
export async function api<T>(page: Page, method: "GET" | "POST" | "PUT", path: string, data?: unknown): Promise<T> {
  const r = await page.request.fetch(`/api/v1/${path}`, { method, headers: { origin: new URL(page.url()).origin }, data });
  expect(r.status(), `${method} ${path}: ${(await r.text()).slice(0, 200)}`).toBe(200);
  return (await r.json()) as T;
}
export const setUp = async (page: Page, body: Record<string, unknown>) => {
  const e = await api<{ id: string }>(page, "POST", "exams", { request: crypto.randomUUID(), ...body });
  await page.goto(`/exams/${e.id}`);
  return e.id;
};
export const start = (page: Page, skill: string) => page.getByRole("button", { name: `Start ${skill}` }).click();
export async function handIn(page: Page) {
  await page.getByRole("button", { name: "Hand in", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Hand in section" }).click();
}
/** Jump the once-only recording close to its end: 20 minutes of tone is not worth waiting for. */
export async function finishRecording(page: Page) {
  await page.getByRole("button", { name: /(Start|Continue) the recording/ }).click();
  await expect(page.getByText(/^Playing/)).toBeVisible();
  await page.evaluate(() => {
    const a = document.querySelector("audio") as HTMLAudioElement;
    a.currentTime = a.duration - 1.5;
  });
  await expect(page.getByText("The recording has finished.")).toBeVisible();
}
export const fresh = (browser: Browser, options = {}) => browser.newContext(options).then((c) => c.newPage());
