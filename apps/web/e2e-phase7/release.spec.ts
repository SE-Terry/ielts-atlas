/**
 * Phase 7.1 release checks against the isolated release candidate (a migrated copy of the
 * production catalogue and published library, synthetic learners only). Brief §19 scenarios
 * 8, 9, 12, 13, 19–22, 27–34.
 */
import { expect, type Page, test } from "@playwright/test";
import { newLearner, signIn } from "./helpers";

const BASE = process.env.ATLAS_P7_BASE_URL ?? "http://127.0.0.1:3700";
const PUBLIC = "https://ieltsatlas.vercel.app/";

type Activity = { id: string; kind: string; skill: string | null; required: boolean; title: string; detail: string | null; ref: { id: string | null; resource?: string; page?: number } };
type Plan = { days: { activities: Activity[] }[] };

async function api<T>(page: Page, method: "GET" | "PUT" | "POST", path: string, data?: unknown): Promise<T> {
  const r = await page.request.fetch(`/api/v1/${path}`, { method, headers: { origin: BASE }, data });
  expect(r.status(), `${method} ${path}: ${(await r.text()).slice(0, 200)}`).toBe(200);
  return (await r.json()) as T;
}
const all = (p: Plan) => p.days.flatMap((d) => d.activities);

test("8, 12, 13: a textbook-guided learner gets a published book that opens at a verified unit, plus Writing and Speaking", async ({ page }) => {
  await signIn(page, await newLearner("book"));
  await api(page, "PUT", "learning/profile", { style: "textbook", level: "building", minutes: 45, days: [1, 2, 3, 4, 5, 6, 7], target: 6, module: "Academic", onboarding: { status: "completed", step: 5 } });
  const plan = await api<Plan>(page, "POST", "learning/plan", {});
  const acts = all(plan);
  expect(acts.some((a) => a.required && a.kind === "writing_practice")).toBe(true);
  expect(acts.some((a) => a.required && a.kind === "speaking_practice")).toBe(true);
  const book = acts.find((a) => a.kind === "textbook_study" && a.ref.page);
  expect(book, "a textbook study item with a verified unit start").toBeTruthy();
  if (!book?.ref.id || !book.ref.page) return;
  expect(book.detail).toContain(`page ${book.ref.page}`);
  // The book is really published, and the planned page is one of its unit starts.
  const shelf = await api<{ id: string; resources: { id: string; pages: number[]; sections?: Record<string, string> }[] }[]>(page, "GET", "textbooks");
  const doc = shelf.find((b) => b.id === book.ref.id)?.resources.find((r) => r.id === book.ref.resource);
  expect(doc?.sections?.[String(book.ref.page)]).toBeTruthy();
  // Start from the plan opens the authenticated reader at that page.
  const started = await api<{ href: string }>(page, "POST", `learning/activities/${book.id}`, { action: "start" });
  expect(started.href).toBe(`/textbooks/${book.ref.id}/reader`);
  await page.goto(started.href);
  await expect(page.getByLabel("Go to unit or lesson")).toHaveValue(String(book.ref.page));
  const after = await api<{ id: string; position: { resource?: string; page?: number } }[]>(page, "GET", "textbooks");
  expect(after.find((b) => b.id === book.ref.id)?.position).toMatchObject({ resource: book.ref.resource, page: book.ref.page });
  const pdf = await page.request.get(`/api/v1/assets/${book.ref.resource}/content?page=${book.ref.page}`);
  expect(pdf.status()).toBe(200);
});

test("9: an 'only my focus skills' learner gets no required practice in other skills", async ({ page }) => {
  await signIn(page, await newLearner("focus"));
  await api(page, "PUT", "learning/profile", { focus: ["reading"], emphasis: "focus", minutes: 60, days: [1, 2, 3, 4, 5], style: "practice" });
  const plan = await api<Plan>(page, "POST", "learning/plan", {});
  const practice = all(plan).filter((a) => a.required && a.kind.endsWith("_practice"));
  expect(practice.length).toBeGreaterThan(0);
  for (const a of practice) expect(a.skill).toBe("reading");
});

