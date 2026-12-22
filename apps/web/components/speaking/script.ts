import type { Interview, InterviewPart } from "@atlas/contracts";
import { cleanQuestion } from "@/components/practice/speaking";
import { tidy } from "@/components/practice/writing";

/** What the examiner says between questions. Written for Atlas; always shown as text as well. */
export const OPENING: Record<number, string> = {
  1: "In this first part, I'd like to ask you some questions about yourself.",
  2: "Now I'm going to give you a topic. You have one minute to think about it, and then I'd like you to talk for one to two minutes.",
  3: "We've been talking about this topic, and I'd like to discuss some more general questions connected with it.",
};
export const START_TALKING = "Your minute is over. Please start speaking when you are ready.";
export const PART_NAME: Record<number, string> = { 1: "Part 1: about you", 2: "Part 2: your talk", 3: "Part 3: discussion" };
export const PART_HOW: Record<number, string> = {
  1: "Answer each question in two or three sentences. All your answers go into one recording.",
  2: "One minute to prepare, with notes if you like. Then talk for one to two minutes.",
  3: "Give reasons and examples. All your answers go into one recording.",
};

/** The question in front of the learner now. */
export function lineOf(i: Pick<Interview, "phase" | "question">, part: InterviewPart): string {
  if (i.phase === "ask") return cleanQuestion(part.questions[i.question] ?? "");
  if (i.phase === "prepare" || i.phase === "speak") return tidy(part.cue ?? "").split("\n")[0];
  return OPENING[part.part] ?? "";
}
export const cueLines = (cue: string | null) => tidy(cue ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
