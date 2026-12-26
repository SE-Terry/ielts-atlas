import { describe, expect, it } from "vitest";
import { disclosureV1, syntheticEventsV1, type DisclosureV1 } from "@atlas/contracts/ai";
import { passagePosition, transcriptPosition } from "@atlas/contracts/education";
import { applyEvent, blocks, exchanges, NO_EVENTS, readEvents, refFrom, tutorHref } from "@/lib/companion";
import { claimsOf, evidenceOf, oneReviewer, PLACE } from "@/lib/evidence";
import { patience, pickVoice } from "@/lib/speech";
import { cueLines, lineOf } from "@/components/speaking/script";
import { statusOf } from "../app/(learning)/assessments/list";

describe("links to the tutor", () => {
  it("carries a record there and back, and nothing malformed", () => {
    const id = "6e1d5f0e-54f2-4c22-9a3b-0c1d2e3f4a5b";
    for (const ref of [{ type: "assessment", id }, { type: "practice", id, item: "abc:12" }, { type: "textbook", id: "mindset 2", page: 14 }, { type: "workbook", id, activity: "a-1" }, { type: "plan", id: "current" }] as const) {
      const href = tutorHref(ref);
      expect(refFrom(new URLSearchParams(href.split("?")[1]))).toEqual(ref);
    }
    for (const bad of ["about=assessment&id=1", "about=essay&id=2", "id=2", "about=textbook&id=x&page=-1", "about=textbook&id=x&page=two"]) expect(refFrom(new URLSearchParams(bad)), bad).toBeNull();
  });
});

describe("answers", () => {
  it("finds paragraphs and lists and keeps everything else as text", () => {
    expect(blocks("First.\n\n- one\n- two\n1. a\n2. b\n**Bold** start\n<b>raw</b>")).toEqual([
      { kind: "text", text: "First." }, { kind: "list", ordered: false, items: ["one", "two"] }, { kind: "list", ordered: true, items: ["a", "b"] }, { kind: "text", text: "**Bold** start" }, { kind: "text", text: "<b>raw</b>" },
    ]);
  });
  it("pairs each question with its answer", () => {
    const m = (id: string, role: "user" | "assistant") => ({ id, role }) as never;
    expect(exchanges([m("1", "user"), m("2", "assistant"), m("3", "user")]).map((x) => [x.question.id, x.answer?.id ?? null])).toEqual([["1", "2"], ["3", null]]);
  });
});

describe("tutor events of the shared contract", () => {
  const raw = syntheticEventsV1.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");
  const follow = (chunks: string[], from = NO_EVENTS) => {
    let live = from;
    let buffer = "";
    for (const chunk of chunks) {
      const r = readEvents(buffer + chunk);
      buffer = r.rest;
      for (const e of r.events) live = applyEvent(live, "demo", e);
    }
    return live;
  };
  it("survives cuts between network chunks and events that arrive twice", () => {
    const whole = { text: "Compare the units.", seq: 3, end: "complete" };
    for (let cut = 1; cut < raw.length; cut += 7) expect(follow([raw.slice(0, cut), raw.slice(cut)]), String(cut)).toEqual(whole);
    expect(follow([raw, raw])).toEqual(whole);
  });
  it("takes no event out of order, after the end, or of another message", () => {
    const [queued, generating, delta] = syntheticEventsV1;
    expect(applyEvent(NO_EVENTS, "demo", delta)).toBe(NO_EVENTS); // a gap: ask again from the last one
    const two = applyEvent(applyEvent(NO_EVENTS, "demo", queued), "demo", generating);
    expect(applyEvent(two, "other", delta)).toBe(two);
    expect(applyEvent(two, "demo", queued)).toBe(two);
    const stopped = applyEvent(two, "demo", { v: 1, id: "demo", seq: 2, type: "cancelled" });
    expect(stopped.end).toBe("cancelled");
    expect(applyEvent(stopped, "demo", { v: 1, id: "demo", seq: 3, type: "delta", text: "late" })).toBe(stopped);
    expect(applyEvent(NO_EVENTS, "demo", { v: 1, id: "demo", seq: 1, type: "failed", reason: "quota" }).end).toBe("failed");
  });
  it("ignores what the contract does not define", () => {
    expect(readEvents('data: {"v":1,"id":"demo","seq":0,"type":"token"}\n\ndata: {"v":2,"id":"demo","seq":0,"type":"queued"}\n\ndata: nonsense\n\n').events).toEqual([]);
  });
});

