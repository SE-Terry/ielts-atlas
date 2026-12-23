import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Page, expect, test } from "@playwright/test";
import type { Prompt } from "@atlas/contracts";
import { first, startFrom } from "./helpers";

/**
 * Rendered-page design audit (Phase 5.1): screenshots of every AI state at several sizes and
 * modes, for a human (or agent) to look at. Not part of the regular suite: runs only with
 * AUDIT_DIR set, against the isolated e2e stack. Intermediate queue states are produced by
 * pausing the scripted worker and setting run states directly in the e2e database.
 */
const dir = process.env.AUDIT_DIR;
test.skip(!dir, "visual audit runs only with AUDIT_DIR");
test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

const stack = JSON.parse(readFileSync(new URL("./.auth/stack.json", import.meta.url), "utf8")) as { databaseUrl: string; storage: string };
const dbName = new URL(stack.databaseUrl).pathname.slice(1);
if (process.env.ATLAS_E2E_BASE_URL || dbName !== "atlas_e2e_integration" || new URL(stack.databaseUrl).host !== "127.0.0.1:55472") throw new Error("visual audit only runs against the e2e database");
const psql = (q: string) => execFileSync("docker", ["exec", "atlas-phase6b2-test", "psql", "-U", "atlas_test", "-d", dbName, "-Atc", q], { encoding: "utf8" }).trim();
const pauseFile = join(stack.storage, "control", "worker-paused");
const pause = () => {
  mkdirSync(join(stack.storage, "control"), { recursive: true });
  writeFileSync(pauseFile, "audit\n");
};
const resume = () => rmSync(pauseFile, { force: true });

const SIZES = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 820, height: 1180 },
  mobile: { width: 360, height: 780 },
  landscape: { width: 844, height: 390 },
} as const;

async function shoot(page: Page, name: string, sizes: (keyof typeof SIZES)[] = ["desktop", "tablet", "mobile", "landscape"]) {
  for (const s of sizes) {
    await page.setViewportSize(SIZES[s]);
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(dir as string, `${name}--${s}.png`), fullPage: true });
  }
  await page.setViewportSize(SIZES.desktop);
}

async function submittedWriting(page: Page, offset: number) {
  const prompt = await first<Prompt>(page, `writing/questions?module=Academic&task=2&ready=true&limit=1&offset=${offset}`);
  await startFrom(page, `/writing/${prompt.id}`);
  const essay =
    "Some people think governments should spend more on public transport than on roads. I partly agree. Firstly, buses and trains move many people at once, so they reduce traffic jams in big cities. For example, after Hanoi opened its first metro line, many office workers stopped driving. Moreover, public transport produces less pollution per passenger. On the other hand, rural areas often has few passengers, so new roads are still necessary there. In conclusion, governments should spend most of the transport budget on public transport while keeping some for roads.";
  await page.getByRole("textbox").fill(essay);
  await page.getByRole("button", { name: /^Submit$/ }).click();
  await page.getByRole("button", { name: "Submit answer" }).click();
  await expect(page.getByText("Not assessed")).toBeVisible();
  return page.url().split("/").at(-1) as string;
}

