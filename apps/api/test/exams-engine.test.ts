/** Phase 8 composition, format and scoring rules. Pure: in-memory synthetic pools only. */
import { describe, expect, it } from "vitest";
import { overallBand, nearestHalf, rawToBand, writingBand } from "../src/exams/format";
import { assemble, check, type Context, generate, type Request } from "../src/exams/generate";
import { hashOf, type Issue, type Paper, paperIssues, type Pool, type Section, syntheticAllowed, type Task } from "../src/exams/resource";

const ok = { id: "cert", basis: "editorial" as const };
const sec = (id: string, first: number, last: number, o: Partial<Section> = {}): Section => ({
  id, area: "Academic Reading", source: "src", test: null, order: first, first, last, audio: null, duration: null, digest: hashOf([id, "d"]), issues: [], certified: null, bounds: null,
  groups: [{ id: `${id}-g`, type: "completion", first, last, items: last - first + 1 }], ...o,
});
const paper = (id: string, splits: [number, number][], o: Partial<Paper> = {}): Paper => {
  const sections = splits.map(([a, b], i) => sec(`${id}-s${i}`, a, b, { test: id }));
  return { id, skill: "reading", name: id, source: "src", sections, digest: hashOf(sections.map((s) => s.digest)), issues: [], certified: ok, review: null, ...o };
};
const tape = (id: string, o: Partial<Paper> = {}): Paper => {
  const s = sec(id, 1, 40, { area: "Listening", audio: `a-${id}`, duration: 1800 });
  return { id, skill: "listening", name: id, source: "src", sections: [s], digest: s.digest, issues: [], certified: ok, review: null, ...o };
};
const task = (id: string, part: 1 | 2, o: Partial<Task> = {}): Task => ({ id, canonical: `c-${id}`, part, source: "src", visual: part === 1 ? "bar" : null, asset: part === 1 ? "img" : null, page: 1, themes: [], digest: hashOf([id, "t"]), issues: [], certified: ok, ...o });
const talk = (id: string, part: 1 | 2 | 3, topic = "Music") => ({ id, part, source: "src", topic, questions: 4, digest: hashOf([id, "p"]), issues: [] as Issue[] });
function pool(o: Partial<Pool> = {}): Pool {
  const papers = o.papers ?? [paper("r1", [[1, 13], [14, 26], [27, 40]]), paper("r2", [[1, 13], [14, 27], [28, 40]]), paper("r3", [[1, 14], [15, 27], [28, 40]]), tape("l1"), tape("l2")];
  const speaking = [talk("s1", 1, "Home"), talk("s2", 2), talk("s3", 3), talk("t1", 1, "Work"), talk("t2", 2, "Food"), talk("t3", 3, "Food")];
  const scenario = (id: string, m: typeof speaking) => ({ id, topic: m[1].topic, origin: "editorial" as const, members: m, digest: hashOf(m.map((x) => x.digest)), issues: [], certified: ok });
  return { v: "v1", papers, sections: papers.flatMap((p) => p.sections), tasks: [task("a1", 1), task("a2", 1, { visual: "map" }), task("b1", 2, { themes: ["Work"] }), task("b2", 2)], speaking, scenarios: [scenario("sc1", speaking.slice(0, 3)), scenario("sc2", speaking.slice(3))], ...o };
}
const ctx = (p = pool(), o: Partial<Context> = {}): Context => ({ pool: p, exposure: {}, recentVisuals: [], needs: [], ...o });
const req = (o: Partial<Request> = {}): Request => ({ kind: "full", tier: "exam", timing: "strict", seed: "seed-1", ...o });
const made = (r: ReturnType<typeof generate>) => {
  if (!r.ok) throw new Error(JSON.stringify(r.reasons));
  return r.composition;
};
const codes = (r: ReturnType<typeof generate>) => (r.ok ? [] : r.reasons.map((x) => x.code));

