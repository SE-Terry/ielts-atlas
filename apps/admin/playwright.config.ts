import { defineConfig, devices } from "@playwright/test";

/**
 * Admin browser tests run against a local admin stack on the synthetic database only
 * (atlas_admin_dev or atlas_admin_test on 127.0.0.1:55481, seeded by scripts/admin-seed.ts).
 * Start the admin API and web first (see docs/phase6d-admin-development.md). Never point
 * this at the production portal: the specs create and disable accounts.
 */
const base = process.env.ADMIN_E2E_BASE_URL ?? "http://127.0.0.1:3200";
const host = new URL(base).hostname;
if (host !== "127.0.0.1" && host !== "localhost") throw new Error("Admin browser tests run against a loopback stack only");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  reporter: [["list"]],
  use: { baseURL: base, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    // One owner sign-in shared by the specs: the admin sign-in allows five attempts a minute.
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "desktop",
      dependencies: ["setup"],
      testIgnore: /mobile\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 960 }, storageState: "e2e/.auth/owner.json" },
    },
    { name: "mobile", dependencies: ["setup"], testMatch: /mobile\.spec\.ts/, use: { ...devices["Pixel 7"], storageState: "e2e/.auth/owner.json" } },
  ],
});
