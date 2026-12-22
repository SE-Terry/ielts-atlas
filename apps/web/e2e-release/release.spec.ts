/** The first full Academic mock from the verified catalogue: proposal, approval, sitting, results, withdrawal. */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import type { ExamDetail } from "../../../packages/contracts/exams";
import { account, api, fresh, SHOTS, setUp, signIn } from "../e2e-phase8/helpers";

const url = new URL(String(process.env.RELEASE_E2E_DATABASE_URL));
if (url.host !== "127.0.0.1:55491" || url.pathname !== "/atlas_e2e_p99") throw new Error("This rehearsal runs only on atlas_e2e_p99 in the isolated container");
const { Pool } = createRequire(new URL("../../../package.json", import.meta.url))("pg") as typeof import("pg");
const pool = new Pool({ connectionString: url.href });
// biome-ignore lint/suspicious/noExplicitAny: rows are checked by assertions
const q = (text: string, values: unknown[] = []): Promise<any[]> => pool.query(text, values).then((r) => r.rows);
test.afterAll(() => pool.end());
test.describe.configure({ mode: "serial" });
const ADMIN = "http://127.0.0.1:3672";
async function owner(page: Page) {
  const { email, password } = account("owner");
  await page.goto(`${ADMIN}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
}
const task = "Several people have written to say what they think about this subject, and each of them gives a clear reason. ".repeat(14);

test("practice-only tests are not counted as waiting for approval, and the picture limits are stated", async ({ page, browser }) => {
  const [n] = await q("select count(*) filter (where recommended)::int proposed, count(*) filter (where not recommended)::int kept from exam_evidence where kind='listening_paper'");
  expect(n).toEqual({ proposed: 4, kept: 4 }); // Cambridge 21, and Cambridge 19 for practice
  const learner = await fresh(browser);
  await signIn(learner, "learner");
  const { modes } = await api<{ modes: { kind: string; tier: string; available: boolean; reason: string | null }[] }>(learner, "GET", "exams/modes");
  expect(modes.find((m) => m.kind === "listening" && m.tier === "exam")).toMatchObject({ available: false, reason: "4 complete Listening papers are waiting for approval, and 4 more are for practice only. None can be used under test conditions yet." });
  expect(modes.find((m) => m.kind === "listening" && m.tier === "practice")?.available).toBe(true);
  await learner.goto("/exams");
  await expect(learner.getByText(/8 complete Listening/)).toHaveCount(0);
  await learner.goto("/assessments/methodology");
  await expect(learner.getByText(/The local model never receives the picture. Gemini receives it only for a few official sample tasks. Each report says what each reviewer was given/)).toBeVisible();
  expect((await new AxeBuilder({ page: learner }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  await learner.screenshot({ path: `${SHOTS}methodology.png`, fullPage: true });
  await learner.context().close();

  await owner(page);
  await page.goto(`${ADMIN}/exams`);
  const row = page.getByRole("table", { name: "Exam material by kind and approval" }).getByRole("row", { name: /^Complete Listening tests/ });
  await expect(row.getByRole("cell")).toHaveText(["Complete Listening tests", "8", "0", "4", "4", "0", "No problems found"]);
  await page.screenshot({ path: `${SHOTS}readiness.png`, fullPage: true });
  expect(await q("select 1 from exam_certifications")).toHaveLength(0);
});

test("nothing is approved until the owner approves the exact list once", async ({ page, browser }) => {
  const learner = await browser.newPage();
  await signIn(learner, "learner");
  const refused = await learner.request.post("/api/v1/exams", { headers: { origin: new URL(learner.url()).origin }, data: { request: crypto.randomUUID(), kind: "full", tier: "exam" } });
  expect(refused.status()).toBe(409);
  await learner.close();

  await owner(page);
  await page.goto(`${ADMIN}/exams`);
  const part = page.getByRole("region", { name: "Recommended for approval" });
  const expected: Record<string, number> = Object.fromEntries((await q("select kind, count(*)::int n from exam_evidence where recommended group by kind")).map((r) => [r.kind, r.n]));
  const total = Object.values(expected).reduce((a, b) => a + b, 0);
  await expect(part.getByRole("button", { name: `Approve ${total} revisions…` })).toBeVisible();
  for (const [kind, name] of [["reading_paper", "Complete Reading papers"], ["listening_paper", "Complete Listening tests"], ["writing_task", "Writing task"], ["speaking_scenario", "Speaking scenario"]]) await expect(part.getByText(new RegExp(`^${name}.*: ${expected[kind]} of ${expected[kind]} selected$`))).toBeVisible();
  await expect(part.getByText(/Listening tests mixed from parts of different recordings stay closed/)).toBeVisible();
  await part.getByText(/^Complete Reading papers/).click();
  await part.getByText("Verification record").first().click();
  await page.waitForLoadState("networkidle");
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => localStorage.setItem("atlas-admin-theme", t), theme);
    await page.reload();
    await part.getByText(/^Speaking scenario/).click();
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => `${theme}: ${v.id} ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
    await page.screenshot({ path: `${SHOTS}proposal-${theme}.png`, fullPage: true });
  }
  await part.getByRole("button", { name: `Approve ${total} revisions…` }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("listitem")).toHaveCount(total);
  await expect(dialog.getByRole("button", { name: `Approve ${total}` })).toBeDisabled();
  expect(await q("select 1 from exam_certifications")).toHaveLength(0);
  await dialog.getByLabel("Why you approve them").fill("Rehearsal in an isolated database with a synthetic owner");
  await page.screenshot({ path: `${SHOTS}proposal-confirm.png` });
  await dialog.getByRole("button", { name: `Approve ${total}` }).click();
  await expect(page.getByText(`${total} revisions approved for exams.`)).toBeVisible();
  expect(await q("select kind, count(*)::int n from exam_certifications where basis='editorial' and revoked is null group by kind order by kind")).toEqual(Object.entries(expected).sort().map(([kind, n]) => ({ kind, n })));
  await expect(page.getByText("Nothing is waiting for a decision")).toBeVisible();
});