describe("full Academic mock", () => {
  it("has the four sections in test order with the official sizes and times", () => {
    const c = made(generate(req(), ctx()));
    expect(c.module).toBe("Academic");
    expect(c.components.map((x) => x.skill)).toEqual(["listening", "reading", "writing", "speaking"]);
    const [l, r, w, s] = c.components;
    expect(l.seconds).toBe(1800 + 120 + 180);
    expect(r.seconds).toBe(3600);
    expect(r.sections.map((x) => [x.first, x.last])).toEqual(expect.arrayContaining([[expect.any(Number), 40]]));
    expect(r.sections).toHaveLength(3);
    expect(w.seconds).toBe(3600);
    expect(w.tasks.map((t) => [t.part, t.minWords, t.minutes])).toEqual([[1, 150, 20], [2, 250, 40]]);
    expect(s.speaking?.parts.map((p) => [p.part, p.prepare, p.seconds])).toEqual([[1, 0, 240], [2, 60, 120], [3, 0, 240]]);
  });
  it("is reproducible from the seed and changes with it", () => {
    expect(generate(req(), ctx())).toEqual(generate(req(), ctx()));
    const ids = (seed: string) => JSON.stringify(made(generate(req({ seed }), ctx())).components.map((x) => [x.paper?.id, x.tasks.map((t) => t.id), x.speaking?.scenario]));
    expect(new Set(Array.from({ length: 12 }, (_, i) => ids(`s${i}`))).size).toBeGreaterThan(3);
  });
  it("does not depend on the order of the catalogue", () => {
    const p = pool();
    const reversed = pool({ papers: [...p.papers].reverse() });
    expect(made(generate(req(), ctx(p))).components.map((x) => x.paper?.id)).toEqual(made(generate(req(), ctx(reversed))).components.map((x) => x.paper?.id));
  });
  it("keeps the original sections of a paper together and in order", () => {
    for (let i = 0; i < 20; i++) {
      const r = made(generate(req({ seed: `k${i}` }), ctx())).components[1];
      expect(r.provenance).toBe("certified_paper");
      expect(r.sections.map((s) => s.id)).toEqual([0, 1, 2].map((n) => `${r.paper?.id}-s${n}`));
    }
  });
});

