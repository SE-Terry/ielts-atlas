/**
 * Every screen of both sites, rendered and measured, against the isolated synthetic preview only
 * (scripts/phase10a-preview.sh db, build, serve). Pictures and a findings file go to AUDIT_OUT, outside Git.
 *   AUDIT_OUT=/private/folder node --import tsx ui-audit/crawl.mts [desktop-light phone-dark …]
 *   ONLY=/writing limits the routes; WORKERS sets how many pages load at once (6).
 */
import { knowsAtlas } from "../e2e/helpers.ts";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { type BrowserContext, chromium, type Page } from "@playwright/test";

const WEB = "http://127.0.0.1:3720", ADMIN = "http://127.0.0.1:3722", DB = "atlas_e2e_d10";
const out = process.env.AUDIT_OUT;
if (!out) throw new Error("Set AUDIT_OUT to a private folder");
mkdirSync(out, { recursive: true });

export const VIEWS = {
  "desktop-light": { width: 1440, height: 900, scheme: "light" },
  "desktop-dark": { width: 1440, height: 900, scheme: "dark" },
  "phone-light": { width: 390, height: 844, scheme: "light", touch: true },
  "phone-dark": { width: 390, height: 844, scheme: "dark", touch: true },
  "narrow-light": { width: 320, height: 640, scheme: "light", touch: true },
  "w375-light": { width: 375, height: 667, scheme: "light", touch: true },
  "w430-light": { width: 430, height: 932, scheme: "light", touch: true },
  "tablet-light": { width: 768, height: 1024, scheme: "light", touch: true },
  "tablet-wide-dark": { width: 1024, height: 768, scheme: "dark", touch: true },
  "landscape-light": { width: 844, height: 390, scheme: "light", touch: true },
  "w1280-light": { width: 1280, height: 800, scheme: "light" },
  "w1920-light": { width: 1920, height: 1080, scheme: "light" },
  "text200-light": { width: 1280, height: 900, scheme: "light", text: 2 },
} as const;
type View = keyof typeof VIEWS;

const sql = (q: string) => execFileSync("docker", ["exec", "atlas-phase7-test", "psql", "-XAtq", "-U", "atlas_p7", "-d", DB, "-c", q], { encoding: "utf8" }).trim();
const V = "(select v from publication)";
const me = `(select id from "user" where email='p10a-learner@atlas.invalid')`;
const id = {
  task1: sql(`select id from prompts where v=${V} and area='Academic Writing Task 1' and ready and visual is not null and asset is not null order by id limit 1`),
  task2: sql(`select id from prompts where v=${V} and area='Academic Writing Task 2' and ready order by id limit 1`),
  cue: sql(`select id from prompts where v=${V} and area='Speaking Part 2' and ready order by id limit 1`),
  reading: sql(`select test_id from sections where v=${V} and area='Academic Reading' and test_id is not null order by test_id limit 1`),
  listening: sql(`select id from sections where v=${V} and area like '%Listening%' and audio is not null order by id limit 1`),
  document: "",
  script: sql(`select id from scripts where v=${V} order by id limit 1`),
  rubric: "",
  word: sql(`select id from vocabulary where v=${V} and word='abandon' limit 1`) || sql(`select id from vocabulary where v=${V} order by id limit 1`),
  practice: sql(`select id from practices where owner=${me} and skill='reading' order by started limit 1`),
  essay: sql(`select id from practices where owner=${me} and skill='writing' limit 1`),
  exam: sql(`select id from exams where owner=${me} limit 1`),
  job: sql(`select id from assessment_jobs where owner=${me} order by created limit 1`),
  exercise: sql("select book_id||'/exercises/'||id from wb_textbook_exercises where published order by id limit 1"),
  user: sql(`select id from "user" where email='p10a-fresh@atlas.invalid'`),
};
const learnerRoutes = () => [
  "/", "/writing", `/writing/${id.task1}`, `/writing/${id.task2}`, "/speaking", `/speaking/${id.cue}`, "/speaking/examiner", "/reading", `/reading/${id.reading}`,
  "/listening", `/listening/${id.listening}`, "/vocabulary", `/vocabulary/${id.word}`, "/vocabulary/deck", "/vocabulary/dictionary", "/vocabulary/review", "/exams", `/exams/${id.exam}`,
  "/textbooks", "/textbooks/mindset-2", "/textbooks/mindset-2/reader", `/textbooks/${id.exercise}`, "/courses", "/courses/foundation", "/workbook/history", "/workbook/review",
  "/library", `/library/documents/${id.document}`, `/library/scripts/${id.script}`, `/library/resources/${id.rubric}`, "/saved", "/learning", "/learning/setup", "/learning/diagnostic",
  "/learning/readiness", "/learning/review", "/learning/roadmap", "/learning/settings", "/assessments", `/assessments/${id.job}`, "/assessments/methodology", "/tutor", "/history", "/progress",
  "/notifications", "/settings", `/practice/${id.practice}`, `/practice/${id.essay}`, "/no-such-page",
];
const LIVE = ["live:writing", "live:reading", "live:listening", "live:speaking", "live:workbook", "live:interview"];
const PORTAL = ["/", "/users", "/users/new", `/users/${id.user}`, "/textbooks", "/textbooks/mindset-2", "/questions/writing", "/questions/speaking", "/questions/vocabulary", "/questions/revision", "/exams", "/courses", "/courses/foundation", "/imports", "/ai", `/ai/${id.job}`, "/system", "/audit", "/settings"];

