import { defineConfig, devices } from "@playwright/test";

/**
 * Phase 8 exam checks against the isolated preview only (scripts/phase8-preview.sh db, then serve):
 * loopback port 3670, database atlas_e2e_p8, synthetic learners and material, scripted AI.
 */
const BASE = process.env.ATLAS_P8_BASE_URL ?? "http://127.0.0.1:3670";
if (!/^http:\/\/127\.0\.0\.1:367\d$/.test(BASE)) throw new Error("Phase 8 checks run only against the loopback Phase 8 preview");

export default defineConfig({
  testDir: "./e2e-phase8",
  fullyParallel: false,
  workers: 2,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  outputDir: "../../reports/phase8-playwright",
  use: { baseURL: BASE, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        permissions: ["microphone"],
        launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
      },
    },
  ],
});
