/** Phase 7 deterministic planner, evidence model and programme rules. Pure: no database, no AI. */
import { describe, expect, it } from "vitest";
import { addDays, plan, rotation, priorities, single } from "../src/learning/engine";
import { buildEvidence, questionType, THRESHOLDS } from "../src/learning/evidence";
import { anchor, recommendProgramme, statedRange } from "../src/learning/programmes";
import { books, courses, evidence, fields, input, objective, TODAY, writingReports } from "./learning-fixtures";

const items = (out: ReturnType<typeof plan>, day = 0) => out.days[day].items;
const minutes = (list: { minutes: number }[]) => list.reduce((n, x) => n + x.minutes, 0);

describe("evidence model", () => {
  it("normalises the catalogue's free-text question kinds", () => {
    expect(questionType("TFNG")).toBe("verification");
    expect(questionType("General Training Reading Sample Task – True, False,")).toBe("verification");
    expect(questionType("Academic Reading Sample Task – Matching Headings")).toBe("headings");
    expect(questionType("Listening Sample Task – Plan/map/diagram Labelling")).toBe("labelling");
    expect(questionType("matching sentence endings")).toBe("matching");
    expect(questionType("Page 23 of 46   IELTS.org")).toBe("other");
  });
  it("needs enough first-attempt items before judging, and ignores repeats", () => {
    const few = evidence({ objective: objective("reading", "verification", [{ n: 5, right: 1 }]) });
    const c = few.competencies.find((x) => x.id === "reading.verification");
    expect(c?.state).toBe("insufficient");
    expect(c?.note).toContain("too few");
    const repeat = objective("reading", "verification", [{ n: 10, right: 0 }, { n: 10, right: 0 }]).map((r) => ({ ...r, first: false }));
    const ev = evidence({ objective: repeat });
    expect(ev.competencies.find((x) => x.id === "reading.verification")?.state).toBe("insufficient");
    expect(ev.competencies.find((x) => x.id === "reading.verification")?.note).toContain("repeat");
  });
  it("labels accuracy as counts, and states needs-work and strength from thresholds", () => {
    const weak = evidence({ objective: objective("reading", "matching", [{ n: 6, right: 2 }, { n: 6, right: 2 }]) });
    const m = weak.competencies.find((x) => x.id === "reading.matching");
    expect(m?.state).toBe("needs_work");
    expect(m?.measure).toEqual({ kind: "accuracy", correct: 4, total: 12, missedIn: 2 });
    const once = evidence({ objective: objective("reading", "matching", [{ n: 7, right: 0 }, { n: 5, right: 5 }]) });
    expect(once.competencies.find((x) => x.id === "reading.matching")).toMatchObject({ sources: 2, measure: { missedIn: 1 } });
    expect(m?.note).not.toMatch(/\bband \d/i);
    const strong = evidence({ objective: objective("listening", "completion", [{ n: 10, right: 9 }, { n: 10, right: 9 }, { n: 10, right: 8 }]) });
    expect(strong.competencies.find((x) => x.id === "listening.detail")?.state).toBe("strength");
    expect(strong.competencies.find((x) => x.id === "listening.detail")?.confidence).toBe("high");
  });
  it("treats one AI report as low-confidence and never as an official band", () => {
    const ev = evidence({ reports: writingReports(1, { tr: 6, cc: 4.5, lr: 6, gra: 6 }) });
    const cc = ev.competencies.find((x) => x.id === "writing.coherence");
    expect(cc?.confidence).toBe("low");
    expect(cc?.note).toContain("not an official band");
    expect(cc?.measure).toMatchObject({ kind: "ai_band", reports: 1 });
  });
  it("finds a recurring weakness only across several reports", () => {
    const ev = evidence({ reports: writingReports(3, { tr: 6.5, cc: 5, lr: 6.5, gra: 6.5 }, ["cohesion", "grammar"]) });
    const cc = ev.competencies.find((x) => x.id === "writing.coherence");
    expect(cc?.state).toBe("needs_work");
    expect(cc?.confidence).toBe("moderate");
    expect(ev.patterns.map((p) => p.id)).toEqual(expect.arrayContaining(["writing.cohesion", "writing.grammar"]));
    const once = evidence({ reports: writingReports(1, { tr: 6, cc: 6, lr: 6, gra: 6 }, ["grammar"]) });
    expect(once.patterns).toHaveLength(0);
  });
  it("never infers pronunciation from transcript-only reviews", () => {
    const report = { id: "x", skill: "speaking" as const, at: "2026-12-30T10:00:00Z", heardAudio: false, annotations: [], criteria: [
      { criterion: "fluency_coherence", band: 6 }, { criterion: "lexical_resource", band: 6 }, { criterion: "grammatical_range_accuracy", band: 6 }, { criterion: "pronunciation", band: 5 },
    ] };
    const ev = evidence({ reports: [report] });
    const p = ev.competencies.find((x) => x.id === "speaking.pronunciation");
    expect(p?.state).toBe("insufficient");
    expect(p?.note).toContain("transcript only");
    const heard = evidence({ reports: [{ ...report, heardAudio: true }] });
    expect(heard.competencies.find((x) => x.id === "speaking.pronunciation")?.measure).toMatchObject({ kind: "ai_band" });
  });
  it("reports vocabulary recall as retention of the learner's deck, not CEFR", () => {
    const reviews = Array.from({ length: 30 }, (_, i) => ({ at: `2026-12-${String(1 + (i % 28)).padStart(2, "0")}T09:00:00Z`, grade: i % 10 === 0 ? 1 : 3 }));
    const c = evidence({ reviews }).competencies.find((x) => x.id === "language.retention");
    expect(c?.state).toBe("strength");
    expect(c?.note).toContain("not a CEFR level");
    expect(THRESHOLDS.recallMinReviews).toBe(20);
  });
});

