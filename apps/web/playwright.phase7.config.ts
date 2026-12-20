import { defineConfig, devices } from "@playwright/test";

/**
 * Phase 7 browser checks, run against the isolated Phase 7 preview only (loopback ports 37xx,
 * database atlas_p7_dev in the Phase 7 container). A short-lived second API on 3702 with
 * sign-up enabled creates fresh synthetic learners; the preview itself keeps sign-up off.
 *
 *   pnpm --filter @atlas/web exec playwright test -c playwright.phase7.config.ts
 */
const BASE = process.env.ATLAS_P7_BASE_URL ?? "http://127.0.0.1:3700";
if (!/^http:\/\/127\.0\.0\.1:37\d\d$/.test(BASE)) throw new Error("Phase 7 checks run only against the loopback Phase 7 preview");

export default defineConfig({
  testDir: "./e2e-phase7",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: [["list"]],
  outputDir: "../../reports/phase7-playwright",
  use: { baseURL: BASE, trace: "retain-on-failure", screenshot: "only-on-failure" },
  webServer: {
    name: "sign-up API",
    // ATLAS_P7_ENV selects the preview environment (.env.phase7-dev by default, .env.phase7-rc for the release candidate).
    command: `node --env-file=${process.env.ATLAS_P7_ENV ?? ".env.phase7-dev"} --import tsx apps/api/src/main.ts`,
    cwd: "../..",
    url: "http://127.0.0.1:3702/api/v1/health",
    reuseExistingServer: false,
    timeout: 60_000,
    env: { API_PORT: "3702", ALLOW_SIGNUP: "true" },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 1000 } } }],
});
