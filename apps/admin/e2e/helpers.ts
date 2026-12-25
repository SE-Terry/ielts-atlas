import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";

type Account = { email: string; password: string };
/** Synthetic accounts written (mode 600) by scripts/admin-seed.ts. Never printed. */
export function accounts(): Record<"owner" | "learner" | "second", Account> {
  const db = process.env.ADMIN_E2E_DB ?? "atlas_admin_dev";
  return JSON.parse(readFileSync(join(homedir(), ".config/ielts-atlas-admin", `${db}-credentials.json`), "utf8"));
}

export async function signIn(page: Page, who: "owner" | "learner" | "second" = "owner") {
  const a = accounts()[who];
  await page.goto("/login");
  await page.getByLabel("Email").fill(a.email);
  await page.getByLabel("Password").fill(a.password);
  await page.getByRole("button", { name: /sign in/i }).click();
}

/** Uses the owner session stored by auth.setup.ts. */
export async function asOwner(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page).not.toHaveURL(/\/login/);
}

export const pages = [
  ["overview", "/"],
  ["users", "/users"],
  ["user-new", "/users/new"],
  ["textbooks", "/textbooks"],
  ["textbook", "/textbooks/synthetic-course-book"],
  ["questions-writing", "/questions/writing"],
  ["questions-reading", "/questions/reading"],
  ["questions-vocabulary", "/questions/vocabulary"],
  ["questions-hidden", "/questions/hidden"],
  ["questions-revision", "/questions/revision"],
  ["exams", "/exams"],
  ["courses", "/courses"],
  ["course", "/courses/synthetic-course"],
  ["imports", "/imports"],
  ["ai", "/ai"],
  ["system", "/system"],
  ["audit", "/audit"],
  ["settings", "/settings"],
] as const;
