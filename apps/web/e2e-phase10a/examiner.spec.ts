import { expect, test } from "@playwright/test";
import { accessible, api, deviceVoice, open, signIn, spoken } from "./helpers";

type Interview = { id: string; practice: string; part: number; phase: string; question: number; parts: { questions: string[]; recording: unknown }[] };
const current = (url: string) => url.split("/").at(-1) as string;

test("guided practice: help, one recording across the questions, save, recover, feedback", async ({ page }) => {
  test.setTimeout(150_000); // a whole interview with five accessibility checks; each step keeps its own limit
  await deviceVoice(page, [{ lang: "en-US", localService: true, name: "Near" }, { lang: "en-GB", localService: false, name: "Cloud" }]);
  await signIn(page, "speaker");
  await page.goto("/speaking");
  await page.getByRole("link", { name: "Open the examiner" }).click();
  await expect(page.getByRole("radio", { name: /Guided practice/ })).toBeChecked();
  await accessible(page, "lobby");
  await page.getByRole("button", { name: "Start the interview" }).click();
  await page.waitForURL(/\/speaking\/examiner\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Help for Part 1" })).toBeVisible();
  await accessible(page, "part introduction");
  await page.getByRole("button", { name: "Begin Part 1" }).click();
  await expect(page.getByText(/^Question 1 of/)).toBeVisible();
  // Only a voice on this device is used, and what it says is on the screen.
  const heading = page.getByRole("heading", { level: 1 });
  await expect(async () => expect((await spoken(page)).at(-1)).toBe(`Near: ${await heading.innerText()}`)).toPass();
  // Nothing records until the learner says so.
  await expect(page.getByText("Recording", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Start recording" }).click();
  await expect(page.getByText("Recording", { exact: true }).first()).toBeVisible();
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Next question" }).click();
  await expect(page.getByText(/^Question 2 of/)).toBeVisible();
  // Guided practice leaves time to think: the learner continues the recording.
  await page.getByRole("button", { name: "Continue recording" }).click();
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "Ask me a follow-up question" }).click();
  await expect(page.getByText("Follow-up question", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Continue recording" }).click();
  await page.waitForTimeout(700);
  for (;;) {
    const next = page.getByRole("button", { name: "Next question" });
    if (!(await next.isVisible())) break;
    const before = await page.getByText(/^(Question \d|Follow-up)/).first().innerText();
    await next.click();
    await expect(page.getByText(before, { exact: true })).toHaveCount(0);
  }
  await accessible(page, "recording");
  await page.getByRole("button", { name: "Finish Part 1" }).click();
  await expect(page.getByText("Listen back first if you like. Nothing is stored until you save.")).toBeVisible();
  const id = current(page.url());
  expect((await api<Interview>(page, "GET", `speaking/interviews/${id}`)).parts[0].recording).toBeNull();
  await page.getByRole("button", { name: "Save and go on" }).click();
  await expect(page.getByRole("button", { name: "Begin Part 2" })).toBeVisible();

  // Part 2: the minute belongs to the server, so a reload does not restart it.
  await page.getByRole("button", { name: "Begin Part 2" }).click();
  await expect(page.getByRole("heading", { name: "Time to prepare", exact: true })).toBeVisible();
  await page.getByLabel("Notes").fill("harbour, early, friends");
  await page.waitForTimeout(3000);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Time to prepare", exact: true })).toBeVisible();
  const left = Number((await page.getByRole("timer").innerText()).split(":")[1]);
  expect(left).toBeLessThan(58);
  await expect(page.getByLabel("Notes")).toHaveValue("harbour, early, friends");
  await accessible(page, "preparation");
  await page.getByRole("button", { name: "I am ready now" }).click();
  await page.getByRole("button", { name: "Start recording" }).click();
  await page.waitForTimeout(3300);
  await expect(page.getByText("Aim for at least one minute.")).toBeVisible();
  await page.getByRole("button", { name: "Finish my talk" }).click();
  await page.getByRole("button", { name: "Save and go on" }).click();
  await page.getByRole("button", { name: "Begin Part 3" }).click();
  await expect(page.getByText(/^Question 1 of/)).toBeVisible();
  for (let next = page.getByRole("button", { name: "Next question" }); await next.isVisible(); ) {
    const before = await page.getByText(/^Question \d/).innerText();
    await next.click();
    await expect(page.getByText(before, { exact: true })).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Go on without a recording" }).click();
  await expect(page.getByRole("heading", { name: "Interview finished" })).toBeVisible();
  await expect(page.getByText("No recording, so no feedback for this part.")).toBeVisible();
  await expect(page.getByRole("radio", { name: "Part 1" })).toBeChecked();
  await accessible(page, "finished");
  await page.getByRole("button", { name: /Local reviewer only|Keep this recording local|Get feedback/ }).first().click();
  await expect(page).toHaveURL(/\/assessments\//);
});

test("mock interview: no help, saved by itself, failed upload kept, ending keeps what was saved", async ({ browser }) => {
  const page = await open(browser, { permissions: ["microphone"] });
  await signIn(page, "learner");
  await page.goto("/speaking/examiner");
  await page.getByRole("radio", { name: /Mock interview/ }).check();
  await page.getByRole("button", { name: "Start the interview" }).click();
  await page.waitForURL(/\/speaking\/examiner\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: /Help for/ })).toHaveCount(0);
  // This browser has no voice: everything still works, as text.
  await expect(page.getByText("Your browser has no English voice of its own, so questions are shown as text only.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Voice/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Begin Part 1" }).click();
  await page.getByRole("button", { name: "Start recording" }).click();
  await page.waitForTimeout(3300);
  for (let n = 2; await page.getByRole("button", { name: "Next question" }).isVisible(); n++) {
    await page.getByRole("button", { name: "Next question" }).click();
    await expect(page.getByText(new RegExp(`^Question ${n} of`))).toBeVisible();
    await expect(page.getByText("Recording", { exact: true }).first()).toBeVisible(); // it goes on by itself
  }
  await page.route("**/api/v1/recordings?*", (r) => r.abort());
  await page.getByRole("button", { name: "Finish Part 1" }).click();
  await expect(page.getByText("Your recording is still here; nothing is lost.")).toBeVisible();
  // Leaving now would lose it, so the page asks.
  await page.getByRole("button", { name: "Leave" }).click();
  await expect(page.getByRole("dialog", { name: "Leave without saving?" })).toBeVisible();
  await page.getByRole("button", { name: "Stay" }).click();
  await page.unroute("**/api/v1/recordings?*");
  await page.getByRole("button", { name: "Try saving again" }).click();
  await expect(page.getByRole("button", { name: "Begin Part 2" })).toBeVisible();
  await page.getByRole("button", { name: "End the interview here" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "End interview" }).click();
  await expect(page.getByRole("heading", { name: "Interview finished" })).toBeVisible();
  const shown = (await page.locator("main").innerText()).toLowerCase();
  expect(shown).not.toMatch(/band \d/); // no estimate before one is asked for
  await page.context().close();
});

test("a blocked microphone is explained and practice goes on", async ({ browser }) => {
  const page = await open(browser, { permissions: [] });
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotAllowedError"));
  });
  await signIn(page, "mobile");
  await page.goto("/speaking/examiner");
  await page.getByRole("button", { name: "Start the interview" }).click();
  await page.getByRole("button", { name: "Begin Part 1" }).click();
  await page.getByRole("button", { name: "Start recording" }).click();
  await expect(page.getByText("Microphone access was blocked.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Next question" }).click();
  await expect(page.getByText(/^Question 2 of/)).toBeVisible();
  await page.context().close();
});

test("a lost connection neither discards a recording nor leaves the microphone on", async ({ browser }) => {
  const page = await open(browser, { permissions: ["microphone"] });
  await page.addInitScript(() => {
    const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const s = await ask(c);
      (window as unknown as { mic: MediaStreamTrack[] }).mic = s.getTracks();
      return s;
    };
  });
  const microphone = () => page.evaluate(() => (window as unknown as { mic: MediaStreamTrack[] }).mic.map((t) => t.readyState));
  await signIn(page, "mobile");
  await page.goto("/speaking/examiner");
  await page.getByRole("button", { name: "Start the interview" }).click();
  await page.getByRole("button", { name: "Begin Part 1" }).click();
  await page.getByRole("button", { name: "Start recording" }).click();
  await page.waitForTimeout(3300);
  // Another window moved on (409), so the page asks for the interview again, and that request fails.
  const one = "**/api/v1/speaking/interviews/*";
  let asked = 0;
  await page.route(`${one}/move`, (r) => r.fulfill({ status: 409, json: { status: 409, error: "The interview has moved on" } }));
  await page.route(one, (r) => { asked++; return r.abort(); });
  await page.getByRole("button", { name: "Next question" }).click();
  await expect.poll(() => asked).toBeGreaterThan(0);
  await expect(page.getByText("This interview cannot be opened")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Continue recording" }).or(page.getByRole("button", { name: "Pause" }))).toBeVisible();
  // Ending fails: the dialog says so and what was said is still there.
  await page.route(`${one}/end`, (r) => r.abort());
  await page.getByRole("button", { name: "End the interview here" }).click();
  const dialog = page.getByRole("dialog", { name: "End this interview?" });
  await dialog.getByRole("button", { name: "End interview" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  expect(await microphone()).toEqual(["live"]); // paused, and the page shows it
  await page.unroute(`${one}/end`);
  await page.unroute(`${one}/move`);
  await page.unroute(one);
  await dialog.getByRole("button", { name: "End interview" }).click();
  await expect(page.getByRole("heading", { name: "Interview finished" })).toBeVisible();
  expect(await microphone()).toEqual(["ended"]);
  await page.context().close();
});
