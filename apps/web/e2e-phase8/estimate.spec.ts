/** A finished mock with a good Reading and Listening score, assessed end to end by the scripted worker. */
import { spawnSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import type { ExamDetail } from "../../../packages/contracts/exams";
import { fixtureAnswer } from "../../../scripts/exam-fixtures";
import { api, SHOTS, setUp, signIn } from "./helpers";

test("the queue drains by itself and the overall estimate appears", async ({ page }) => {
  test.setTimeout(150_000);
  await signIn(page, "finisher");
  await api(page, "PUT", "me/ai", { mode: "dual", cloudConsent: true });
  await api(page, "PUT", "me/ai/audio", { audioConsent: true });
  const id = await setUp(page, { kind: "full", tier: "exam" });
  const begin = (n: number) => api<ExamDetail>(page, "POST", `exams/${id}/sections/${n}/start`, {});
  const submit = (n: number, payload: unknown) => api<ExamDetail>(page, "POST", `exams/${id}/sections/${n}/submit`, { payload });
  for (const n of [0, 1]) {
    const e = await begin(n);
    const items = e.active?.content.sections.flatMap((s) => s.groups.flatMap((g) => g.items.map((i) => [i.id, i.number <= 34 ? fixtureAnswer(String(g.kind), i.number) : "wrong"] as const))) ?? [];
    expect(items).toHaveLength(40);
    await submit(n, { kind: "objective", answers: Object.fromEntries(items.map(([k, value]) => [k, { kind: "text", value }])) });
  }
  const text = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
  await begin(2);
  await submit(2, { kind: "written", responses: [text(170), text(270)] });
  const speaking = await begin(3);
  for (const ordinal of [0, 1, 2]) {
    const take = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `sine=frequency=${300 + ordinal * 60}:duration=6`, "-c:a", "libopus", "-f", "webm", "-"], { maxBuffer: 1 << 24 });
    const r = await page.request.post(`/api/v1/recordings?session=${speaking.active?.practice}&ordinal=${ordinal}`, { headers: { origin: new URL(page.url()).origin, "content-type": "audio/webm" }, data: take.stdout });
    expect(r.ok(), await r.text()).toBe(true);
  }
  await submit(3, { kind: "written", responses: ["", "", ""] });
  await page.reload();
  await expect(page.getByText("Writing and Speaking have not been assessed")).toBeVisible();
  await page.getByRole("button", { name: "Assess all 5 answers" }).click();
  await expect(page.getByRole("heading", { name: "Overall estimate on its way" })).toBeVisible();
  const from = Date.now();
  // Two are sent at a time. The others have no assessment yet, but the list of assessments shows all five.
  const list = await page.context().newPage();
  await list.goto("/assessments");
  await expect(list.locator("main li")).toHaveCount(5);
  await expect(list.getByText("Waiting to be sent").first()).toBeVisible();
  await expect(list.locator("main li", { hasText: "Waiting to be sent" }).first().getByRole("link")).toHaveAttribute("href", `/exams/${id}`);
  await list.screenshot({ path: `${SHOTS}assessments-waiting.png`, fullPage: true });
  // Nobody presses anything again: the page asks, and the server sends the next waiting answers.
  await expect(page.getByRole("heading", { name: /^Estimated overall band/ })).toBeVisible({ timeout: 100_000 });
  console.log(`five scripted assessments: ${Math.round((Date.now() - from) / 1000)} s`);
  await expect(page.getByText(/not official IELTS results/)).toBeVisible();
  expect(await api<unknown[]>(page, "GET", "assessments?limit=50")).toHaveLength(5);
  await page.screenshot({ path: `${SHOTS}results-complete.png`, fullPage: true });
  await list.bringToFront();
  await expect(list.getByText("Waiting to be sent")).toHaveCount(0, { timeout: 20_000 }); // without a reload
  await expect(list.locator("main li")).toHaveCount(5);
});
