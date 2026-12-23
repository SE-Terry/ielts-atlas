/** Phase 10A rules that need no server, and the contracts of Phase 10B and 10C through their own fixtures. */
import { beforeAll, describe, expect, it } from "vitest";
import { syntheticEventsV1 } from "../../../packages/contracts/ai";
import { syntheticEducationFixturesV1 as fixture } from "../../../packages/contracts/education";
import { readingNote, writePackage } from "./education-package";

const ready = Boolean(process.env.PHASE10_TEST_DATABASE_URL);
describe.skipIf(!ready)("companion rules", () => {
  // A synthetic package is accepted only by scripted providers on a test database. Nothing connects to it here.
  beforeAll(() => {
    process.env.AI_TEST_PROVIDERS = "scripted";
    process.env.DATABASE_URL = String(process.env.PHASE10_TEST_DATABASE_URL).replace(/[^/]+$/, "atlas_test_rules");
  });
  it("turns a stored answer into the shared events, once each, from any place", async () => {
    const { eventsAfter } = await import("../src/companion/events");
    const { tutorEvent } = await import("../../../packages/contracts");
    const row = (o: object) => ({ status: "pending", stage: "preparing", content: "", error: null, ...o });
    for (const e of syntheticEventsV1) expect(tutorEvent.parse(e)).toEqual(e); // the browser accepts what the contract defines
    expect(eventsAfter("m", -1, row({}))).toEqual([{ v: 1, id: "m", seq: 0, type: "queued" }]);
    expect(eventsAfter("m", 0, row({ stage: "generating", content: "never sent early" }))).toEqual([{ v: 1, id: "m", seq: 1, type: "generating" }]);
    const text = `${"A long answer 🙂 with a list.\n".repeat(20)}End.`;
    const all = eventsAfter("m", -1, row({ status: "complete", stage: null, content: text }));
    expect(all.map((e) => e.seq)).toEqual(all.map((_, n) => n));
    expect(all.map((e) => e.type).filter((t, n, l) => t !== l[n - 1])).toEqual(["queued", "generating", "delta", "complete"]);
    expect(all.flatMap((e) => (e.type === "delta" ? [e.text] : [])).join("")).toBe(text);
    for (const after of [0, 1, 3, all.length - 1]) expect(eventsAfter("m", after, row({ status: "complete", stage: null, content: text }))).toEqual(all.slice(after + 1));
    // The end always follows what was received, and says why in the contract's four words.
    for (const [error, reason] of [["exam_active", "restricted"], ["context_gone", "restricted"], ["budget", "quota"], ["invalid_output", "invalid_output"], ["timeout", "unavailable"], [null, "unavailable"]] as const)
      expect(eventsAfter("m", 1, row({ status: "failed", stage: null, error }))).toEqual([{ v: 1, id: "m", seq: 2, type: "failed", reason }]);
    expect(eventsAfter("m", 0, row({ status: "cancelled", stage: null }))).toEqual([{ v: 1, id: "m", seq: 1, type: "cancelled" }]);
  });

  it("routes a question to one provider, and private material never outside", async () => {
    const { decide: route } = await import("../../../packages/ai/routing");
    const decide = (a: Parameters<typeof route>[1], o: Parameters<typeof route>[2]) => route("tutor", a, o);
    const local = { external: false, text: true } as never, gemini = { external: true, text: true } as never;
    const who = { owner: "a", subject: "a", cloudConsent: true, localOnly: false };
    expect(decide(who, { mode: "dual", local, gemini })).toEqual({ providers: ["gemini"], reason: "single" });
    expect(decide({ ...who, localOnly: true }, { mode: "dual", local, gemini })).toEqual({ providers: ["local"], reason: "single" });
    expect(decide({ ...who, cloudConsent: false }, { mode: "dual", local, gemini }).providers).toEqual(["local"]);
    expect(decide(who, { mode: "local", local, gemini }).providers).toEqual(["local"]);
    expect(decide({ ...who, localOnly: true }, { mode: "dual", gemini })).toEqual({ providers: [], reason: "unavailable" }); // no fallback to the cloud
    expect(decide(who, { deterministic: true, local, gemini }).providers).toEqual([]);
    expect(() => decide({ ...who, subject: "b" }, { local, gemini })).toThrow();
  });

  it("claims no more about the evidence than the record knows", async () => {
    const { studyNote, noteText } = await import("../src/companion/education");
    const passage = "The town   is old.\nIts clock runs a little slow, and nobody minds.";
    const quote = "Its clock runs a little slow";
    const note = (m: Parameters<typeof readingNote>[1], excerpt: string | null) => studyNote(readingNote("q", m, excerpt), passage);
    expect(note("exact_substring_match", quote)).toMatchObject({ method: "exact_substring_match", excerpt: quote });
    expect(note("lexical_paraphrase_alignment", `${quote}…`)).toMatchObject({ method: "lexical_paraphrase_alignment", excerpt: quote });
    expect(note("absent_not_given", quote)).toMatchObject({ method: "absent_not_given", excerpt: quote });
    // The record knows only the section: its character numbers and excerpt are not evidence.
    expect(note("section_level_only", quote)).toMatchObject({ method: "section_level_only", excerpt: null });
    // A sentence that is not in this learner's text is never quoted, whatever the record says.
    expect(note("exact_substring_match", "The clock is fast")).toMatchObject({ method: "section_level_only", excerpt: null });
    expect(note("exact_substring_match", null)).toMatchObject({ method: "section_level_only", excerpt: null });
    expect(note("exact_substring_match", quote)).not.toHaveProperty("passagePosition");
    // On the page the words stand in their whole sentence; the model is still given the words alone.
    expect(note("exact_substring_match", "a little slow").display).toBe("Its clock runs a little slow, and nobody minds.");
    expect(noteText(note("exact_substring_match", "a little slow"), false)).toContain('"a little slow"');
    const { inSentence } = await import("../src/companion/education");
    expect(inSentence(`${"long ".repeat(80)}found words ${"more ".repeat(80)}`, "found words")).toBe("…found words…");
    expect(inSentence('He said "stop." Then he left the old mill. It fell.', "he left")).toBe("Then he left the old mill.");
    expect(noteText(note("section_level_only", quote), false)).toMatch(/exact sentence is NOT known/);
    expect(noteText(note("absent_not_given", quote), false)).toMatch(/does NOT settle it/);
    const heard = studyNote(fixture.listeningExplanation, fixture.listeningExplanation.sourceEvidenceRef.excerpt);
    expect(heard.method).toBe("exact_transcript_match");
    expect(noteText(heard, true)).toMatch(/never give one/);
    expect(noteText(note("exact_substring_match", quote), false)).toMatch(/not been checked by a person/);
  });

  it("reads the educational package only when it is whole and of this catalogue", async () => {
    const { readPackage } = await import("../src/companion/education");
    const good = await readPackage(writePackage("cat-1"), "cat-1");
    expect(good.version).toMatch(/^synthetic-edu@[0-9a-f]{12}$/);
    expect([...good.notes.keys()]).toEqual(["synthetic-reading-tfng-q1", "synthetic-listening-distractor-q4"]);
    await expect(readPackage(writePackage("cat-1"), "cat-2")).rejects.toThrow("another catalogue");
    await expect(readPackage(writePackage("cat-1", { damage: "reading-explanations.json" }), "cat-1")).rejects.toThrow("does not match");
    // Whole in itself, but not the approved package.
    const other = writePackage("cat-1", { patterns: [], pin: false });
    await expect(readPackage(other, "cat-1")).rejects.toThrow("not the approved one");
    await expect(readPackage(writePackage("cat-1", { patterns: [{ ...fixture.remediationPattern, extra: 1 } as never] }), "cat-1")).rejects.toThrow();
    const held = readingNote("held", "exact_substring_match", "x", { examAnswerVisibility: "held_out_never_runtime" });
    expect((await readPackage(writePackage("cat-1", { reading: [held] }), "cat-1")).notes.has("held")).toBe(false);
  });

  it("calls something a pattern only when separate sessions show it", async () => {
    const { standingOf } = await import("../src/companion/remediation");
    const t = fixture.remediationPattern.thresholds; // 2 for a sign, 3 in 2 sessions for a pattern
    expect(standingOf(t, { times: 1, sessions: 1, corroborated: true })).toBeNull();
    expect(standingOf(t, { times: 2, sessions: 1, corroborated: true })).toBe("observation");
    expect(standingOf(t, { times: 9, sessions: 1, corroborated: true })).toBe("observation"); // one bad paper
    expect(standingOf(t, { times: 3, sessions: 2, corroborated: true })).toBe("pattern");
    expect(standingOf(t, { times: 9, sessions: 9, corroborated: false })).toBe("observation"); // one AI's comments alone
    expect(standingOf(t, { times: 1, sessions: 1, corroborated: false })).toBeNull(); // a single AI comment
  });

  it("shows guided coaching only, each module for its own part", async () => {
    const { coachPart } = await import("../src/companion/speaking-coach");
    const { readPackage } = await import("../src/companion/education");
    const lessons = await readPackage(writePackage("cat-1"), "cat-1");
    expect(coachPart(1, ["Do you cook?"], lessons).modules.map((m) => m.id)).toEqual(["guided-1", "guided-all"]);
    expect(coachPart(3, ["Why?"], lessons).modules.map((m) => m.id)).toEqual(["guided-3", "guided-all"]);
    expect(coachPart(2, [], lessons)).toMatchObject({ modules: [{ id: "guided-all" }], limit: expect.stringContaining("Pronunciation") });
    expect(coachPart(2, [], null)).toMatchObject({ modules: [], limit: null });
  });

  it("takes only plain dictionary questions away from the tutor", async () => {
    const { wordAsked } = await import("../src/companion/quick");
    for (const [m, w] of [["What does meticulous mean?", "meticulous"], ["define ubiquitous", "ubiquitous"], ["meaning of “carry out”", "carry out"], ["What is the meaning of the word scarce?", "scarce"]] as const) expect(wordAsked(m), m).toBe(w);
    for (const m of ["What is coherence?", "What does the examiner look for in Part 3?", "Why is my band low?", "What does it mean if my two reviewers disagree about the same essay?", "How do I use however?"]) expect(wordAsked(m), m).toBeNull();
  });

  it("leads an interview through its parts in order", async () => {
    const { advance } = await import("../src/companion/interviews");
    const at = (part: number, phase: "intro" | "ask" | "prepare" | "speak" | "done", question = 0) => ({ mode: "guided" as const, part, phase, question });
    expect(advance(at(1, "intro"), "begin", 3, false)).toEqual({ part: 1, question: 0, phase: "ask" });
    expect(advance(at(2, "intro"), "begin", 0, false)).toEqual({ part: 2, question: 0, phase: "prepare" });
    expect(advance(at(1, "ask", 1), "next", 3, false)).toEqual({ part: 1, question: 2, phase: "ask" });
    expect(advance(at(1, "ask", 2), "next", 3, false)).toBeNull();
    expect(advance(at(2, "prepare"), "ready", 0, false)).toEqual({ part: 2, question: 0, phase: "speak" });
    expect(advance(at(2, "speak"), "finish_part", 0, false)).toBe("record_first");
    expect(advance(at(2, "prepare"), "finish_part", 0, true)).toBeNull();
    expect(advance(at(2, "speak"), "finish_part", 0, true)).toEqual({ part: 3, question: 0, phase: "intro" });
    expect(advance(at(3, "ask", 2), "finish_part", 3, true)).toMatchObject({ phase: "done" });
    expect(advance(at(1, "ask", 2), "restart_part", 3, false)).toEqual({ part: 1, question: 0, phase: "ask" });
    // A saved recording is never thrown away by a restart, and nothing moves after the end.
    expect(advance(at(1, "ask"), "restart_part", 3, true)).toBeNull();
    for (const a of ["begin", "next", "ready", "finish_part", "skip_part", "restart_part"] as const) expect(advance(at(3, "done"), a, 3, true), a).toBeNull();
  });
});