/** Faults that can be measured in the rendered page. Runs in the browser. */
function measure() {
  const found: string[] = [];
  const say = (kind: string, el: Element, more = "") => {
    const t = (el.getAttribute("aria-label") || el.textContent || el.id || "").trim().replace(/\s+/g, " ").slice(0, 50);
    found.push(`${kind}: <${el.tagName.toLowerCase()}> "${t}" ${more}`.trim());
  };
  const seen = (el: Element) => (el as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().width > 0;
  const hidden = (el: Element) => { const r = el.getBoundingClientRect(); return r.width <= 1 || r.height <= 1; };
  const W = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > W + 1) {
    found.push(`page-overflow: ${document.documentElement.scrollWidth - W}px`);
    for (const el of document.querySelectorAll("main *")) if (seen(el) && el.getBoundingClientRect().right > W + 1 && !el.closest(".overflow-x-auto,.overflow-auto,[data-scroll]")) { say("sticks-out", el, `${Math.round(el.getBoundingClientRect().right - W)}px`); break; }
  }
  const coarse = matchMedia("(pointer: coarse)").matches;
  const controls = [...document.querySelectorAll("a[href],button,select,input:not([type=hidden]),textarea,summary,[role=button],[role=tab]")].filter((e) => seen(e) && !hidden(e));
  for (const el of controls) {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el), inline = el.tagName === "A" && s.display === "inline";
    const label = el.closest("label")?.getBoundingClientRect();
    if (!inline && Math.max(r.height, label?.height ?? 0) < (coarse ? 40 : 24)) say("small-target", el, `${Math.round(r.width)}x${Math.round(r.height)}`);
    if (/^(BUTTON|A|SUMMARY)$/.test(el.tagName) && !inline && el.scrollWidth > el.clientWidth + 1 && s.overflowX !== "visible" && s.textOverflow !== "ellipsis") say("clipped-label", el, `${el.scrollWidth}>${el.clientWidth}`);
    if (el.tagName === "SELECT") {
      if (s.appearance !== "none") say("browser-arrow", el);
      const c = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
      c.font = s.font;
      const text = c.measureText((el as HTMLSelectElement).selectedOptions[0]?.text ?? "").width, room = r.width - Number.parseFloat(s.paddingLeft) - Number.parseFloat(s.paddingRight) - 2;
      if (text > room + 1 && r.width < 220) say("long-value", el, `${Math.round(text)}>${Math.round(room)}`);
    }
    if (!(el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.textContent?.trim() || (el as HTMLInputElement).labels?.length || el.getAttribute("title") || (el as HTMLInputElement).placeholder)) say("no-name", el, el.outerHTML.slice(0, 90));
  }
  // Buttons that lie on each other, outside dialogs.
  const solid = controls.filter((e) => !e.closest("nav,header,footer,.fixed,.sticky") && getComputedStyle(e).position === "static");
  for (let i = 0; i < Math.min(solid.length, 250); i++) for (let j = i + 1; j < Math.min(solid.length, i + 8); j++) {
    const a = solid[i], b = solid[j];
    if (a.contains(b) || b.contains(a)) continue;
    const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
    if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 2 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 2) say("overlap", a, `with "${b.textContent?.trim().slice(0, 30)}"`);
  }
  // Narrow text columns and one-word-per-line headings.
  for (const el of document.querySelectorAll("main h1,main h2,main h3,main p,main dd,main dt")) if (seen(el) && (el.textContent?.trim().length ?? 0) > 24 && el.getBoundingClientRect().width < 90 && !hidden(el)) say("narrow-text", el, `${Math.round(el.getBoundingClientRect().width)}px`);
  const levels = [...document.querySelectorAll("h1,h2,h3,h4,h5")].filter(seen).map((h) => Number(h.tagName[1]));
  if (levels.filter((l) => l === 1).length !== 1) found.push(`h1-count: ${levels.filter((l) => l === 1).length}`);
  levels.forEach((l, i) => { if (i && l > levels[i - 1] + 1) found.push(`heading-skip: h${levels[i - 1]} to h${l}`); });
  for (const img of document.images) if (img.complete && !img.naturalWidth && seen(img)) say("broken-image", img, img.src.slice(-60));
  return [...new Set(found)];
}