describe("eligibility", () => {
  it("refuses an examination from uncertified material and names every reason", () => {
    const p = pool({ papers: [paper("r1", [[1, 13], [14, 26], [27, 40]], { certified: null }), tape("l1", { certified: null })], tasks: [task("a1", 1, { certified: null }), task("b1", 2)], scenarios: [] });
    expect(codes(generate(req(), ctx(p)))).toEqual(["listening_not_approved", "reading_not_approved", "writing_not_approved", "speaking_not_approved"]);
  });
  it("never counts practice-only tests as waiting for approval", () => {
    const text = (papers: Paper[]) => {
      const r = generate(req({ kind: "listening" }), ctx(pool({ papers })));
      return r.ok ? "" : r.reasons.map((x) => x.text).join(" ");
    };
    const proposed = [1, 2, 3, 4].map((n) => tape(`cam21-${n}`, { certified: null, review: "proposed" }));
    const practice = [1, 2, 3, 4].map((n) => tape(`cam19-${n}`, { certified: null, review: "practice" }));
    expect(text([...proposed, ...practice])).toBe("4 complete Listening papers are waiting for approval, and 4 more are for practice only. None can be used under test conditions yet.");
    expect(text(practice)).toBe("4 complete Listening papers are for practice only. None can be used under test conditions yet.");
    expect(text([tape("new", { certified: null })])).not.toContain("waiting"); // nobody reviewed it
    expect(text([tape("cut", { certified: null, review: "proposed", issues: ["missing_key"] }), ...practice])).not.toContain("waiting");
    expect(generate(req({ kind: "listening", tier: "practice", timing: "timed" }), ctx(pool({ papers: practice }))).ok).toBe(true);
  });
  it("offers an uncertified complete paper as practice only, labelled as awaiting review", () => {
    const p = pool({ papers: [paper("r1", [[1, 13], [14, 26], [27, 40]], { certified: null })] });
    const c = made(generate(req({ kind: "reading", tier: "practice", timing: "timed" }), ctx(p))).components[0];
    expect(c.provenance).toBe("awaiting_review");
  });
  it("never selects a withdrawn or damaged component, certified or not", () => {
    for (const issue of ["withdrawn", "missing_answer", "missing_audio", "numbering"] as Issue[]) {
      const p = pool({ papers: [paper("r1", [[1, 13], [14, 26], [27, 40]], { issues: [issue] }), tape("l1", { issues: [issue] })] });
      p.sections = p.papers.flatMap((x) => x.sections.map((s) => ({ ...s, issues: [issue] })));
      expect(codes(generate(req({ kind: "reading" }), ctx(p)))).toEqual(["reading_not_approved"]);
      expect(codes(generate(req({ kind: "listening" }), ctx(p)))).toEqual(["listening_not_approved"]);
      expect(generate(req({ kind: "reading", tier: "practice", timing: "timed" }), ctx(p)).ok).toBe(false);
    }
  });
  it("rejects General Training Reading even if it reaches the checker", () => {
    const p = pool();
    const c = made(generate(req({ kind: "reading" }), ctx(p)));
    const gt = { ...p, sections: p.sections.map((s) => ({ ...s, area: "General Training Reading" as unknown as Section["area"] })) };
    expect(check(c, gt).map((x) => x.code)).toContain("changed");
  });
  it("reports a corrected component instead of replacing it", () => {
    const p = pool();
    const c = made(generate(req(), ctx(p)));
    const id = c.components[1].sections[1].id;
    const next = { ...p, sections: p.sections.map((s) => (s.id === id ? { ...s, digest: "new" } : s)) };
    expect(check(c, next)).toEqual([expect.objectContaining({ code: "changed", skill: "reading" })]);
    expect(check(c, next, 0)).toEqual([]);
    const revoked = { ...p, papers: p.papers.map((x) => ({ ...x, certified: null })) };
    expect(check(c, revoked).map((x) => x.code)).toEqual(["not_eligible", "not_eligible"]);
  });
  it("honours synthetic approvals only in a flagged test database", () => {
    expect(syntheticAllowed("postgresql://u:p@h/atlas_p8_preview", "true")).toBe(true);
    expect(syntheticAllowed("postgresql://u:p@h/atlas", "true")).toBe(false);
    expect(syntheticAllowed("postgresql://u:p@h/atlas_p8_preview", undefined)).toBe(false);
  });
});