describe("programme recommendation", () => {
  it("parses only the publisher's stated ranges", () => {
    expect(statedRange({ band: "5–6.5", description: "" })).toEqual([5, 6.5]);
    expect(statedRange({ band: "6.5", description: "" })).toEqual([5.5, 6.5]);
    expect(statedRange({ band: null, description: "An introduction to IELTS skills for learners at CEFR A2." })).toEqual([3, 4]);
  });
  it("keeps official, AI and self-reported anchors distinct", () => {
    expect(anchor({ official: { overall: 6 }, level: "starting" }, 5).basis).toBe("official");
    expect(anchor({ official: null, level: "starting" }, 5).basis).toBe("ai_estimate");
    expect(anchor({ official: null, level: "starting" }, null).basis).toBe("self_reported");
    expect(anchor({ official: null, level: "unsure" }, null).basis).toBe("unknown");
  });
  it("suggests a foundation book for a self-reported beginner and says why", () => {
    const p = recommendProgramme(fields({ level: "starting" }), 5, books(), courses(), null);
    expect(p.primary.id).toBe("mindset-foundation");
    expect(p.primary.caveats.join(" ")).toContain("does not guarantee");
    expect(p.basisText).toContain("your own description");
  });
  it("falls back from an unavailable book and explains it", () => {
    const p = recommendProgramme(fields({ level: "confident" }), 6.5, books(0), courses(), null);
    expect(p.primary.available).toBe(true);
    expect(p.primary.kind).not.toBe("book");
    expect(p.primary.reasons.join(" ")).toContain("not available to read here yet");
  });
  it("lets the learner's choice win", () => {
    const p = recommendProgramme(fields({ level: "starting", startingResource: "complete-6" }), 7, books(), courses(), null);
    expect(p.primary.id).toBe("complete-6");
    expect(p.basis).toBe("learner_choice");
  });
});

