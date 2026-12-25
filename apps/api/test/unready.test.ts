import { describe, expect, it } from "vitest";
import { whyHidden } from "../src/admin/unready";

const q = (area: string, body: string, more: { cue?: string | null; asset?: string | null } = {}) => whyHidden({ area, body, cue: null, asset: null, ...more });

describe("why a question is hidden from learners", () => {
  it.each([
    "Some people prefer trains to planes. Discuss both views and give your opinions.",
    "Phones have replaced letters.Do you agree or disagree.",
    "Fewer people cook at home. Give possible reasons and offer solutions.",
    "Many towns now build cycle lanes. Is this a positive or negative development.",
    "More people work at night. Do the advantages of this outweigh the disadvantages.",
    "Museums are losing visitors. Why is this the case and what can be done about it",
    "Libraries lend tools as well as books. How can they reach more people.",
  ])("recognises a complete essay question that lacks a question mark: %s", (body) => {
    expect(q("Academic Writing Task 2", body)).toMatchObject({ usable: true });
  });

  it.each([
    "Some councils now encourage families to grow vegetables on empty land.",
    "Many people work from home, and some believe that the disadvantages outweigh the advantages.",
    "However, others think the money should be spent on other things.",
  ])("reports an essay topic without a question: %s", (body) => {
    expect(q("Academic Writing Task 2", body)).toEqual({ usable: false, problem: expect.stringContaining("question itself is missing") });
  });

  it("reports a damaged character, which a learner would see", () => {
    expect(q("Academic Writing Task 2", "It is the buyer\uFFFDs choice. Do you agree or disagree?")).toEqual({ usable: false, problem: expect.stringContaining("damaged") });
  });

  it("asks for leftover website text to be removed even when the question is complete", () => {
    for (const tail of ["Read a similar writing topic here.", "Sample answer coming soon!"])
      expect(q("General Training Writing Task 2", `Why is this? What can be done?\n${tail}`)).toEqual({ usable: false, problem: expect.stringContaining("website") });
  });

  it("tells a letter that only lacks its instruction from one without its points", () => {
    const points = "You lost an umbrella on a bus.\nWhat it looks like\nWhere you sat\nHow to reach you";
    expect(q("General Training Writing Task 1", points)).toEqual({ usable: true, problem: expect.stringContaining("Write a letter") });
    expect(q("General Training Writing Task 1", "Write a letter to your manager.")).toEqual({ usable: false, problem: expect.stringContaining("points") });
  });

  it("reports scanned text and missing pictures in Academic Task 1", () => {
    expect(q("Academic Writing Task 1", "The chart sh0ws 4 | sa1es { x", { asset: "a" })).toEqual({ usable: false, problem: expect.stringContaining("scan") });
    expect(q("Academic Writing Task 1", "The chart shows sales. Summarise the information.")).toEqual({ usable: false, problem: expect.stringContaining("picture") });
  });

  it("reports a cue card without its points", () => {
    expect(q("Speaking Part 2", "Describe a busy street.", { cue: "Describe a busy street.\nYou should say\uff1a" })).toEqual({ usable: false, problem: expect.stringContaining("points") });
  });

  it("always gives a reason", () => {
    for (const area of ["Speaking Part 1", "Speaking Part 3", "Academic Writing Task 1", "Something new"]) expect(q(area, "x", { asset: "a" }).problem).not.toBe("");
  });
});
