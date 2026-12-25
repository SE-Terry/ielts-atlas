import type { GeminiPause } from "@atlas/contracts/ai";

/** Said wherever a learner would use Gemini while it rests. In the learner's own time: the limits start again at midnight UTC. */
export const geminiBack = ({ until, reason }: GeminiPause) =>
  `Google Gemini is not available until ${new Date(until).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}, because ${reason === "month" ? "this month's" : "today's"} limit for this site is used up.`;