describe("planner scenarios", () => {
  it("new learner: introductory, general, no fabricated diagnosis", () => {
    const out = plan(input({ profile: { level: "unsure" } }));
    expect(out.stage).toBe("A");
    expect(out.programme.basis).toBe("unknown");
    const all = out.days.flatMap((d) => d.items);
    expect(all.filter((x) => x.reason.code.startsWith("remediate"))).toHaveLength(0);
    expect(items(out).some((x) => x.kind === "diagnostic" && !x.required)).toBe(true);
    expect(out.priorities.every((p) => p.reason.code !== "evidence.needs_work")).toBe(true);
  });
  it("foundation learner: beginner resources and no score prediction", () => {
    const out = plan(input({ profile: { level: "starting", target: 5 } }));
    expect(out.programme.primary.id).toBe("mindset-foundation");
    expect(JSON.stringify(out)).not.toMatch(/you will (reach|get|achieve)|probability|chance of/i);
  });
  it("experienced learner: continues the enrolled course instead of restarting", () => {
    const out = plan(input({ profile: { level: "confident" }, courses: courses({ intermediate: { enrolled: true, active: true, session: "s-1", next: { lesson: "les-4", title: "Lesson four", minutes: 20 }, remainingMinutes: 120 } }) }));
    const lesson = items(out).find((x) => x.kind === "course_lesson");
    expect(lesson?.ref).toMatchObject({ id: "intermediate", lesson: "les-4" });
    expect(out.days.flatMap((d) => d.items).some((x) => x.kind === "course_start")).toBe(false);
  });
  it("targeted weakness: picks a matching activity and links the evidence", () => {
    const ev = evidence({ objective: objective("reading", "matching", [{ n: 6, right: 1 }, { n: 6, right: 2 }]) });
    const out = plan(input({ evidence: ev, profile: { level: "confident" } }));
    const reading = out.days.flatMap((d) => d.items).find((x) => x.kind === "reading_practice");
    expect(reading?.reason.code).toBe("remediate.question_type");
    expect(reading?.reason.text).toContain("matching");
    expect(reading?.evidence.length).toBeGreaterThan(0);
    expect(["r0", "r3"]).toContain(reading?.ref.id);
  });
  it("Writing feedback adapts future practice without any assessment job", () => {
    const ev = evidence({ reports: writingReports(2, { tr: 6, cc: 4.5, lr: 6, gra: 6 }) });
    const out = plan(input({ evidence: ev }));
    const w = out.days.flatMap((d) => d.items).find((x) => x.kind === "writing_practice");
    expect(w?.reason.code).toBe("remediate.writing.coherence");
    expect(w?.mode).toBe("ai_optional");
    expect(w?.evidence[0].kind).toBe("assessment");
  });
  it("limited time: required work fits; the rest is optional", () => {
    const out = plan(input({ profile: { minutes: 15 }, vocab: { due: 60, cards: 200, dueOn: {}, secondsPerCard: null } }));
    for (const d of out.days.filter((x) => x.study)) expect(minutes(d.items.filter((x) => x.required))).toBeLessThanOrEqual(15);
    expect(items(out).some((x) => !x.required)).toBe(true);
    const vocab = items(out).find((x) => x.kind === "vocabulary_review");
    expect(vocab?.title).toMatch(/Review \d+ of 60/);
  });
  it("uses the learner's time on study days without going over it", () => {
    const out = plan(input({ profile: { minutes: 60, days: [1, 2, 3, 4, 5, 6] } }));
    // The fixture pool is small (5 passages, 4 recordings) and nothing repeats within a week, so
    // only the first days are expected to be well filled; no day may exceed the learner's time.
    for (const [i, d] of out.days.filter((x) => x.study).entries()) {
      const used = minutes(d.items.filter((x) => x.required));
      expect(used).toBeLessThanOrEqual(60);
      if (i < 2) expect(used).toBeGreaterThanOrEqual(30);
      const skills = d.items.filter((x) => x.kind.endsWith("_practice")).map((x) => x.skill);
      expect(new Set(skills).size).toBe(skills.length);
    }
  });
  describe("published commercial textbooks (product decision C)", () => {
    const doc = "a".repeat(64);
    const lib = () =>
      books(1).map((b) => ({ ...b, available: 1, resource: doc, units: [{ page: 9, label: "Unit 1" }, { page: 25, label: "Unit 2" }], audio: b.id === "complete-6" ? 0 : 20, page: null }));
    it("opens a new book at its first verified unit start, with the document and page", () => {
      const out = plan(input({ books: lib(), profile: { style: "textbook", level: "building" } }));
      const t = out.days.flatMap((d) => d.items).find((x) => x.kind === "textbook_study");
      expect(t?.ref).toMatchObject({ resource: doc, page: 9 });
      expect(t?.detail).toContain("Opens at Unit 1, page 9");
    });
    const sessions = (out: ReturnType<typeof plan>) => out.days.flatMap((d) => d.items).filter((x) => x.kind === "textbook_study");
    it("an unopened book starts at the first required session, whatever fitting and coverage changed", () => {
      const opens = /^Opens at Unit 1, page 9/;
      let demoted = 0;
      for (const level of ["starting", "building", "confident"] as const)
        for (const minutes of [15, 25, 30, 45, 60])
          for (const days of [[1, 2, 3, 4, 5], [2, 4], [6, 7], [1, 2, 3, 4, 5, 6, 7]])
            for (const due of [0, 40]) {
              const make = () => plan(input({ books: lib(), profile: { style: "textbook", level, minutes, days }, vocab: { due, cards: due, dueOn: {}, secondsPerCard: null } }));
              const ts = sessions(make());
              if (!ts.length) continue;
              const label = JSON.stringify({ level, minutes, days, due });
              const starter = Math.max(0, ts.findIndex((x) => x.required));
              if (starter > 0) demoted++;
              expect(ts[starter].detail, label).toMatch(opens);
              for (const [i, x] of ts.entries()) {
                expect(x.detail, label).not.toMatch(/continue/i);
                expect(x.ref, label).toMatchObject({ resource: doc, page: 9 });
                if (i > starter) expect(x.detail, label).toContain("Follows your first session");
              }
              expect(sessions(make())).toEqual(ts);
            }
      // The case seen in production: the first session became an optional extra.
      expect(demoted).toBeGreaterThan(0);
    });
    it("says continue only when there is reading progress, on every session", () => {
      const read = sessions(plan(input({ books: lib().map((b) => ({ ...b, started: true, page: 30 })), profile: { style: "textbook", level: "building" } })));
      expect(read.length).toBeGreaterThan(1);
      for (const x of read) expect(x.detail).toContain("Continue at page 30 (Unit 2)");
      const other = sessions(plan(input({ books: lib().map((b) => ({ ...b, started: true })), profile: { style: "textbook", level: "building" } })));
      for (const x of other) expect(x.detail).toContain("Continue where you left off");
    });
    it("continues at the learner's saved page and names its unit", () => {
      const out = plan(input({ books: lib().map((b) => ({ ...b, started: true, page: 30 })), profile: { style: "textbook", level: "building" } }));
      const t = out.days.flatMap((d) => d.items).find((x) => x.kind === "textbook_study");
      expect(t?.detail).toContain("Continue at page 30 (Unit 2)");
      expect(t?.ref.page).toBeUndefined();
    });
    it("states missing audio and unchecked exercises instead of implying them", () => {
      const r = recommendProgramme(fields({ level: "advanced" }), 7.5, lib(), courses(), null);
      const c6 = [r.primary, ...r.alternatives].find((o) => o.id === "complete-6");
      expect(c6?.caveats.join(" ")).toMatch(/No audio for this book/);
      expect(c6?.caveats.join(" ")).toMatch(/not marked or checked/);
    });
    it("never makes an unpublished book the primary suggestion", () => {
      const r = recommendProgramme(fields({ level: "building" }), 6, lib().map((b) => ({ ...b, available: 0 })), courses(), null);
      expect(r.primary.kind).not.toBe("book");
    });
  });
  describe("weekly Writing and Speaking (product decision A)", () => {
    const required = (out: ReturnType<typeof plan>, skill: string) =>
      out.days.flatMap((d) => d.items).filter((x) => x.required && x.kind === `${skill}_practice`);
    it("a textbook-guided balanced learner gets Writing and Speaking within the time", () => {
      const out = plan(input({ profile: { style: "textbook", minutes: 45, days: [1, 3, 5] } }));
      expect(required(out, "writing").length).toBeGreaterThanOrEqual(1);
      expect(required(out, "speaking").length).toBeGreaterThanOrEqual(1);
      for (const d of out.days) expect(minutes(d.items.filter((x) => x.required))).toBeLessThanOrEqual(d.budget);
    });
    it("a foundation learner gets the shorter tasks", () => {
      const out = plan(input({ profile: { level: "starting", style: "textbook", minutes: 30, days: [2, 4] } }));
      const w = required(out, "writing");
      expect(w.length).toBeGreaterThanOrEqual(1);
      for (const x of w) expect(x.detail).toContain("Task 1");
    });
    it("an 'only my focus skills' learner gets no required work in other skills", () => {
      const out = plan(input({ profile: { focus: ["reading"], emphasis: "focus", minutes: 60 } }));
      const req = out.days.flatMap((d) => d.items).filter((x) => x.required && x.kind.endsWith("_practice"));
      expect(req.length).toBeGreaterThan(0);
      for (const x of req) expect(x.skill).toBe("reading");
    });
    it("very limited time: does not overload; says Writing waits for next week", () => {
      const out = plan(input({ profile: { days: [2, 6], minutes: 15 } }));
      for (const d of out.days) expect(minutes(d.items.filter((x) => x.required))).toBeLessThanOrEqual(d.budget);
      expect(required(out, "speaking").length).toBeGreaterThanOrEqual(1);
      expect(out.constraints.join(" ")).toMatch(/Writing did not fit/);
      expect(out.days.flatMap((d) => d.items).some((x) => !x.required && x.kind === "writing_practice")).toBe(true);
    });
    it("is deterministic", () => {
      const a = plan(input({ profile: { style: "textbook", minutes: 45, days: [1, 3, 5] } }));
      const b = plan(input({ profile: { style: "textbook", minutes: 45, days: [1, 3, 5] } }));
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    });
  });
  it("rest days carry no required work and missed days carry no penalty", () => {
    const out = plan(input({ profile: { days: [1, 3] } }));
    const rest = out.days.filter((d) => !d.study);
    expect(rest.length).toBe(5);
    for (const d of rest) expect(d.items.filter((x) => x.required)).toHaveLength(0);
    expect(JSON.stringify(out)).not.toMatch(/missed|streak|penalt/i);
  });
  it("exam date changes move the stage and add timing; completed work stays locked", () => {
    const later = plan(input({ profile: { exam: addDays(TODAY, 120) } }));
    const soon = plan(input({ profile: { exam: addDays(TODAY, 20) }, locked: [{ day: TODAY, key: "practice:r0:", minutes: 20, status: "completed", kind: "reading_practice", ref: { id: "r0" } }] }));
    expect(later.stage).not.toBe("D");
    expect(soon.stage).toBe("D");
    const practice = soon.days.flatMap((d) => d.items).filter((x) => x.kind.endsWith("_practice"));
    expect(practice.every((x) => x.ref.timed)).toBe(true);
    expect(practice.some((x) => x.ref.id === "r0")).toBe(false);
    expect(plan(input({ profile: { exam: addDays(TODAY, 5) } })).stage).toBe("E");
  });
  it("withdrawn resources are never recommended", () => {
    const list = input().candidates.filter((c) => c.id !== "r0" && c.id !== "w2-0");
    const out = plan(input({ candidates: list }));
    const ids = out.days.flatMap((d) => d.items).map((x) => x.ref.id);
    expect(ids).not.toContain("r0");
    expect(ids).not.toContain("w2-0");
    const noBooks = plan(input({ books: books(0), profile: { level: "confident", style: "textbook" } }));
    expect(noBooks.days.flatMap((d) => d.items).some((x) => x.kind === "textbook_study")).toBe(false);
  });
  it("AI unavailable: planning continues, nothing claims AI feedback", () => {
    const out = plan(input({ ai: { writing: false, speakingAudio: false } }));
    const productive = out.days.flatMap((d) => d.items).filter((x) => x.kind === "writing_practice" || x.kind === "speaking_practice");
    expect(productive.length).toBeGreaterThan(0);
    expect(productive.every((x) => x.mode === "review" && !String(x.detail).includes("AI feedback"))).toBe(true);
  });
  it("is deterministic and keeps learners independent", () => {
    const a1 = plan(input({ seed: "learner-a" }));
    const a2 = plan(input({ seed: "learner-a" }));
    expect(JSON.stringify(a1)).toBe(JSON.stringify(a2));
    const b = plan(input({ seed: "learner-b", profile: { focus: ["speaking"], minutes: 90 } }));
    expect(b.priorities[0].skill).toBe("speaking");
    expect(a1.priorities[0].skill).not.toBe("speaking");
  });
  it("does not assign the same resource twice in a week, and covers four skills", () => {
    const out = plan(input({ profile: { days: [1, 2, 3, 4, 5, 6, 7], minutes: 60 } }));
    const ids = out.days.flatMap((d) => d.items).filter((x) => x.kind.endsWith("_practice")).map((x) => x.ref.id);
    expect(new Set(ids).size).toBe(ids.length);
    const skills = new Set(out.days.flatMap((d) => d.items).filter((x) => x.kind.endsWith("_practice")).map((x) => x.skill));
    expect(skills.size).toBe(4);
  });
  it("unread AI feedback becomes a review activity, never a new assessment", () => {
    const out = plan(input({ reports: [{ id: "00000000-0000-4000-8000-000000000001", skill: "writing", at: `${TODAY}T07:00:00Z`, reviewed: false, priorities: ["Develop each main idea"] }] }));
    const f = items(out).find((x) => x.kind === "feedback_review");
    expect(f?.href).toBe("/assessments/00000000-0000-4000-8000-000000000001");
    expect(f?.mode).toBe("reference");
  });
  it("vocabulary uses the FSRS schedule as given", () => {
    const out = plan(input({ vocab: { due: 4, cards: 50, dueOn: { [addDays(TODAY, 2)]: 7 }, secondsPerCard: 30 } }));
    expect(items(out).find((x) => x.kind === "vocabulary_review")?.ref.count).toBe(4);
    expect(items(out, 2).find((x) => x.kind === "vocabulary_review")?.title).toBe("Review 7 due words");
    expect(items(out, 1).some((x) => x.kind === "vocabulary_review")).toBe(false);
  });
  it("explains ambitious schedules instead of overloading", () => {
    const out = plan(input({ profile: { exam: addDays(TODAY, 30), minutes: 20, target: 7.5 }, aiMedian: 5.5, courses: courses({ advanced: { enrolled: true, active: true, session: "s", remainingMinutes: 3000 } }) }));
    expect(out.constraints.join(" ")).toMatch(/hours of lessons left/);
    expect(out.constraints.join(" ")).toMatch(/No plan can promise/);
  });
  it("rotation never starves a skill", () => {
    const p = priorities(input({ profile: { focus: ["writing"] } }));
    expect(new Set(rotation(p, 5, true)).size).toBe(4);
  });
  it("adds or replaces a single activity of the same kind", () => {
    const base = input();
    const first = single(base, "reading_practice", TODAY, new Set());
    const next = single(base, "reading_practice", TODAY, new Set([String(first?.ref.id)]));
    expect(first?.kind).toBe("reading_practice");
    expect(next?.ref.id).not.toBe(first?.ref.id);
    expect(next?.reason.text).toMatch(/^Added by you/);
  });
  it("suggests one optional Academic mock in the exam stage, and never for General Training", () => {
    const exam = { exam: addDays(TODAY, 21), minutes: 60, level: "advanced" as const };
    const mocks = { last: null, minutes: { full: 165, reading: 60 } };
    const found = (o: Parameters<typeof input>[0]) => plan(input(o)).days.flatMap((d) => d.items.filter((x) => x.kind === "mock_exam").map((x) => ({ ...x, date: d.date })));
    expect(found({ profile: exam, mocks })).toEqual([expect.objectContaining({ required: false, ref: { id: "full" }, href: "/exams?kind=full" })]);
    expect(found({ profile: exam, mocks: { last: null, minutes: { reading: 60 } } })[0]).toMatchObject({ skill: "reading", ref: { id: "reading" } });
    expect(found({ profile: exam, mocks: { last: null, minutes: {} } })).toEqual([]);
    expect(found({ profile: { ...exam, module: "General Training" }, mocks })).toEqual([]);
    expect(found({ profile: { ...exam, exam: null }, mocks })).toEqual([]);
    // Last month: a week apart.
    expect(found({ profile: exam, mocks: { ...mocks, last: `${addDays(TODAY, -3)}T09:00:00Z` } })[0].date >= addDays(TODAY, 4)).toBe(true);
  });
  it("builds empty evidence without inventing anything", () => {
    const ev = buildEvidence({ now: `${TODAY}T00:00:00Z`, objective: [], reports: [], reviews: [], workbook: [], official: null, level: null, target: null });
    expect(ev.competencies.every((c) => c.state === "insufficient" && c.confidence === "none" && c.measure === null)).toBe(true);
  });
});
