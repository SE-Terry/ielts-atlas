import { expect, test } from "@playwright/test";
import { accessible, account, api, fits, open, SHOTS, signIn } from "./helpers";

test("tutor: progress, then an answer with checked sources, rename, reload, delete", async ({ page }) => {
  await signIn(page, "fresh");
  await page.goto("/tutor");
  await page.getByLabel("Your question").fill("How should I organise a discussion essay?");
  await page.keyboard.press("Control+Enter");
  await expect(page).toHaveURL(/\/tutor\?c=/);
  await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  // No text before it is checked, and the page says so instead of pretending to write.
  await expect(page.getByText("The whole answer appears at once, when its sources have been checked.")).toBeVisible();
  await expect(page.locator("article .prose-reading")).toHaveCount(0);
  // A reload in the middle finds the same answer again.
  await page.reload();
  await expect(page.getByText("This is AI advice, not official IELTS advice.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/scripted tutor answer/).first()).toBeVisible();
  await expect(page.getByText("[R99]")).toHaveCount(0);
  await accessible(page, "conversation");

  await page.getByRole("button", { name: "Rename" }).click();
  await page.getByLabel("Conversation name").fill("Essay structure");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("navigation", { name: "Conversations" }).getByRole("link", { name: "Essay structure" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Rename" })).toBeFocused();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete conversation" }).click();
  await expect(page).toHaveURL(/\/tutor$/);
  await expect(page.getByRole("link", { name: "Essay structure" })).toHaveCount(0);
});

test("tutor: stop, answer again, and a dictionary question answered without a model", async ({ page }) => {
  await signIn(page, "mobile");
  await page.goto("/tutor");
  await page.getByLabel("Your question").fill("Explain topic sentences to me.");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByText("You stopped this answer. It still counts as one of today's questions.")).toBeVisible();
  await page.getByRole("button", { name: "Answer again" }).click();
  await expect(page.getByText("This is AI advice, not official IELTS advice.")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("article")).toHaveCount(1); // the same question, not a second one
  await page.getByLabel("Your question").fill("What does meticulous mean?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText("Looked up in the dictionary, without AI.")).toBeVisible();
  await expect(page.getByText("Checked source").last()).toBeVisible();
});

test("entry points open the tutor on the right record", async ({ page }) => {
  await signIn(page, "learner");
  // Assessment report (the scripted worker has finished it).
  await expect(async () => {
    const list = await api<{ id: string; status: string }[]>(page, "GET", "assessments?limit=5");
    expect(list.filter((a) => /complete/.test(a.status)).length).toBeGreaterThan(0);
  }).toPass({ timeout: 40_000 });
  const [report] = (await api<{ id: string; status: string }[]>(page, "GET", "assessments?limit=5")).filter((a) => /complete/.test(a.status));
  await page.goto(`/assessments/${report.id}`);
  await page.getByRole("link", { name: "Ask about this feedback" }).click();
  await expect(page).toHaveURL(/about=assessment/);
  await expect(page.getByRole("button", { name: "Stop using this record" })).toBeVisible();
  await page.getByRole("heading", { name: "You could ask" }).waitFor();
  await accessible(page, "tutor with a record");
  await page.locator("section[aria-label=Conversation] ul button").first().click();
  await expect(page.getByText("This is AI advice, not official IELTS advice.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("region", { name: "Sources of this answer" }).getByText("AI estimate", { exact: true }).first()).toBeVisible();

  // One wrong answer in a Reading result.
  const [session] = (await api<{ id: string; skill: string; status: string; exam?: string | null }[]>(page, "GET", "practice?limit=20")).filter((s) => s.skill === "reading" && s.status === "completed" && !s.exam);
  await page.goto(`/practice/${session.id}`);
  await expect(page.getByRole("link", { name: "Ask about these results" })).toBeVisible();
  await page.getByRole("link", { name: /^Explain/ }).first().click();
  await expect(page).toHaveURL(/about=practice.*item=/);
  await expect(page.getByText("read only by the AI on this server")).toBeVisible();
  // Its study note can be read at once, and says how exactly the evidence is known.
  const note = page.getByRole("region", { name: "About this question" });
  await expect(note).toBeVisible();
  await expect(note.getByText("No person has checked this note yet", { exact: false })).toBeVisible();
  await accessible(page, "study note");

  // A word, a textbook page, the plan.
  const [word] = (await api<{ id: string; word: string }[]>(page, "GET", "vocabulary?q=analyse&limit=1"));
  await page.goto(`/vocabulary/${encodeURIComponent(word.id)}`);
  await page.getByRole("link", { name: "Ask about this word" }).click();
  await expect(page.locator("section[aria-label=Conversation]").getByText(`“${word.word}”`).first()).toBeVisible();
  await page.goto("/learning");
  await page.getByRole("link", { name: "Talk about my plan" }).click();
  await expect(page.locator("section[aria-label=Conversation]").getByText("Your study plan")).toBeVisible();
  const books = await api<{ id: string }[]>(page, "GET", "textbooks");
  await page.goto(`/textbooks/${books[0].id}/reader`);
  await page.getByRole("link", { name: "Ask about this page" }).click();
  await expect(page).toHaveURL(/about=textbook.*page=/);
  await expect(page.getByText("read only by the AI on this server")).toBeVisible();

  // Someone else's record is refused in words.
  await page.goto("/tutor?about=assessment&id=00000000-0000-4000-8000-000000000000");
  await expect(page.getByText("This record cannot be opened in the tutor")).toBeVisible();
});

test("an exam section closes the tutor in every tab of that learner only", async ({ browser }) => {
  const page = await open(browser);
  await signIn(page, "sitter");
  await page.goto("/tutor");
  await expect(page.getByLabel("Your question")).toBeVisible();
  const exam = await page.context().newPage();
  await exam.goto("/exams");
  const ready = "a mock exam is ready for you";
  const e = await api<{ id: string }>(exam, "POST", "exams", { request: crypto.randomUUID(), kind: "reading", tier: "exam" });
  await page.getByLabel("Your question").fill("How should I start?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText(ready, { exact: false }).first()).toBeVisible();
  await api(exam, "POST", `exams/${e.id}/sections/0/start`, {});
  await page.goto("/speaking");
  await expect(page.getByRole("link", { name: "Open the examiner" })).toHaveCount(0);
  await page.goto("/tutor");
  // Refused by the server too, not only by a hidden box.
  const refused = await api<{ error: string }>(page, "POST", "tutor/messages", { message: "What is the answer to question 3?" }, 409);
  expect(refused.error).toContain("while a section of your mock exam is running");
  await expect(page.getByText("The tutor is closed during your mock exam")).toBeVisible();
  await accessible(page, "closed tutor");
  await page.goto("/speaking/examiner");
  await expect(page.getByText("Closed during your mock exam")).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "A good next step" })).toHaveCount(0);
  const other = await open(browser);
  await signIn(other, "owner");
  await other.goto("/tutor");
  await expect(other.getByLabel("Your question")).toBeVisible();
  await api(exam, "POST", `exams/${e.id}/end`, {});
  await page.goto("/tutor");
  await expect(page.getByLabel("Your question")).toBeVisible();
  await page.context().close();
  await other.context().close();
});

test("coaching: one step with its evidence; accepting, planning and dismissing", async ({ page }) => {
  await signIn(page, "learner");
  await page.goto("/");
  const card = page.getByRole("region", { name: "A good next step" });
  await expect(card.getByRole("article")).toHaveCount(1); // one focused step; others stay closed
  await card.getByText("Why this?").first().click();
  await expect(card.getByText(/Your own work|AI estimate/).first()).toBeVisible();
  await accessible(page, "overview");
  await page.screenshot({ path: `${SHOTS}overview-with-evidence.png`, fullPage: true });
  const title = await card.getByRole("heading", { level: 3 }).first().innerText();
  const planned = async () => (await api<{ days: { activities: unknown[] }[] }>(page, "GET", "learning/plan")).days.flatMap((d) => d.activities).length;
  const before = await planned();
  await card.getByRole("button", { name: "Not now" }).first().click();
  await expect(card.getByRole("heading", { level: 3 }).first()).not.toHaveText(title);
  expect(await planned()).toBe(before);
  const add = card.getByRole("button", { name: "Add to my plan" }).first();
  if (await add.isVisible()) {
    await add.click();
    await expect(card.getByRole("status")).toContainText("Added to today"); // not the message of the step put aside before
    expect(await planned()).toBe(before + 1);
  }
});

const seen = { v: 1, unofficial: true, partial: true, disagreement: true, pronunciationLimited: false, reviewers: [{ provider: "gemini", originalAvailable: true, received: ["text"], visual: "withheld", canVerifyVisual: false }, { provider: "local", originalAvailable: true, received: ["text", "structured"], visual: "supplied", canVerifyVisual: true }] };
test("a report says what each reviewer was given, from the shared disclosure", async ({ page }) => {
  await signIn(page, "learner");
  const [report] = (await api<{ id: string; status: string }[]>(page, "GET", "assessments?limit=5")).filter((a) => /complete/.test(a.status));
  // Phase 10B fills this field; here its contract stands in, in this browser only.
  let disclosure: object | undefined = seen;
  await page.route(`**/api/v1/assessments/${report.id}`, async (r) => {
    const response = await r.fetch();
    await r.fulfill({ response, json: { ...(await response.json()), area: "Academic Writing Task 1", disclosure } });
  });
  await page.goto(`/assessments/${report.id}`);
  const box = page.getByRole("region", { name: "What the reviewers were given" });
  await expect(box.getByText("held back", { exact: false })).toBeVisible();
  await expect(box.getByText("It did not see the picture", { exact: false })).toBeVisible();
  await expect(box.getByText("this report is incomplete", { exact: false })).toBeVisible();
  await expect(page.getByText("not an official IELTS examiner score", { exact: false }).first()).toBeVisible();
  await accessible(page, "report with disclosure");
  await page.screenshot({ path: `${SHOTS}report-disclosure.png` });
  disclosure = undefined;
  await page.goto(`/assessments/${report.id}`);
  await expect(box.getByText("was not recorded for this report", { exact: false })).toBeVisible();
});

test("a finished mock shows its results, weak points and next steps", async ({ page }) => {
  await signIn(page, "learner");
  const [exam] = await api<{ id: string }[]>(page, "GET", "exams?limit=5");
  await page.goto(`/exams/${exam.id}`);
  const review = page.getByRole("region", { name: "What to work on after this mock" });
  await expect(review).toBeVisible();
  await expect(review.getByRole("article").first()).toBeVisible();
  await accessible(page, "exam results");
  await page.screenshot({ path: `${SHOTS}mock-review.png`, fullPage: true });
  await review.getByRole("link", { name: "Talk this mock through with the tutor" }).click();
  await expect(page).toHaveURL(/about=exam/);
});

test("every way evidence can be known is shown for what it is", async ({ browser }) => {
  test.setTimeout(150_000);
  for (const [name, options] of [["desktop-light", { viewport: { width: 1440, height: 900 } }], ["phone-dark", { viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: "dark" }]] as const) {
    const page = await open(browser, options);
    await signIn(page, "learner");
    const [session] = (await api<{ id: string; skill: string; status: string; exam?: string | null }[]>(page, "GET", "practice?limit=20")).filter((s) => s.skill === "reading" && s.status === "completed" && !s.exam);
    const { details } = (await api<{ submission: { result: { details: { id: string }[] } } }>(page, "GET", `practice/${session.id}`)).submission.result;
    const seen = new Set<string>();
    for (const d of details) {
      const { note } = await api<{ note: { method: string; excerpt: string | null } }>(page, "POST", "tutor/context", { context: { type: "practice", id: session.id, item: d.id } });
      if (!note || seen.has(note.method)) continue;
      if (seen.size === 4) break;
      seen.add(note.method);
      await page.goto(`/tutor?about=practice&id=${session.id}&item=${encodeURIComponent(d.id)}`);
      const box = page.getByRole("region", { name: "About this question" });
      await expect(box).toBeVisible();
      await expect(box.locator("blockquote")).toHaveCount(note.excerpt ? 1 : 0);
      if (note.method === "section_level_only") await expect(box.getByText("not the exact sentence", { exact: false })).toBeVisible();
      if (note.method === "absent_not_given") await expect(box.getByText("does not settle the statement", { exact: false })).toBeVisible();
      await fits(page, `${name} ${note.method}`);
      await accessible(page, `${name} ${note.method}`);
      await page.screenshot({ path: `${SHOTS}note-${note.method}-${name}.png`, fullPage: true });
    }
    expect([...seen].sort()).toEqual(["absent_not_given", "exact_substring_match", "lexical_paraphrase_alignment", "section_level_only"]);
    await page.context().close();
  }
});

test("with the switch off nothing new is offered, and the tutor still answers questions", async ({ page }) => {
  await signIn(page, "learner");
  await page.route("**/api/v1/tutor/status", async (r) => {
    const response = await r.fetch();
    await r.fulfill({ response, json: { ...(await response.json()), companion: false } });
  });
  const [report] = await api<{ id: string }[]>(page, "GET", "assessments?limit=5");
  const [exam] = await api<{ id: string }[]>(page, "GET", "exams?limit=5");
  for (const path of ["/", "/speaking", "/learning", `/assessments/${report.id}`, `/exams/${exam.id}`]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("link", { name: /^(Ask about|Explain|Talk about|Talk this|Open the examiner)/ })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /A good next step|What to work on after this mock/ })).toHaveCount(0);
  }
  await page.goto("/tutor");
  await expect(page.getByLabel("Your question")).toBeVisible();
});

test("the portal shows whether the companion works, and no conversation", async ({ browser }) => {
  const page = await open(browser, { baseURL: "http://127.0.0.1:3722" });
  const { email, password } = account("owner");
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await page.goto("/ai");
  await expect(page.getByRole("heading", { name: "Learning companion" })).toBeVisible();
  await expect(page.getByText(/Study notes: package phase10c-edu-v1@a64b1fa17a8f/)).toBeVisible();
  const text = await page.locator("main").innerText();
  expect(text).not.toMatch(/scripted tutor answer|topic sentences|discussion essay|link my ideas/i);
  await accessible(page, "portal");
  await page.screenshot({ path: `${SHOTS}portal-ai.png`, fullPage: true });
  await page.context().close();
});