const accounts = readFileSync(new URL("../e2e/.auth/p10a-learners.json", import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
async function session(base: string, who: string) {
  const c = await browser.newContext({ baseURL: base });
  const p = await c.newPage();
  const a = accounts.find((x) => x.who === who);
  await knowsAtlas(p, a.email);
  await p.goto("/login");
  await p.getByLabel("Email").fill(a.email);
  await p.getByLabel("Password").fill(a.password);
  await p.getByRole("button", { name: /sign in/i }).click();
  await p.waitForURL((u) => !u.pathname.startsWith("/login"));
  const state = await c.storageState();
  await c.close();
  return state;
}
const [learner, speaker, owner] = await Promise.all([session(WEB, "learner"), session(WEB, "speaker"), session(ADMIN, "owner")]);
// The library's guides and resources are named by the API, not by a table of their own.
{
  const c = await browser.newContext({ baseURL: WEB, storageState: learner });
  const list = async (path: string) => (await (await c.request.get(`/api/v1/${path}`)).json())[0].id as string;
  [id.document, id.rubric] = await Promise.all([list("supplements?limit=1"), list("assessment/resources?limit=1")]);
  await c.close();
}

async function live(page: Page, what: string) {
  const post = async (path: string, data: unknown) => {
    const r = await page.request.post(`${WEB}/api/v1/${path}`, { data, headers: { origin: WEB } });
    if (!r.ok()) throw new Error(`${path}: ${r.status()} ${(await r.text()).slice(0, 120)}`);
    return r.json();
  };
  if (what === "interview") {
    const i = await post("speaking/interviews", { mode: "guided" });
    if (i.phase === "ready" || i.revision === 0) await post(`speaking/interviews/${i.id}/move`, { action: "begin", revision: i.revision }).catch(() => {});
    return `/speaking/examiner/${i.id}`;
  }
  if (what === "workbook") {
    await page.goto("/courses/foundation");
    await page.getByRole("button", { name: /start|continue|resume/i }).or(page.getByRole("link", { name: /continue workbook|resume/i })).first().click();
    await page.waitForURL(/\/workbook\//);
    return new URL(page.url()).pathname;
  }
  const entity = { writing: id.task1, reading: id.reading, listening: id.listening, speaking: id.cue }[what];
  return `/practice/${(await post("practice", { skill: what, selection: [{ id: entity }] })).id}`;
}

const views = (process.argv.slice(2).length ? process.argv.slice(2) : ["desktop-light", "phone-dark"]) as View[];
const only = process.env.ONLY;
const jobs = views.flatMap((view) => [
  ...["/login", ...learnerRoutes(), ...LIVE].map((route) => ({ site: "web", route, view })),
  ...["/login", ...PORTAL].map((route) => ({ site: "admin", route, view })),
]).filter((j) => !only || only.split(",").some((o) => `${j.site}:${j.route}`.includes(o)));
const results: { site: string; route: string; view: View; shot: string; found: string[] }[] = [];
const contexts = new Map<string, Promise<BrowserContext>>();
const context = (view: View, who: string, state?: Awaited<ReturnType<typeof session>>) => {
  const v = VIEWS[view], key = `${view} ${who}`;
  if (!contexts.has(key)) contexts.set(key, (async () => {
    const c = await browser.newContext({ baseURL: who === "owner" || who === "portal-door" ? ADMIN : WEB, viewport: { width: v.width, height: v.height }, colorScheme: v.scheme, hasTouch: "touch" in v, isMobile: "touch" in v, reducedMotion: "reduce", permissions: ["microphone"], storageState: state });
    c.setDefaultTimeout(9000);
    await c.addInitScript("globalThis.__name ??= (f) => f"); // the TypeScript loader names functions with it
    await c.addInitScript(({ dark, text }) => {
      localStorage.setItem("atlas-admin-theme", dark ? "dark" : "light");
      if (text) addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = `${text * 100}%`; });
    }, { dark: v.scheme === "dark", text: "text" in v ? v.text : 0 });
    return c;
  })());
  return contexts.get(key) as Promise<BrowserContext>;
};
async function look({ site, route, view }: (typeof jobs)[number]) {
  const door = route === "/login", isLive = route.startsWith("live:");
  const c = site === "admin" ? await context(view, door ? "portal-door" : "owner", door ? undefined : owner) : await context(view, door ? "door" : isLive ? "speaker" : "learner", door ? undefined : isLive ? speaker : learner);
  const page = await c.newPage(), found: string[] = [];
  page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("ieltsatlas.vercel.app/") && !(route === "/no-such-page" && m.text().includes("404"))) found.push(`console: ${m.text().slice(0, 160)}`); });
  page.on("pageerror", (e) => found.push(`page-error: ${e.message.slice(0, 160)}`));
  page.on("response", (r) => { if (r.status() >= 400 && !(route === "/no-such-page" && r.status() === 404)) found.push(`http-${r.status()}: ${new URL(r.url()).pathname.slice(0, 90)}`); });
  const name = `${site}-${route === "/" ? "home" : route.replace(/[0-9a-f]{64}|[0-9a-f-]{36}/g, "id").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}`;
  const same = jobs.filter((j) => j.site === site && j.view === view && j.route !== route && j.route.replace(/[0-9a-f]{64}|[0-9a-f-]{36}/g, "id") === route.replace(/[0-9a-f]{64}|[0-9a-f-]{36}/g, "id")).some((j) => jobs.indexOf(j) < jobs.findIndex((x) => x.site === site && x.view === view && x.route === route));
  const shot = `${name}${same ? "-b" : ""}--${view}.png`;
  try {
    await page.goto(isLive ? await live(page, route.slice(5)) : route);
    await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
    await page.waitForFunction(() => ![...document.querySelectorAll("main .animate-pulse, main [role=status][aria-label^=Loading]")].some((e) => e.checkVisibility()), null, { timeout: 6000 }).catch(() => found.push("still-loading: a skeleton stayed for 6 s"));
    await page.waitForTimeout(150);
    found.push(...(await page.evaluate(measure)));
    if (process.env.AXE) for (const v of (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"]).analyze()).violations) found.push(`axe ${v.impact} ${v.id}: ${v.nodes.length}x ${v.nodes[0]?.target}`);
    await page.screenshot({ path: join(out as string, shot), fullPage: true });
  } catch (e) { found.push(`failed: ${(e as Error).message.split("\n")[0].slice(0, 200)}`); }
  await page.close();
  results.push({ site, route: route.replace(/[0-9a-f]{64}|[0-9a-f-]{36}/g, "[id]"), view, shot, found: [...new Set(found)] });
}
const began = Date.now(), queue = [...jobs];
await Promise.all(Array.from({ length: Number(process.env.WORKERS ?? 6) }, async () => { for (let j = queue.shift(); j; j = queue.shift()) await look(j); }));
await browser.close();
writeFileSync(join(out, `findings-${views.join("+")}${only ? "-part" : ""}.json`), JSON.stringify(results, null, 1));
const kinds: Record<string, string[]> = {};
for (const r of results) for (const f of r.found) { kinds[f.split(":")[0]] ??= []; kinds[f.split(":")[0]].push(`${r.site}${r.route} [${r.view}] ${f.slice(f.indexOf(":") + 1).trim()}`); }
console.log(`${results.length} screens in ${Math.round((Date.now() - began) / 1000)} s`);
for (const [k, v] of Object.entries(kinds).sort((a, b) => b[1].length - a[1].length)) console.log(`\n${k} (${v.length})\n  ${v.slice(0, Number(process.env.SHOW ?? 12)).join("\n  ")}`);
