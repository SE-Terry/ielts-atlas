import { defineConfig, devices } from "@playwright/test";

/**
 * Phase 10A checks against the isolated preview only (scripts/phase10a-preview.sh db, build, serve):
 * loopback port 3720, database atlas_e2e_d10, synthetic learners and material, scripted AI.
 */
const BASE = "http://127.0.0.1:3720";
export default defineConfig({
  testDir: "./e2e-phase10a",
  fullyParallel: false,
  workers: 3,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  outputDir: "../../reports/phase10a-playwright",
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