describe("what is said about evidence", () => {
  const T1 = "Academic Writing Task 1";
  const reviewer = (o: Partial<DisclosureV1["reviewers"][number]> = {}): DisclosureV1["reviewers"][number] => ({ provider: "local", originalAvailable: true, received: ["text"], visual: "unavailable", canVerifyVisual: false, ...o });
  const report = (r: DisclosureV1["reviewers"], o: Partial<DisclosureV1> = {}) => disclosureV1.parse({ v: 1, unofficial: true, partial: false, disagreement: false, pronunciationLimited: false, reviewers: r, ...o });
  const text = (r: ReturnType<typeof reviewer>, skill = "writing") => evidenceOf(report([r]), skill, T1)?.reviewers[0].text ?? "";

  it("never calls data about a picture looking at the picture", () => {
    const data = text(reviewer({ received: ["text", "structured"], visual: "supplied", canVerifyVisual: true }));
    expect(data).toContain("as text");
    expect(data).toContain("did not see the picture");
    expect(text(reviewer({ provider: "gemini", received: ["text", "image"], visual: "supplied", canVerifyVisual: true }))).toBe("Was sent the original picture.");
  });
  it("tells unavailable, withheld and uncertain apart, whatever originals exist", () => {
    expect(text(reviewer())).toContain("No picture or data was available");
    expect(text(reviewer({ visual: "withheld" }))).toContain("held back");
    expect(text(reviewer({ received: ["text", "image"], visual: "uncertain" }))).toContain("was not sure");
    expect(text(reviewer({ received: ["text", "image"], visual: "supplied", canVerifyVisual: false }))).toContain("could not check your figures");
    expect(text(reviewer({ originalAvailable: true }))).not.toMatch(/was (sent|given)/i); // available is not received
  });
  it("claims nothing from a value that a later version of the contract may add", () => {
    const later = (o: object) => evidenceOf({ ...report([]), reviewers: [{ ...reviewer(), ...o } as never] }, "writing", T1)?.reviewers[0].text ?? "";
    expect(later({ visual: "unsupported" })).toContain("not clear");
    expect(later({ received: ["text", "hologram"], visual: "supplied" })).toContain("not clear");
    expect(later({ received: ["text", "structured"], visual: "unsupported", canVerifyVisual: true })).toContain("could not check your figures");
    expect(later({ provider: "third-reviewer", visual: "withheld" })).toContain("held back");
  });
  it("says who heard a recording", () => {
    expect(text(reviewer({ received: ["text", "audio"], visual: "not_applicable" }), "speaking")).toBe("Heard your recording.");
    expect(text(reviewer({ visual: "not_applicable" }), "speaking")).toContain("did not hear you");
  });
  it("names a Writing report that was never combined as such, and one reviewer as one", () => {
    const a = (skill: "writing" | "speaking", estimatedTaskBand: number | null) => statusOf({ status: "partially_completed", skill, estimatedTaskBand }).label;
    expect(a("writing", null)).toBe("Reviews not combined");
    expect([a("writing", 6), a("speaking", null)]).toEqual(["One reviewer only", "One reviewer only"]);
    expect(statusOf({ status: "completed", skill: "writing", estimatedTaskBand: 6 }).label).toBe("Ready");
  });
  it("does not call a review unfinished when only the combined report is missing", () => {
    const notes = (n: number) => evidenceOf(report([reviewer(), reviewer({ provider: "gemini" })].slice(0, n), { partial: true }), "writing", T1)?.notes.join(" ");
    expect(notes(2)).toContain("Both reviews were finished, but they could not be combined");
    expect(notes(2)).not.toContain("Not every review");
    expect(notes(1)).toContain("Not every review was finished");
  });
  it("warns about a missing second review only when one was asked for", () => {
    expect(oneReviewer("dual")).toMatchObject({ tone: "warn", text: expect.stringContaining("only one finished") });
    for (const mode of ["local", "cloud"]) {
      expect(oneReviewer(mode)).toMatchObject({ tone: "info" });
      expect(oneReviewer(mode).text).not.toMatch(/only|finish|complete/i);
    }
  });
  it("shows partial and disputed reports and the limits of pronunciation, and says when nothing was recorded", () => {
    expect(evidenceOf(report([], { partial: true, disagreement: true, pronunciationLimited: true }), "speaking", null)?.notes).toHaveLength(3);
    expect(evidenceOf(undefined, "writing", T1)).toMatchObject({ unknown: true });
    expect(evidenceOf(undefined, "writing", "Academic Writing Task 2")).toBeNull();
    expect(evidenceOf(undefined, "writing", "General Training Writing Task 1")).toBeNull();
  });
  it("keeps claims as opinions and drops anything malformed", () => {
    expect(claimsOf([{ claim: "Rail rose", verdict: "contradicted", basis: "It fell." }, { claim: "x", verdict: "true", basis: "y" }, null, "text"])).toHaveLength(1);
    expect(claimsOf(undefined)).toEqual([]);
  });
  it("has words for every way a place can be known, and no quotation when only the section is", () => {
    const methods = [...passagePosition.shape.verificationMethod.options, ...transcriptPosition.shape.verificationMethod.options];
    for (const m of methods) expect(PLACE[m]?.label, m).toBeTruthy();
    expect(PLACE.section_level_only.quote).toBeNull();
    expect(PLACE.absent_not_given.quote).toContain("does not settle");
  });
});

describe("the examiner", () => {
  const voice = (lang: string, localService: boolean, name = lang) => ({ lang, localService, name, default: false });
  it("uses only an English voice on this device", () => {
    expect(pickVoice([voice("en-GB", false), voice("vi-VN", true)])).toBeNull();
    expect(pickVoice([voice("en-US", true), voice("en-GB", false), voice("en_GB", true, "near")])?.name).toBe("near");
    expect(pickVoice([voice("en-GB", true, "eSpeak English"), voice("en-US", true, "natural")])?.name).toBe("natural");
    expect(pickVoice([])).toBeNull();
    expect(patience("Where do you live?")).toBeGreaterThan(4000);
  });
  it("shows the question, the card or the introduction", () => {
    const part = { part: 1, questions: ["1. Do you live near water?", "2) Why?"], cue: null } as never;
    expect(lineOf({ phase: "ask", question: 0 }, part)).toBe("Do you live near water?");
    expect(lineOf({ phase: "ask", question: 1 }, part)).toBe("Why?");
    expect(lineOf({ phase: "intro", question: 0 }, part)).toContain("first part");
    expect(cueLines("Describe a trip.\n\nYou should say:\n- when")).toEqual(["Describe a trip.", "You should say:", "- when"]);
  });
});
