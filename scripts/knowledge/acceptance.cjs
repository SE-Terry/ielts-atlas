// Run only against the isolated loopback preview with synthetic accounts.
const { chromium, expect } = require("../../apps/web/node_modules/@playwright/test");
const Axe = require("../../apps/web/node_modules/@axe-core/playwright").default;
const fs = require("node:fs");
const assert = require("node:assert/strict");
const learner = "http://127.0.0.1:3690",
  admin = "http://127.0.0.1:3692";
const events = [];
function record(name, data) {
  events.push({ name, data });
  fs.writeFileSync("reports/acceptance.json", JSON.stringify(events, null, 2));
  console.log(name);
}
async function login(browser, baseURL, who) {
  const c = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  const p = await c.newPage();
  p.setDefaultTimeout(25000);
  await p.goto("/login");
  await p.getByLabel("Email").fill(who + "@knowledge.test");
  await p.getByLabel("Password").fill(fs.readFileSync("reports/" + who + ".pass", "utf8").trim());
  await p.getByRole("button", { name: /sign in/i }).click();
  await p.waitForURL(baseURL + "/");
  return p;
}
async function audit(p, name) {
  await p.waitForLoadState("networkidle");
  const result = await new Axe({ page: p })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  record(name, {
    overflow: await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    violations: result.violations.map((x) => [x.id, x.nodes.length, x.nodes[0].target]),
  });
  await p.screenshot({ path: "reports/" + name + ".png" });
}
async function start(p, path, button) {
  await p.goto(path);
  await p
    .getByRole("button", { name: button, exact: true })
    .or(p.getByRole("link", { name: "Resume practice", exact: true }))
    .first()
    .click();
  await p.waitForURL(/\/practice\//);
  return p.url().split("/").pop();
}
async function submit(p) {
  const resp = p.waitForResponse((r) => r.url().endsWith("/submit"));
  await p.getByRole("button", { name: "Submit answers", exact: true }).click();
  await p.getByRole("button", { name: "Submit and see results" }).click();
  const s = await (await resp).json();
  await p.getByRole("heading", { name: "Raw score" }).waitFor();
  return s.result;
}
async function run(browser) {
  const bare = await browser.newContext({ baseURL: learner });
  assert.equal((await bare.request.get("/api/v1/reading/tests")).status(), 401);
  const p = await login(browser, learner, process.env.ATLAS_PREVIEW_ACCOUNT ?? "learner");
  const get = async (path) => {
    const r = await p.request.get("/api/v1/" + path);
    assert.equal(r.status(), 200, path);
    return r.json();
  };
  const papers = await get("reading/tests?limit=100"),
    listen = await get("listening/exercises?limit=100");
  const sample = listen.find((s) => s.id === "family-l1");
  for (const url of ["assets/" + sample.asset + "/content?page=11", "assets/" + sample.audio + "/content"]) {
    assert.equal(
      (await bare.request.get("/api/v1/" + url, { headers: { range: "bytes=0-12" } })).status(),
      401,
    );
  }
  for (const n of [98, 118, 119])
    assert.equal(
      (await p.request.get("/api/v1/assets/" + sample.asset + "/content?page=" + n)).status(),
      404,
    );
  record("access", { papers: papers.length, listen: listen.length, protected: true });
  await p.goto("/reading");
  await p.getByText("Cambridge 21 · Academic Reading 1", { exact: true }).first().waitFor();
  await audit(p, "reading");
  await p.getByRole("combobox", { name: /Module/ }).selectOption({ label: "General Training Reading" });
  assert.equal(await p.getByText(/Academic Reading 1/).count(), 0);
  await p.getByRole("combobox", { name: /Question type/ }).selectOption({ label: "Matching headings" });
  await p
    .getByText(/Cambridge 3 · General Training Reading A/)
    .first()
    .waitFor();
  const paper = await start(p, "/reading/family-a1", "Start full paper");
  const img = p.locator("figure img").first();
  await img.waitFor();
  await expect.poll(() => img.evaluate((e) => e.naturalWidth), { timeout: 20000 }).toBeGreaterThan(500);
  const detail = await get("practice/" + paper);
  assert.equal(detail.content.length, 3);
  assert.doesNotMatch(JSON.stringify(detail.content), /"(transcript|answer|key_text)":/);
  record("academic", { pages: detail.content.map((s) => s.allowed_pages.length) });
  const gt = await start(p, "/reading/workplace-leave-v1", "Start practice");
  const sets = p.getByRole("region", { name: "Questions" }).locator("fieldset");
  for (const [i, value] of ["FALSE", "TRUE", "FALSE", "NOT GIVEN", "TRUE", "FALSE"].entries())
    await sets.nth(i).getByText(value, { exact: true }).click();
  const result = await submit(p);
  assert.equal(result.raw, 6);
  assert.equal((await get("practice/" + gt)).submission.result.raw, 6);
  record("workplace", { score: result.raw });
  await p.goto("/listening");
  await p
    .getByText(/Listening 1 · All four parts/)
    .first()
    .waitFor();
  await audit(p, "listening");
  const id = await start(p, "/listening/family-l1", "Start practice");
  const audio = p.locator("audio").first();
  await audio.waitFor({ state: "attached" });
  await expect.poll(() => audio.evaluate((a) => a.duration), { timeout: 20000 }).toBeGreaterThan(1200);
  await audio.evaluate(async (a) => {
    a.muted = true;
    await a.play();
    a.currentTime = 150;
  });
  await expect.poll(() => audio.evaluate((a) => a.currentTime), { timeout: 20000 }).toBeGreaterThan(150);
  await audio.evaluate((a) => a.pause());
  assert.doesNotMatch(
    JSON.stringify((await get("practice/" + id)).content),
    /"(answer|key_text|transcript)":/,
  );
  await p
    .getByRole("region", { name: "Questions" })
    .getByRole("textbox")
    .first()
    .fill(process.env.ATLAS_SAMPLE_RESPONSE);
  const score = await submit(p);
  assert.equal(score.raw, 1);
  assert.equal(score.maximum, 40);
  assert.ok(score.transcripts[0].transcript.length > 5000);
  record("audio playback, seek and scoring", { raw: score.raw, maximum: score.maximum, script: true });
  const extra = await start(p, "/reading/family-ac19-1", "Start full paper");
  assert.equal((await get("practice/"+extra)).content.length,3);
  for(const n of [1,2,3,4]){
    const part = await start(p, "/listening/family-c19-t1-p"+n, "Start practice");
    const [section]=(await get("practice/"+part)).content;
    assert.equal(section.groups[0].first,n*10-9);
    assert.equal(section.groups.at(-1).last,n*10);
    assert.doesNotMatch(JSON.stringify(section), /"(answer|key_text|transcript)":/);
    const clip=p.locator("audio").first();
    await expect.poll(()=>clip.evaluate(a=>a.duration),{timeout:20000}).toBeGreaterThan(300);
    await clip.evaluate(async a=>{a.muted=true;await a.play();a.currentTime=125;});
    await expect.poll(()=>clip.evaluate(a=>a.currentTime)).toBeGreaterThan(125);
    record("Native part "+n,true);
  }
  for (const key of ["depots","return"]) {
    await p.goto("/writing/atlas-academic-"+key+"-v1");
    await expect.poll(()=>p.locator("main img").first().evaluate(el=>el.naturalWidth),{timeout:20000}).toBe(1440);
    record(key,true);
  }
  await p.goto("/writing?task=1&module=Academic&visual=map");
  await p.locator("main li a").first().click();
  await expect
    .poll(
      () =>
        p
          .locator("main img")
          .first()
          .evaluate((el) => el.naturalWidth),
      { timeout: 20000 },
    )
    .toBeGreaterThan(100);
  record("map", true);
  await p.goto("/speaking");
  await p.getByText("Books and reading", { exact: true }).first().waitFor();
  await audit(p, "speaking");
  const talk = await start(p, "/speaking", "Books and reading");
  assert.equal((await get("practice/" + talk)).selection.length, 3);
  record("speaking linked", true);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto("/reading");
  await p
    .getByText(/Academic Reading 1/)
    .first()
    .waitFor();
  await audit(p, "mobile-reading");
  const second = await login(browser, learner, "second");
  assert.equal((await second.request.get("/api/v1/practice/" + gt)).status(), 404);
  assert.equal((await second.request.get("/api/v1/reading/tests/family-a1")).status(), 200);
  record("family", true);
  const owner = await login(browser, admin, "owner");
  await owner.getByText("Reading and Listening coverage").waitFor();
  await audit(owner, "admin");
  const data = await (await owner.request.get("/api/admin/overview")).json();
  assert.equal(data.coverage.candidates.length, 22);
  assert.equal(data.coverage.academic.parts,4);
  assert.equal(data.coverage.academic.scenarios,10);
  record("admin counts", data.coverage.sections);
}
(async () => {
  const b = await chromium.launch();
  try {
    await run(b);
  } catch (e) {
    for (const c of b.contexts())
      for (const p of c.pages())
        await p.screenshot({ path: "reports/failure-" + p.url().split("/").pop() + ".png" }).catch(() => {});
    throw e;
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