describe("component assembly", () => {
  const parts = (certified: typeof ok | null, n = 4) => Array.from({ length: n }, (_, i) => sec(`p${i + 1}`, i * 10 + 1, i * 10 + 10, { area: "Listening", audio: `a${i}`, duration: 400, certified }));
  it("keeps assembled Listening unavailable until Parts 1 to 4 are each approved", () => {
    const base = { papers: [], tasks: [], scenarios: [] };
    expect(codes(generate(req({ kind: "listening" }), ctx(pool({ ...base, sections: parts(null) }))))).toEqual(["listening_not_approved"]);
    expect(codes(generate(req({ kind: "listening" }), ctx(pool({ ...base, sections: parts(ok, 3) }))))).toEqual(["listening_not_approved"]);
    const c = made(generate(req({ kind: "listening" }), ctx(pool({ ...base, sections: parts(ok) })))).components[0];
    expect(c.provenance).toBe("assembled");
    expect(c.sections.map((s) => s.id)).toEqual(["p1", "p2", "p3", "p4"]);
  });
  it("joins Reading passages only when their own numbers run 1 to 40, from different tests", () => {
    const list = [sec("x1", 1, 13, { test: "X" }), sec("x2", 14, 26, { test: "X" }), sec("y2", 14, 27, { test: "Y" }), sec("z3", 27, 40, { test: "Z" }), sec("w3", 28, 40, { test: "W" })];
    expect(assemble(list, 3)?.map((s) => s.id)).toEqual(["x1", "y2", "w3"]);
    expect(assemble(list.filter((s) => s.id !== "w3"), 3)).toBeNull();
  });
  it("prefers a complete original, then uses an unseen assembled paper once the originals are used up", () => {
    const p = pool();
    p.sections = p.sections.map((s) => ({ ...s, certified: ok }));
    expect(made(generate(req({ kind: "reading" }), ctx(p))).components[0].provenance).toBe("certified_paper");
    const seen = Object.fromEntries(["r1", "r2", "r3"].map((id) => [id, { count: 1, last: "2026-12-01" }]));
    const extra = [sec("n1", 1, 13, { certified: ok, test: "n1" }), sec("n2", 14, 26, { certified: ok, test: "n2" }), sec("n3", 27, 40, { certified: ok, test: "n3" })];
    const c = made(generate(req({ kind: "reading" }), ctx({ ...p, sections: [...p.sections.map((s) => ({ ...s, certified: null })), ...extra] }, { exposure: seen }))).components[0];
    expect(c.provenance).toBe("assembled");
    expect(c.repeat).toBe(false);
  });
  it("checks the structure of a complete paper", () => {
    expect(paperIssues("reading", paper("r", [[1, 13], [14, 26], [27, 40]]).sections)).toEqual([]);
    expect(paperIssues("reading", paper("r", [[1, 13], [14, 26], [28, 40]]).sections)).toContain("numbering");
    expect(paperIssues("reading", paper("r", [[1, 20], [21, 40]]).sections)).toContain("structure");
    expect(paperIssues("listening", [sec("l", 1, 40, { area: "Listening", duration: 300 })])).toContain("recording_too_short");
  });
});

describe("variety", () => {
  it("avoids attempted papers while an unseen one is left, then repeats and says so", () => {
    for (let i = 0; i < 10; i++) expect(made(generate(req({ kind: "reading", seed: `v${i}` }), ctx(pool(), { exposure: { r1: { count: 1, last: "a" }, "r3-s1": { count: 1, last: "a" } } }))).components[0].paper?.id).toBe("r2");
    const all = { r1: { count: 1, last: "2026-12-03" }, r2: { count: 1, last: "2026-12-01" }, r3: { count: 2, last: "2026-11-01" } };
    const c = made(generate(req({ kind: "reading" }), ctx(pool(), { exposure: all })));
    expect(c.components[0]).toMatchObject({ repeat: true, paper: { id: "r2" } });
    expect(c.notes.join(" ")).toMatch(/earlier attempt/);
  });
  it("prefers a kind of visual not used recently and a different theme for Task 2", () => {
    const themed = pool({ tasks: [task("a1", 1, { themes: ["Work"] }), task("a2", 1, { visual: "map", themes: ["Work"] }), task("b1", 2, { themes: ["Work"] }), task("b2", 2, { themes: ["Food"] })] });
    for (let i = 0; i < 10; i++) {
      const w = made(generate(req({ kind: "writing", seed: `w${i}` }), ctx(themed, { recentVisuals: ["bar"] }))).components[0];
      expect(w.tasks.map((t) => t.id)).toEqual(["a2", "b2"]);
    }
  });
  it("keeps Speaking coherent: one scenario, or a cue card and discussion on the same topic", () => {
    for (let i = 0; i < 10; i++) {
      const s = made(generate(req({ kind: "speaking", seed: `x${i}` }), ctx())).components[0].speaking;
      expect([["s1", "s2", "s3"], ["t1", "t2", "t3"]]).toContainEqual(s?.parts.map((p) => p.id));
      const free = made(generate(req({ kind: "speaking", tier: "practice", timing: "untimed", seed: `y${i}` }), ctx(pool({ scenarios: [] })))).components[0].speaking;
      expect(["s2|s3", "t2|t3"]).toContain(`${free?.parts[1].id}|${free?.parts[2].id}`);
      expect(free?.origin).toBe("practice");
    }
  });
});

