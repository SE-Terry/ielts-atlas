import type { Prompt } from "@atlas/contracts";
import { promptStatement } from "./titles";

/** Atlas made these tasks itself, so the web can only have samples for similar ones. */
const OWN = new Set(["atlas-practice", "atlas-academic"]);
/** Private files: their text is not sent to Google (docs/ai-privacy.md). */
const PRIVATE = new Set(["legacy-msg"]);
/** Sites that publish learners' own essays, which fill the first page of results. */
const LEFT_OUT = "-site:writing9.com -site:engnovate.com";
/** Google reads 32 words; the kind of task and the sites left out need up to ten. */
const MAX_WORDS = 22;

const VISUALS: Record<string, string> = {
  line: "line graph",
  bar: "bar chart",
  pie: "pie chart",
  table: "table",
  multiple: "mixed charts",
  map: "map",
  process: "process diagram",
};

/** What a task sheet says after the task itself. */
const INSTRUCTIONS = /\b(?:Summari[sz]e the (?:information|main)|Spend about \d+ minutes|Give reasons for your answer|Write at least \d+ words|You do not need to write any address)\b.*$/i;
const firstSentence = (text: string) => /^.*?[.?!](?=\s|$)/.exec(text)?.[0] ?? text;
const withoutYears = (text: string) => text.replace(/\s+(?:(?:in|between|from|over|by|for)\s+)?\d{4}(?:\s+(?:and|to)\s+(?:\d{4}|today|the present day))?\b/g, "");

/** "The line graph compares fuel exports in India and Vietnam from 2003 to 2023." → "fuel exports" */
const chartTopic = (sentence: string) =>
  sentence
    .replace(/^(?:The|These)\s+(?:(?:line|bar|pie|two|and|graphs?|charts?|tables?)\s+)+/i, "")
    .replace(/^(?:compares?|gives? figures for|shows? the breakdown of|shows? how|shows?|illustrates?)\s+(?:the\s+)?/i, "")
    .replace(/\s+(?:changed\s+|(?:was|were) distributed across \w+ categories\s+)?in\s+(?:the\s+)?\p{Lu}.*$/u, "");

/** Words only: quotation marks, a leading minus or a colon would be orders to Google. */
const plainWords = (text: string) =>
  (text.replace(/(?<=\p{L})\uFFFD(?=\p{L})/gu, "'").match(/[\p{L}\p{N}]+(?:['’.\-–/][\p{L}\p{N}]+)*/gu) ?? []).map((w) => (w === "OR" ? "or" : w));

/** A Google search for sample answers to a Writing task, or null where Atlas does not offer one. */
export function sampleSearch(p: Pick<Prompt, "area" | "source" | "visual" | "body" | "cue">): { href: string; similar: boolean } | null {
  if (PRIVATE.has(p.source)) return null;
  const similar = OWN.has(p.source);
  const statement = promptStatement(p)
    .replace(/Sample IELTS General Training Writing Task \d/gi, "")
    .replace(/Write about the following topic\s*[.:]?/gi, "")
    .replace(INSTRUCTIONS, "");
  let kind = "IELTS Writing Task 2 sample answer";
  let task = statement;
  if (p.area === "General Training Writing Task 1") kind = "IELTS General Training letter sample answer";
  else if (p.area === "Academic Writing Task 1") {
    kind = ["IELTS Writing Task 1", VISUALS[p.visual ?? ""], "sample answer"].filter(Boolean).join(" ");
    task = firstSentence(statement);
    if (similar) task = p.visual === "map" || p.visual === "process" ? withoutYears(task) : chartTopic(task);
  }
  const q = [kind, ...plainWords(task).slice(0, MAX_WORDS), LEFT_OUT].join(" ");
  return { href: `https://www.google.com/search?${new URLSearchParams({ q })}`, similar };
}