test("22, 27, 34: anonymous requests reach no learning data or protected media", async ({ page, request }) => {
  await signIn(page, await newLearner("media"));
  const shelf = await api<{ resources: { id: string; mime: string }[] }[]>(page, "GET", "textbooks");
  const audio = shelf.flatMap((b) => b.resources).find((r) => r.mime.startsWith("audio/"));
  const doc = shelf.flatMap((b) => b.resources).find((r) => r.mime === "application/pdf");
  for (const path of ["learning/plan", "learning/profile", "learning/review", "learning/readiness", "learning/evidence", "learning/diagnostics", "textbooks"])
    expect((await request.get(`/api/v1/${path}`, { maxRedirects: 0 })).status(), path).toBe(401);
  for (const id of [audio?.id, doc?.id].filter(Boolean)) {
    const r = await request.get(`/api/v1/assets/${id}/content`, { headers: { range: "bytes=0-15" }, maxRedirects: 0 });
    expect(r.status()).toBe(401);
  }
  // Social-preview crawlers get the branding assets, nothing else.
  const bot = { "user-agent": "facebookexternalhit/1.1" };
  expect((await request.get(`/api/v1/assets/${doc?.id}/content`, { headers: bot, maxRedirects: 0 })).status()).toBe(401);
  expect((await request.get("/learning", { headers: bot, maxRedirects: 0 })).status()).toBe(307);
});

test("28–33: public entry metadata is generic, absolute and HTTPS; the image is anonymous", async ({ request }) => {
  const login = await request.get("/login");
  expect(login.status()).toBe(200);
  const html = await login.text();
  const meta = (key: string) => html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1];
  expect(meta("og:title")).toBe("IELTS Atlas — Your Passport to IELTS Success");
  expect(meta("og:site_name")).toBe("IELTS Atlas");
  // Next.js writes the site URL without its trailing slash; both forms are the same address.
  expect(meta("og:url")?.replace(/\/?$/, "/")).toBe(PUBLIC);
  expect(meta("og:image")).toBe(`${PUBLIC}og-image.jpg`);
  expect(meta("og:image:width")).toBe("1200");
  expect(meta("og:image:height")).toBe("630");
  expect(meta("og:image:type")).toBe("image/jpeg");
  expect(meta("og:image:alt")).toMatch(/passport/i);
  expect(meta("twitter:card")).toBe("summary_large_image");
  expect(meta("twitter:image")).toBe(`${PUBLIC}og-image.jpg`);
  expect(html).toMatch(/<link rel="canonical" href="https:\/\/ieltsatlas\.vercel\.app\/?"/);
  expect(html).toMatch(/<link rel="apple-touch-icon" href="https:\/\/ieltsatlas\.vercel\.app\/apple-touch-icon\.png"/);
  for (const secret of ["ts.net", "9443", "/api/admin", "127.0.0.1", "example.test", "/mnt/", "atlas_p7"]) expect(html).not.toContain(secret);
  const image = await request.get("/og-image.jpg", { maxRedirects: 0 });
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toBe("image/jpeg");
  const bytes = await image.body();
  // JPEG baseline frame header: height then width.
  const sof = bytes.indexOf(Buffer.from([0xff, 0xc0]));
  expect([bytes.readUInt16BE(sof + 7), bytes.readUInt16BE(sof + 5)]).toEqual([1200, 630]);
  expect((await request.get("/apple-touch-icon.png", { maxRedirects: 0 })).status()).toBe(200);
  expect((await request.get("/icon.svg", { maxRedirects: 0 })).status()).toBe(200);
  expect((await request.get("/og-image.jpg/private", { maxRedirects: 0 })).status()).toBe(307);
});
