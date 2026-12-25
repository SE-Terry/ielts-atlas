import { readFileSync } from "node:fs";
import { type Page, expect } from "@playwright/test";
import { markKey } from "../lib/walkthrough/marks";

/** The designated test learner. Credentials live in a git-ignored file, never in the repo. */
export function credentials(): { email: string; password: string } {
  if (process.env.ATLAS_E2E_EMAIL && process.env.ATLAS_E2E_PASSWORD)
    return { email: process.env.ATLAS_E2E_EMAIL, password: process.env.ATLAS_E2E_PASSWORD };
  return JSON.parse(readFileSync(new URL("./.auth/credentials.json", import.meta.url), "utf8"));
}

/** These checks are not a learner's first visit, so First steps stay closed. */
export const knowsAtlas = (page: Page, email: string) =>
  page.addInitScript((key) => {
    try {
      if (!localStorage.getItem(key)) localStorage.setItem(key, '{"first-steps":true}');
    } catch {} // about:blank has no storage
  }, markKey(email));

export async function signIn(page: Page) {
  const { email, password } = credentials();
  await knowsAtlas(page, email);
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Start (or resume) practice from a catalogue detail page. */
export async function startFrom(page: Page, path: string) {
  await page.goto(path);
  await page
    .getByRole("button", { name: /^Start practice$/ })
    .or(page.getByRole("link", { name: "Resume practice" }))
    .first()
    .click();
  await expect(page).toHaveURL(/\/practice\/[0-9a-f-]{36}$/);
}

/** First ready item of a list endpoint, read through the same-origin API with the page's session. */
export async function first<T>(page: Page, path: string, pick: (rows: T[]) => T | undefined = (r) => r[0]): Promise<T> {
  const res = await page.request.get(`/api/v1/${path}`);
  expect(res.status()).toBe(200);
  const row = pick(await res.json());
  if (!row) throw new Error(`No row for ${path}`);
  return row;
}
