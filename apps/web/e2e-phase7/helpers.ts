import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { type Page, expect, request } from "@playwright/test";
import { knowsAtlas } from "../e2e/helpers";

const BASE = process.env.ATLAS_P7_BASE_URL ?? "http://127.0.0.1:3700";
const SIGNUP = "http://127.0.0.1:3702";
const run = Date.now().toString(36);
let client = 0;

/** A fresh synthetic learner for this run. The password exists only in memory. */
export async function newLearner(name: string) {
  const email = `e2e-${run}-${name}@example.test`;
  const password = randomBytes(18).toString("base64url");
  const api = await request.newContext();
  const r = await api.post(`${SIGNUP}/api/auth/sign-up/email`, {
    headers: { origin: BASE, "x-atlas-client-ip": `198.51.100.${++client}` },
    data: { name: `E2E ${name}`, email, password },
  });
  expect(r.status(), await r.text()).toBe(200);
  await api.dispose();
  return { email, password };
}

/** A seeded preview learner (credentials file outside the repository, mode 600). */
export function seeded(name: "p7-new" | "p7-foundation" | "p7-experienced") {
  const line = readFileSync(join(homedir(), ".config/ielts-atlas-phase7/preview-credentials.txt"), "utf8")
    .split("\n")
    .find((l) => l.startsWith(`${name}@`));
  if (!line) throw new Error(`Seed ${name} first (scripts/phase7-preview-seed.ts)`);
  const [email, password] = line.split("\t");
  return { email, password };
}

/**
 * Sign in. `ui` uses the real form; otherwise the session is created through the API with the
 * learner's own simulated address (sign-in is rate limited per address, which stays on) and its
 * cookie is handed to the browser. Cookies are not port-scoped, so it is valid on the preview.
 */
export async function signIn(page: Page, who: { email: string; password: string }, ui = false) {
  await knowsAtlas(page, who.email);
  if (ui) {
    await page.goto("/login");
    // Wait for hydration so typed values are not reset by the client render.
    await page.waitForLoadState("networkidle");
    await page.getByLabel("Email").fill(who.email);
    await page.getByLabel("Password").fill(who.password);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).not.toHaveURL(/\/login/);
    return;
  }
  const api = await request.newContext();
  const r = await api.post(`${SIGNUP}/api/auth/sign-in/email`, {
    headers: { origin: BASE, "x-atlas-client-ip": `203.0.113.${++client}` },
    data: { email: who.email, password: who.password },
  });
  expect(r.status(), await r.text()).toBe(200);
  const cookie = r.headersArray().find((h) => h.name.toLowerCase() === "set-cookie")?.value ?? "";
  const [pair] = cookie.split(";");
  const at = pair.indexOf("=");
  await page.context().addCookies([{ name: pair.slice(0, at), value: pair.slice(at + 1), url: BASE, httpOnly: true, sameSite: "Lax" }]);
  await api.dispose();
}
