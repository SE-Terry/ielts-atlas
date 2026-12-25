import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { isNew, markKey } from "@/lib/walkthrough/marks";
import { cardAt, lit } from "@/lib/walkthrough/place";
import { FIRST, offered, SECTIONS, TOURS, tourById, tourForPath } from "@/lib/walkthrough/tours";

const root = fileURLToPath(new URL("..", import.meta.url));
const files = ["app", "components"].flatMap((dir) =>
  readdirSync(`${root}${dir}`, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => `${dir}/${f}`),
);
const source = files.map((f) => readFileSync(`${root}${f}`, "utf8")).join("\n");

describe("the tours", () => {
  test("each has its own id and three to six steps", () => {
    expect(new Set(TOURS.map((t) => t.id)).size).toBe(TOURS.length);
    expect(SECTIONS).toHaveLength(10);
    for (const t of TOURS) {
      expect(t.steps.length, t.id).toBeGreaterThanOrEqual(3);
      expect(t.steps.length, t.id).toBeLessThanOrEqual(6);
    }
  });
  test("every element they light is marked in the pages", () => {
    const names = TOURS.flatMap((t) => t.steps.flatMap((s) => [s.at, ...(s.press ? [s.press] : []), ...(s.or ?? []).map((o) => o.at)]));
    // Some names are chosen in code, so look for the quoted name on a line with a marker.
    const marked = source.split("\n").filter((line) => line.includes("tour="));
    const missing = [...new Set(names)].filter((n) => !marked.some((line) => line.includes(`"${n}"`)));
    expect(missing).toEqual([]);
  });
  test("every learner page has one", () => {
    const pages = files
      .filter((f) => f.startsWith("app/(learning)/") && f.endsWith("page.tsx"))
      .map((f) => f.replace("app/(learning)", "").replace(/\/page\.tsx$/, "").replace(/\[[^\]]+\]/g, "x1") || "/")
      .filter((p) => p !== "/walkthrough");
    expect(pages.length).toBeGreaterThan(40);
    expect(pages.filter((p) => !tourForPath(p))).toEqual([]);
  });
  test("a page of its own wins over a detail page, and Overview is not First steps", () => {
    expect(tourForPath("/speaking/examiner")?.id).toBe("examiner");
    expect(tourForPath("/speaking/abc")?.id).toBe("speaking-topic");
    expect(tourForPath("/assessments/methodology")?.id).toBe("methodology");
    expect(tourForPath("/assessments/abc")?.id).toBe("report");
    expect(tourForPath("/")?.id).toBe("overview");
    expect(tourForPath("/walkthrough")).toBeUndefined();
  });
  test("tours of parts that are switched off are not offered", () => {
    const ids = (on: Parameters<typeof offered>[0]) => offered(on).flatMap((s) => s.tours.map((t) => t.id));
    expect(ids({})).not.toContain("tutor");
    expect(ids({})).not.toContain("interview");
    expect(ids({ tutor: true, speakingAudio: true })).toHaveLength(TOURS.length);
  });
  test("short enough to read in a card", () => {
    for (const t of TOURS)
      for (const s of t.steps)
        for (const text of [s.text, ...(s.or ?? []).map((o) => o.text ?? "")]) expect(text.length, `${t.id}: ${text}`).toBeLessThanOrEqual(190);
  });
});

describe("marks", () => {
  test("each account has its own, without its address", () => {
    expect(markKey("An@Example.test ")).toBe(markKey("an@example.test"));
    expect(markKey("an@example.test")).not.toBe(markKey("binh@example.test"));
    expect(markKey("an@example.test")).toMatch(/^atlas-walkthrough:[0-9a-z]{1,7}$/);
  });
  test("only an empty account is new", () => {
    expect(isNew({ sessions: 0, cards: 0, plan: false })).toBe(true);
    expect(isNew({ sessions: 1, cards: 0, plan: false })).toBe(false);
    expect(isNew({ sessions: 0, cards: 1, plan: false })).toBe(false);
    expect(isNew({ sessions: 0, cards: 0, plan: true })).toBe(false);
    expect(tourById(FIRST)?.pages).toEqual(["/"]);
  });
});

describe("where the card goes", () => {
  const card = { width: 360, height: 220 };
  const desk = { width: 1440, height: 900 };
  const covers = (a: { left: number; top: number }, l: { left: number; top: number; width: number; height: number }, c = card) =>
    a.left < l.left + l.width && a.left + c.width > l.left && a.top < l.top + l.height && a.top + c.height > l.top;
  test("beside the light when there is room", () => {
    for (const el of [
      { left: 600, top: 80, width: 200, height: 60 },
      { left: 600, top: 820, width: 200, height: 60 },
      { left: 40, top: 100, width: 700, height: 780 },
      { left: 800, top: 100, width: 600, height: 780 },
    ]) {
      const light = lit(el, desk);
      expect(covers(cardAt(light, card, desk), light), JSON.stringify(el)).toBe(false);
    }
  });
  test("on a phone at the bottom, at the top when the light is low", () => {
    const phone = { width: 390, height: 844 };
    const sheet = { width: 366, height: 240 };
    expect(cardAt(lit({ left: 16, top: 100, width: 358, height: 200 }, phone), sheet, phone).top).toBe(844 - 240 - 12);
    expect(cardAt(lit({ left: 0, top: 770, width: 390, height: 74 }, phone), sheet, phone).top).toBe(12);
    // A small phone, where neither place leaves all of it free: the one that leaves more.
    expect(cardAt(lit({ left: 0, top: 280, width: 320, height: 150 }, { width: 320, height: 568 }), { width: 296, height: 290 }, { width: 320, height: 568 }).top).toBe(12);
  });
  test("always inside the window", () => {
    for (const view of [desk, { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 768, height: 1024 }])
      for (const el of [
        { left: 0, top: 0, width: view.width, height: view.height * 3 },
        { left: -50, top: -300, width: 40, height: 40 },
        { left: view.width - 30, top: view.height - 30, width: 44, height: 44 },
        { left: 100, top: view.height + 500, width: 44, height: 44 },
      ]) {
        const size = { width: Math.min(360, view.width - 24), height: 260 };
        const at = cardAt(lit(el, view), size, view);
        expect(at.left).toBeGreaterThanOrEqual(0);
        expect(at.top).toBeGreaterThanOrEqual(0);
        expect(at.left + size.width).toBeLessThanOrEqual(view.width);
        expect(at.top + size.height).toBeLessThanOrEqual(view.height);
      }
  });
});
