import type { InterviewPart } from "../../../../packages/contracts";
import type { Education } from "./education";

/**
 * Help shown in guided practice only: how each part works and how to extend an answer. Written for
 * Atlas (a teaching note, not an official source). The coaching modules of Phase 10C are added when its
 * package is present: only those of the mode `guided_coaching`. The modules of the other two modes tell
 * the server how to run a mock interview and a strict exam (no help at all), and are not shown.
 */
export const COACH_VERSION = "speaking-coach-1";
type Coaching = NonNullable<InterviewPart["coaching"]>;

const PARTS: Record<number, Omit<Coaching, "followups" | "modules" | "limit">> = {
  1: {
    aim: "Short, natural answers about you. Two or three sentences for each question is enough.",
    tips: ["Answer first, then add a reason or an example.", "If you do not understand, ask: “Could you say that again, please?”", "Do not learn answers by heart. An examiner notices."],
    phrases: ["I'd say that…", "Mostly because…", "It depends, but usually…", "For instance, last week…"],
  },
  2: {
    aim: "A talk of one to two minutes. Use the points on the card as your plan.",
    tips: ["Write key words in your minute, not sentences.", "Say why it mattered. That is where most talks run short.", "If you finish early, add how you feel about it now."],
    phrases: ["I'd like to talk about…", "What I remember most is…", "The reason it matters to me is…", "Looking back,…"],
  },
  3: {
    aim: "A discussion of ideas, not of your own life. Explain, compare and give a view.",
    tips: ["Give your view, a reason, then the other side.", "Talk about people in general: “many families”, “older people”.", "It is fine to take a second: “That's an interesting question. I think…”"],
    phrases: ["One reason might be…", "Compared with the past,…", "On the other hand,…", "In the long run, I think…"],
  },
};

/** A question an examiner could ask next. Chosen from the wording of the question, never from an answer: nothing listens. */
function followup(question: string, part: number) {
  const q = question.toLowerCase();
  if (part === 3) return /\bwhy\b/.test(q) ? "Can you think of another reason?" : /\b(should|important|better)\b/.test(q) ? "What would someone who disagrees say?" : "Do you think this will change in the future?";
  if (/^\W*(do|does|did|are|is|have|has|can|would)\b/.test(q)) return "Why is that?";
  if (/\b(how often|when|where|what time)\b/.test(q)) return "Has that changed since you were younger?";
  return "Can you give me an example?";
}
export function coachPart(part: number, questions: string[], lessons: Education | null): Coaching {
  const guided = (lessons?.speaking ?? []).filter((r) => r.mode === "guided_coaching" && (r.part === part || r.part === "all")).sort((a, b) => Number(a.part === "all") - Number(b.part === "all"));
  const modules = guided.map((r) => ({ id: r.id, title: r.title, guidance: r.coachingGuidance, practise: r.followUpFrame, caution: r.antiMemorizationNote }));
  return { ...PARTS[part], modules, limit: guided[0]?.pronunciationTranscriptLimitNotice ?? null, followups: part === 2 ? ["Would you do it again?", "Did other people feel the same way?"] : questions.map((q) => followup(q, part)) };
}