test("writing: request, queue states, results and independent reviews", async ({ page }) => {
  await page.request.put("/api/v1/me/ai", { data: { mode: "dual", cloudConsent: true } });
  const session = await submittedWriting(page, 61);
  await shoot(page, "01-writing-submitted-request");

  pause();
  const started = await page.request.post("/api/v1/assessments", { data: { session } });
  expect(started.ok()).toBe(true);
  const { id } = (await started.json()) as { id: string };
  await page.goto(`/assessments/${id}`);
  await expect(page.getByText("Your response has been submitted successfully.")).toBeVisible();
  await shoot(page, "02-pending");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await shoot(page, "02-pending-reduced-motion", ["mobile"]);
  await page.emulateMedia({ reducedMotion: "no-preference" });

  // A finished scripted job supplies realistic run outputs to copy into the paused one.
  resume();
  const done = await page.request.post("/api/v1/assessments", { data: { session: await submittedWriting(page, 62) } });
  const doneId = ((await done.json()) as { id: string }).id;
  await page.goto(`/assessments/${doneId}`);
  await expect(page.getByText("Consolidated estimated task band", { exact: true })).toBeVisible({ timeout: 90_000 });
  pause();
  // Make sure the paused job did not start in the meantime.
  psql(`update assessment_runs set status='pending', lease_owner=null, lease_expires=null, started=null, finished=null, output=null where job_id='${id}'`);
  psql(`update assessment_jobs set status='evaluating', result=null, finished=null where id='${id}'`);

  const copy = (role: string) =>
    psql(`update assessment_runs r set status='completed', output=d.output, model=d.model, usage=d.usage, started=now()-interval '3 minutes', finished=now()-interval '1 minute'
          from assessment_runs d where d.job_id='${doneId}' and d.role='${role}' and r.job_id='${id}' and r.role='${role}'`);
  copy("review:gemini");
  psql(`update assessment_runs set status='running', started=now()-interval '2 minutes' where job_id='${id}' and role='review:local'`);
  psql(`insert into assessment_events(job_id, stage, status, detail) values('${id}','review:gemini','completed','Google Gemini review finished'),('${id}','review:local','running','generating')`);
  await page.goto(`/assessments/${id}`);
  await shoot(page, "03-gemini-done-qwen-pending");

  psql(`update assessment_runs set status='pending', output=null, finished=null where job_id='${id}' and role='review:gemini'`);
  copy("review:local");
  await page.goto(`/assessments/${id}`);
  await shoot(page, "04-qwen-done-gemini-pending", ["desktop", "mobile"]);

  psql(`update assessment_jobs set created=now()-interval '40 minutes' where id='${id}'`);
  await page.goto(`/assessments/${id}`);
  await expect(page.getByText("This is taking longer than", { exact: false })).toBeVisible();
  await shoot(page, "05-delayed", ["desktop", "mobile"]);

  psql(`update assessment_jobs set status='failed', error='Both reviewers were unavailable.', finished=now() where id='${id}'`);
  psql(`update assessment_runs set status='failed', error='The AI service could not be reached.' where job_id='${id}' and status <> 'completed'`);
  await page.goto(`/assessments/${id}`);
  await shoot(page, "06-failed", ["desktop", "mobile"]);
  resume();

  // Completed results.
  await page.goto(`/assessments/${doneId}`);
  await shoot(page, "07-consolidated");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(page.getByText("Consolidated estimated task band", { exact: true })).toBeVisible();
  await shoot(page, "07-consolidated-dark", ["desktop", "mobile"]);
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await shoot(page, "07-consolidated-text-200", ["desktop", "mobile"]);
  await page.reload();
  await page.getByRole("tab", { name: "Google Gemini independent review" }).click();
  await shoot(page, "08-gemini-review", ["desktop", "mobile"]);
  await page.getByRole("tab", { name: "Local Qwen independent review" }).click();
  await shoot(page, "09-qwen-review", ["desktop", "mobile"]);

  // Partial: one reviewer only (copy of the finished job with Gemini marked unavailable).
  psql(`update assessment_jobs set status='partially_completed' where id='${doneId}'`);
  psql(`update assessment_runs set status='unavailable', error='Google Gemini review is not available for this assessment.' where job_id='${doneId}' and role='review:gemini'`);
  psql(`update assessment_jobs set result = jsonb_set(jsonb_set(result, '{dual}', 'false'), '{reviewers}', '["local"]') where id='${doneId}'`);
  await page.goto(`/assessments/${doneId}`);
  await shoot(page, "10-partial", ["desktop", "mobile"]);

  await page.goto("/assessments");
  await shoot(page, "11-assessment-list", ["desktop", "mobile"]);
  await page.goto("/assessments/methodology");
  await shoot(page, "12-methodology", ["desktop", "mobile"]);
});

test("speaking: recorder states, transcript and results", async ({ page, context }) => {
  await context.grantPermissions(["microphone"]);
  const prompt = await first<Prompt>(page, "speaking/questions?part=1&ready=true&limit=1&offset=11");
  await page.goto(`/speaking/${prompt.id}`);
  await page.getByRole("button", { name: /Practise all questions|Practise this cue card/ }).or(page.getByRole("link", { name: "Resume practice" })).first().click();
  await expect(page).toHaveURL(/\/practice\//);
  await shoot(page, "13-speaking-idle", ["desktop", "mobile"]);
  await expect(async () => {
    await page.getByRole("button", { name: "Record your answer" }).click({ timeout: 2000 });
    await expect(page.getByText("Recording", { exact: true })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await page.waitForTimeout(2500);
  await shoot(page, "14-speaking-recording", ["desktop", "mobile", "landscape"]);
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.locator("audio").first()).toBeVisible();
  await shoot(page, "15-speaking-preview", ["desktop", "mobile"]);
  await page.getByRole("button", { name: "Save recording" }).click();
  await expect(page.getByText(/^Saved · /)).toBeVisible();
  await page.getByRole("button", { name: "Finish practice" }).click();
  await page.getByRole("button", { name: "Finish and save" }).click();
  await expect(page.getByText("Not assessed")).toBeVisible();
  const request = page.getByRole("region", { name: "Get AI feedback on this recording" });
  const consent = request.getByLabel("I agree to send my Speaking recordings to Google Gemini for review.");
  if (await consent.isVisible()) {
    await shoot(page, "16a-speaking-audio-consent", ["desktop", "mobile"]);
    await consent.check();
    await request.getByRole("button", { name: "Use two reviewers" }).click();
  } else {
    await request.getByRole("button", { name: /Get feedback/ }).click();
  }
  await expect(page.getByText("Estimated practice band")).toBeVisible({ timeout: 90_000 });
  await shoot(page, "16-speaking-results");
});

test("tutor, notifications, settings and mobile navigation", async ({ page }) => {
  await page.goto("/tutor");
  // Retry until hydrated: input typed into the server-rendered form before hydration is lost.
  await expect(async () => {
    await page.getByRole("textbox").first().fill("How can I improve coherence in Writing Task 2?");
    await page.getByRole("button", { name: "Ask", exact: true }).click({ timeout: 2000 });
    await expect(page.getByText("You asked:", { exact: false }).first()).toBeAttached({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByRole("region", { name: "Sources of this answer" }).first()).toBeVisible({ timeout: 60_000 });
  await shoot(page, "17-tutor", ["desktop", "mobile"]);
  await page.goto("/notifications");
  await shoot(page, "18-notifications", ["desktop", "mobile"]);
  await page.goto("/settings#ai");
  await shoot(page, "19-ai-settings", ["desktop", "mobile"]);
  await page.setViewportSize(SIZES.mobile);
  await page.goto("/assessments");
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(dir as string, "20-mobile-nav--mobile.png") });
});
