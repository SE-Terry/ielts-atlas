import { describe, expect, it } from "vitest";
import { sampleSearch } from "@/lib/find-samples";

type Input = Parameters<typeof sampleSearch>[0];
const task2: Input = { area: "Academic Writing Task 2", source: "academic-writing-task2", visual: null, cue: null, body: "" };
const chart: Input = { ...task2, area: "Academic Writing Task 1", source: "atlas-practice", visual: "line" };
const END = " -site:writing9.com -site:engnovate.com";
const RUBRIC = "\n\nSummarise the main features and make relevant comparisons. Spend about 20 minutes on this task. Write at least 150 words.\n\nAtlas original practice";
const search = (p: Input) => new URL(sampleSearch(p)?.href ?? "").searchParams.get("q") ?? "";
/** The part of the search that comes from the task. */
const words = (p: Input) => search(p).replace(END, "").replace(/^.*?sample answer /, "");

describe("the search for sample answers", () => {
  it("asks Google with the task's own words and leaves out two sites of learners' essays", () => {
    const p = { ...task2, body: "Everybody should stay in school until 18. To what extent do you agree or disagree?" };
    expect(search(p)).toBe(`IELTS Writing Task 2 sample answer Everybody should stay in school until 18 To what extent do you agree or disagree${END}`);
    expect(sampleSearch(p)?.href).toMatch(/^https:\/\/www\.google\.com\/search\?q=IELTS/);
    expect(sampleSearch(p)?.similar).toBe(false);
  });
  it("searches Atlas's own charts by type and topic, without places and years", () => {
    const p = { ...chart, body: `The line graph compares fertiliser consumption in Turkmenistan, the United Kingdom and Mauritius at selected points from 1997 to 2022.${RUBRIC}` };
    expect(search(p)).toBe(`IELTS Writing Task 1 line graph sample answer fertiliser consumption${END}`);
    expect(sampleSearch(p)?.similar).toBe(true);
  });
  it.each([
    ["bar", "The bar chart shows how employment in agriculture changed in the Gambia, El Salvador and Romania over the period from 1993 to 2023.", "employment in agriculture"],
    ["pie", "The pie charts show the breakdown of employment by sector in Türkiye in 2002 and 2022.", "employment by sector"],
    ["table", "The table compares electricity generated from coal in Côte d'Ivoire, Peru and Sweden at selected points from 2010 to 2019.", "electricity generated from coal"],
    ["line", "The line graph gives figures for the availability of cash machines in Zimbabwe, Mozambique and Pakistan from 2007 to 2022.", "availability of cash machines"],
    ["pie", "The pie charts show how tourism revenue was distributed across five categories in Westford in 2000 and 2020.", "tourism revenue"],
    ["multiple", "The bar chart and table compare health spending as a share of GDP and per person in Algeria, Togo, Poland and Zambia in 2005 and 2015.", "health spending as a share of GDP and per person"],
  ])("finds the topic of a %s task", (visual, sentence, topic) => {
    expect(words({ ...chart, visual, body: sentence + RUBRIC })).toBe(topic);
  });
  it("keeps the sentence of Atlas's own maps and processes, without years", () => {
    const own = { ...chart, source: "atlas-academic" };
    expect(words({ ...own, visual: "map", body: `The floor plans show a local health clinic before and after a 2022 modernisation project.${RUBRIC}` })).toBe(
      "The floor plans show a local health clinic before and after a modernisation project",
    );
    expect(words({ ...own, visual: "map", body: `The two maps show how Riverton Harbour changed between 1995 and 2025.${RUBRIC}` })).toBe("The two maps show how Riverton Harbour changed");
    expect(words({ ...own, visual: "map", body: `The plans show the Northbank industrial zone in 2015 and a proposed zero-carbon district for 2035.${RUBRIC}` })).toBe("The plans show the Northbank industrial zone and a proposed zero-carbon district");
    expect(search({ ...own, visual: "process", body: `The diagram shows how a local bottling company handles returned glass bottles.${RUBRIC}` })).toContain("Task 1 process diagram sample answer The diagram shows");
  });
  it("leaves out what every task sheet says", () => {
    const body = "Sample IELTS General Training Writing Task 2\n\n\nTransport\n\nYou should spend about 40 minutes on this task.\nWrite about the following topic.\n\n  Some people say that using public transport is more convenient.\n What is your opinion about this?\n\nGive reasons for your answer and include any relevant examples.\n\nWrite at least 250 words.";
    expect(words({ ...task2, area: "General Training Writing Task 2", source: "idp", body })).toBe("Transport Some people say that using public transport is more convenient What is your opinion about this");
  });
  it("searches a letter as a letter", () => {
    const p = { ...task2, area: "General Training Writing Task 1", body: "Write a letter to your landlord to ask about repair work. Write\n– What the problem was" };
    expect(search(p)).toBe(`IELTS General Training letter sample answer Write a letter to your landlord to ask about repair work Write What the problem was${END}`);
  });
  it("offers no search for private files", () => {
    expect(sampleSearch({ ...chart, source: "legacy-msg", body: "The chart compares the transport preferences of young people in four countries." })).toBeNull();
  });
  it("cannot be steered by signs or damaged letters in a task", () => {
    expect(words({ ...task2, body: 'A "quoted" -word OR a person\uFFFDs site:example.com culture \uFFFD here' })).toBe("A quoted word or a person's site example.com culture here");
  });
  it("stays within the 32 words that Google reads", () => {
    const n = search({ ...task2, body: "word ".repeat(60) }).split(" ").length;
    expect(n).toBeLessThanOrEqual(32);
    expect(n).toBeGreaterThan(25);
  });
});