describe("other sets", () => {
  it("combines two to four different skills in test order", () => {
    expect(made(generate(req({ kind: "combination", skills: ["writing", "listening"] }), ctx())).components.map((x) => x.skill)).toEqual(["listening", "writing"]);
    expect(generate(req({ kind: "combination", skills: ["writing", "writing"] }), ctx()).ok).toBe(false);
    expect(generate(req({ kind: "combination", skills: ["writing"] }), ctx()).ok).toBe(false);
  });
  it("builds a question-type test from whole groups of that type only", () => {
    const p = pool({ papers: [] , sections: [sec("m", 1, 10, { groups: [{ id: "g1", type: "headings", first: 1, last: 5, items: 5 }, { id: "g2", type: "choice", first: 6, last: 10, items: 5 }] }), sec("n", 1, 6)] });
    const c = made(generate(req({ kind: "question_type", tier: "practice", timing: "timed", skill: "reading", type: "headings" }), ctx(p))).components[0];
    expect(c.sections).toEqual([expect.objectContaining({ id: "m", groups: ["g1"], first: 1, last: 5 })]);
    expect(c.seconds).toBe(5 * 90);
    expect(codes(generate(req({ kind: "question_type", tier: "practice", timing: "timed", skill: "reading", type: "labelling" }), ctx(p)))).toEqual(["type_no_material"]);
  });
  it("aims an adaptive set at the weakest question types and explains itself", () => {
    const g = (type: "headings" | "choice" | "verification") => [{ id: `g-${type}`, type, first: 1, last: 5, items: 5 }];
    const p = pool({ papers: [], sections: [sec("h", 1, 5, { groups: g("headings") }), sec("c", 1, 5, { groups: g("choice") }), sec("v", 1, 5, { groups: g("verification") })] });
    const needs = [["reading.main_ideas", "strength"], ["reading.choice", "needs_work"], ["reading.verification", "strength"], ["reading.matching", "strength"], ["reading.detail", "strength"]].map(([id, state]) => ({ id, state: state as "strength", samples: 20 }));
    const c = made(generate(req({ kind: "adaptive", tier: "practice", timing: "timed" }), ctx(p, { needs })));
    expect(c.components.find((x) => x.skill === "reading")?.sections.map((s) => s.id)).toEqual(["c"]);
    expect(c.notes.join(" ")).toMatch(/multiple choice/);
    expect(generate(req({ kind: "adaptive" }), ctx(p)).ok).toBe(false);
  });
  it("ties strict timing to examinations", () => {
    expect(generate(req({ timing: "untimed" }), ctx()).ok).toBe(false);
    expect(made(generate(req({ kind: "reading", tier: "practice", timing: "untimed" }), ctx())).components[0].seconds).toBeNull();
  });
});

describe("scoring rules", () => {
  it("maps raw marks only between the marks IELTS publishes", () => {
    expect(rawToBand("listening", 16)).toEqual({ low: 5, high: 5.5 });
    expect(rawToBand("reading", 15)).toEqual({ low: 5, high: 5.5 });
    expect(rawToBand("listening", 15)).toBeNull();
    expect(rawToBand("reading", 29)).toEqual({ low: 6, high: 6.5 });
    expect(rawToBand("reading", 30)).toEqual({ low: 7, high: 7.5 });
    expect(rawToBand("listening", 40)).toEqual({ low: 8, high: 9 });
  });
  it("rounds the overall band as published", () => {
    expect([6.25, 3.875, 6.125, 6.75].map(nearestHalf)).toEqual([6.5, 4, 6, 7]);
    const p = (n: number) => ({ low: n, high: n });
    expect(overallBand([p(6.5), p(6.5), p(5), p(7)])).toEqual({ low: 6.5, high: 6.5 });
    expect(overallBand([p(6), p(6), p(6)])).toBeNull();
  });
  it("counts Task 2 twice", () => {
    expect(writingBand(5, 6.5)).toBe(6);
    expect(writingBand(8, 5)).toBe(6);
  });
});
