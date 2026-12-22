import { defineConfig } from "@playwright/test";
import base from "./playwright.phase8.config";

/**
 * The release rehearsal: the real catalogue in the isolated database atlas_e2e_p99
 * (ATLAS_PREVIEW=release scripts/phase8-preview.sh db, then serve), synthetic people, scripted AI.
 * The approvals it makes stay in that database.
 */
process.env.ATLAS_LEARNERS = "p99-learners.json";
process.env.ATLAS_SHOTS = "phase99-shots";
export default defineConfig({ ...base, testDir: "./e2e-release", outputDir: "../../reports/phase99-playwright", workers: 1, timeout: 240_000, expect: { timeout: 20_000 } });
