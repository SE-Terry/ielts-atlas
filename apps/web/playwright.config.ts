import { existsSync, readFileSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against an isolated stack, never the live learning database:
 * `scripts/e2e-db.sh` builds the `atlas_e2e` database (catalogue only, plus one test
 * learner), and Playwright starts its own API (127.0.0.1:3110) and web server
 * (127.0.0.1:3010) pointed at it. Run with `pnpm test:e2e` from the repository root.
 *
 * ATLAS_E2E_BASE_URL points the suite at an already running server instead. Against the
 * live deployment only `smoke.spec.ts` is safe: it never signs in or writes.
 */
const external = process.env.ATLAS_E2E_BASE_URL;
const stackFile = new URL("./e2e/.auth/stack.json", import.meta.url);
const stack = existsSync(stackFile) ? JSON.parse(readFileSync(stackFile, "utf8")) : null;
if (!external && !stack) throw new Error("Run scripts/e2e-db.sh first (pnpm test:e2e does this).");
if (!external) {
  const url = new URL(stack.databaseUrl);
  if (url.host !== "127.0.0.1:55472" || url.username !== "atlas_test" || url.pathname !== "/atlas_e2e_integration" || url.search || url.hash) throw new Error("Expected the dedicated browser database");
}

// Another checkout can run its own stack side by side: ATLAS_E2E_WEB_PORT / ATLAS_E2E_API_PORT.
const WEB_PORT = process.env.ATLAS_E2E_WEB_PORT ?? "3010";
const WEB = `http://127.0.0.1:${WEB_PORT}`;
const API_PORT = process.env.ATLAS_E2E_API_PORT ?? "3110";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: external ?? WEB, trace: "retain-on-failure", screenshot: "only-on-failure" },
  webServer: external
    ? undefined
    : [
        {
          name: "test API",
          command: "node --env-file=.env apps/api/dist/main.js",
          cwd: "../..",
          url: `http://127.0.0.1:${API_PORT}/api/v1/health`,
          reuseExistingServer: false,
          timeout: 60_000,
          // Environment values win over .env, so this API sees only the test database.
          env: {
            DATABASE_URL: stack.databaseUrl,
            API_PORT,
            AUTH_SECRET: stack.authSecret,
            AUTH_BASE_URL: WEB,
            ALLOWED_ORIGINS: WEB,
            ALLOW_SIGNUP: "false",
            AI_ENABLED: "true",
            AI_TEST_PROVIDERS: "scripted",
            SPEAKING_AUDIO_ENABLED: "true", AI_WRITING_ENABLED: "true", AI_SPEAKING_ENABLED: "true", GEMINI_AUDIO_ENABLED: "true", AI_TUTOR_ENABLED: "true", AI_VOCABULARY_ENRICHMENT_ENABLED: "true", AI_BETA_USERS: "*",
            AI_STORAGE_PATH: stack.storage,
          },
        },
        {
          name: "test worker",
          command: "node --env-file=.env --import tsx apps/worker/src/main.ts",
          cwd: "../..",
          wait: { stdout: /worker-started/ },
          reuseExistingServer: false,
          timeout: 120_000,
          // Scripted providers: deterministic, no model or Google calls. Refused against a non-test database.
          // The scripted models have no context window; the real 8k limit is covered by unit tests.
          env: { DATABASE_URL: stack.databaseUrl, AI_ENABLED: "true", AI_TEST_PROVIDERS: "scripted", AI_JOB_LEASE_SECONDS: "30", SPEAKING_AUDIO_ENABLED: "true", AI_WRITING_ENABLED: "true", AI_SPEAKING_ENABLED: "true", GEMINI_AUDIO_ENABLED: "true", AI_TUTOR_ENABLED: "true", AI_VOCABULARY_ENRICHMENT_ENABLED: "true", AI_BETA_USERS: "*", AI_STORAGE_PATH: stack.storage, LOCAL_AI_CONTEXT_TOKENS: "65536" },
        },
        {
          name: "test web",
          command: `node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port ${WEB_PORT}`,
          url: `${WEB}/login`,
          reuseExistingServer: false,
          timeout: 60_000,
          env: { API_INTERNAL_URL: `http://127.0.0.1:${API_PORT}`, ATLAS_PUBLIC_URL: "", ATLAS_EDGE_SECRET: "" },
        },
      ],
  projects: [
    { name: "smoke", testMatch: /smoke\.spec\.ts/ },
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        storageState: "e2e/.auth/state.json",
        // A fake microphone (a test tone) for the Speaking recorder.
        permissions: ["microphone"],
        launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
      },
      dependencies: ["setup"],
      testIgnore: /(mobile|smoke)\.spec\.ts/,
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, storageState: "e2e/.auth/state.json" },
      dependencies: ["setup"],
      testMatch: /mobile\.spec\.ts/,
    },
  ],
});