test("a full Academic mock from the real catalogue, to the overall estimate", async ({ page }) => {
  await signIn(page, "finisher");
  await api(page, "PUT", "me/ai", { mode: "dual", cloudConsent: true });
  await api(page, "PUT", "me/ai/audio", { audioConsent: true });
  const modes = await api<{ modes: { kind: string; tier: string; available: boolean }[] }>(page, "GET", "exams/modes");
  expect(modes.modes.filter((m) => m.tier === "exam" && m.available).map((m) => m.kind).sort()).toEqual(["full", "listening", "reading", "speaking", "writing"]);
  await page.goto("/exams");
  await expect(page.getByText("This uses 5 of your 6 AI assessments in 24 hours. You have 6 left.")).toBeVisible();
  await expect(page.getByText(/about 35–95 minutes for all five answers/)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}catalogue.png`, fullPage: true });
  const id = await setUp(page, { kind: "full", tier: "exam" });
  await expect(page.getByText("Curated practice scenario, not an original IELTS set").first()).toBeVisible();
  await expect(page.getByText("Synthetic test material")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}lobby.png`, fullPage: true });

  // Exact approved revisions of the published version, one of each, Academic only.
  const [exam] = await q("select v, module, composition from exams where id=$1", [id]);
  expect(exam).toMatchObject({ v: (await q("select v from publication"))[0].v, module: "Academic" });
  const c = exam.composition.components;
  const used = [["listening_paper", c[0].paper], ["reading_paper", c[1].paper], ["writing_task", c[2].tasks[0]], ["writing_task", c[2].tasks[1]]];
  for (const [kind, x] of used) expect(await q("select 1 from exam_certifications where kind=$1 and entity=$2 and digest=$3 and revoked is null", [kind, x.id, x.digest]), `${kind} ${x.id}`).toHaveLength(1);
  expect(await q("select 1 from exam_certifications where kind='speaking_scenario' and entity=$1 and revoked is null", [c[3].speaking.scenario])).toHaveLength(1);
  expect(await q("select part, module from prompts where v=$1 and id=any($2) order by part", [exam.v, c[2].tasks.map((t: { id: string }) => t.id)])).toEqual([{ part: 1, module: "Academic" }, { part: 2, module: "Academic" }]);

  const begin = (n: number) => api<ExamDetail>(page, "POST", `exams/${id}/sections/${n}/start`, {});
  const submit = (n: number, payload: unknown) => api<ExamDetail>(page, "POST", `exams/${id}/sections/${n}/submit`, { payload });
  for (const n of [0, 1]) {
    const e = await begin(n);
    const items = e.active?.content.sections.flatMap((s) => s.groups.flatMap((g) => g.items.map((i) => ({ id: i.id, number: i.number })))) ?? [];
    expect(items.map((i) => i.number)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    expect(JSON.stringify(e)).not.toMatch(/"(answer|key_text|transcript|explanation)":"/);
    if (n === 0) {
      const [recording] = e.active?.content.recordings ?? [];
      const sound = await page.request.get(`/api/v1/assets/${recording.asset}/content`, { headers: { range: "bytes=0-2047" } });
      expect([200, 206]).toContain(sound.status());
    }
    await page.reload();
    if (n) await expect(page.getByRole("timer")).toHaveText(/60 minutes left|59 minutes left/);
    else {
      await page.getByRole("button", { name: "Start the recording" }).click();
      await expect(page.getByText(/^Playing/)).toBeVisible();
      await expect(page.getByRole("button", { name: "Pause" })).toHaveCount(0);
    }
    await expect.poll(() => page.locator("img").evaluateAll((l) => l.filter((x) => (x as HTMLImageElement).naturalWidth > 300).length)).toBeGreaterThan(0);
    await page.screenshot({ path: `${SHOTS}${n ? "reading" : "listening"}.png` });
    const key = new Map((await q("select id, answer, group_id from items where v=$1 and id=any($2)", [exam.v, items.map((i) => i.id)])).map((r) => [r.id, r]));
    const taken = new Map<string, number>();
    const right = (k: string) => {
      const { answer, group_id } = key.get(k);
      if (!/^in either order/i.test(answer)) return answer.replace(/\([^)]*\)/g, "").split("/")[0].trim();
      const at = taken.get(group_id + answer) ?? 0;
      taken.set(group_id + answer, at + 1);
      return answer.split("\n")[1 + at].trim();
    };
    const done = await submit(n, { kind: "objective", answers: Object.fromEntries(items.map((i) => [i.id, { kind: "text", value: i.number <= 34 ? right(i.id) : "not an answer" }])) });
    expect(done.components[n].status).toBe("submitted");
  }
  await begin(2);
  await page.reload();
  await expect.poll(() => page.locator("img").evaluateAll((l) => l.filter((x) => (x as HTMLImageElement).naturalWidth > 300).length)).toBeGreaterThan(0);
  await page.screenshot({ path: `${SHOTS}writing.png` });
  await submit(2, { kind: "written", responses: [task, task] });
  const speaking = await begin(3);
  await page.reload();
  await page.screenshot({ path: `${SHOTS}speaking.png` });
  for (const ordinal of [0, 1, 2]) {
    const take = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `sine=frequency=${300 + ordinal * 60}:duration=6`, "-c:a", "libopus", "-f", "webm", "-"], { maxBuffer: 1 << 24 });
    const r = await page.request.post(`/api/v1/recordings?session=${speaking.active?.practice}&ordinal=${ordinal}`, { headers: { origin: new URL(page.url()).origin, "content-type": "audio/webm" }, data: take.stdout });
    expect(r.ok(), await r.text()).toBe(true);
  }
  const over = await submit(3, { kind: "written", responses: ["", "", ""] });
  // Objective scores at once, no overall while two sections are unassessed.
  expect(over.results?.components.map((x) => x.objective?.raw ?? null)).toEqual([34, 34, null, null]);
  expect(over.results).toMatchObject({ overall: null, overallState: "not_requested", assess: { total: 5, capacity: { limit: 6, remaining: 6 } } });
  await page.reload();
  await page.getByRole("button", { name: "Assess all 5 answers" }).click();
  await expect(page.getByText(/Your mock is submitted\. Writing and Speaking assessments are being processed/)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}results-pending.png`, fullPage: true });
  await expect(page.getByRole("heading", { name: /^Estimated overall band/ })).toBeVisible({ timeout: 120_000 });
  await page.screenshot({ path: `${SHOTS}results-complete.png`, fullPage: true });
  const [me] = await q('select id from "user" where email=$1', [account("finisher").email]);
  expect((await q("select count(*)::int n, count(distinct revision_id)::int answers from assessment_jobs where owner=$1", [me.id]))[0]).toEqual({ n: 5, answers: 5 });
  await page.goto("/exams");
  await expect(page.locator(`a[href*="${id}"]`).first()).toBeVisible(); // in the history
  expect((await api<{ limit?: number }>(page, "GET", "exams/modes") as unknown as { capacity: { remaining: number } }).capacity.remaining).toBe(1);
});

test("withdrawn material leaves new exams at once and finished ones intact", async ({ page }) => {
  await signIn(page, "finisher");
  const [{ id, composition }] = await q("select e.id, e.composition from exams e join \"user\" u on u.id=e.owner where u.email=$1 and e.status='completed'", [account("finisher").email]);
  const before = await api<ExamDetail>(page, "GET", `exams/${id}`);
  const listening = await q("select id, entity from exam_certifications where kind='listening_paper' and revoked is null");
  expect(listening).toHaveLength(4);
  const admin = await page.context().browser()?.newPage();
  if (!admin) throw new Error("no browser");
  await owner(admin);
  const revoke = async (cert: string) => expect((await admin.request.post(`${ADMIN}/api/admin/exams/approvals/${cert}/revoke`, { headers: { origin: ADMIN, "x-atlas-admin": "1" }, data: { reason: "End of the rehearsal" } })).status()).toBe(200);
  const paper = composition.components[0].paper.id;
  await revoke(listening.find((l) => l.entity === paper)?.id);
  for (let i = 0; i < 4; i++) {
    const e = await api<{ id: string }>(page, "POST", "exams", { request: crypto.randomUUID(), kind: "listening", tier: "exam" });
    expect((await q("select composition from exams where id=$1", [e.id]))[0].composition.components[0].paper.id).not.toBe(paper);
  }
  for (const l of listening.filter((x) => x.entity !== paper)) await revoke(l.id);
  const none = await page.request.post("/api/v1/exams", { headers: { origin: new URL(page.url()).origin }, data: { request: crypto.randomUUID(), kind: "full", tier: "exam" } });
  expect(none.status()).toBe(409);
  const after = await api<ExamDetail>(page, "GET", `exams/${id}`);
  expect(after.results?.overall).toEqual(before.results?.overall);
  expect(after.results?.components.map((x) => x.objective)).toEqual(before.results?.components.map((x) => x.objective));
  // The rehearsal leaves the approvals as they were, for the preview.
  await q("update exam_certifications set revoked=null, revoked_by=null, revoked_reason=null where revoked_reason='End of the rehearsal'");
});
