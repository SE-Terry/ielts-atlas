/**
 * Why a question is hidden from learners, in the owner's words.
 *
 * The dataset marks a question "ready" with a strict text pattern (src/ielts_kb/normalization/catalog.py,
 * baseline_ready), so it also leaves out complete questions, such as an essay task that ends in a full stop.
 * `usable` is a hint that the text looks complete as it is. The owner decides.
 */
type Question = { area: string; body: string; cue: string | null; asset: string | null };
type Reason = { problem: string; usable: boolean };

const WEBSITE = /read a similar writing topic|sample answer coming soon/i;
/** A sentence that asks or instructs. The question mark is often missing, which is why these questions are here. */
const ASKS = /^(?:what|why|how|which|who|when|where|do|does|did|is|are|can|could|should|would|to what extent|in what ways?|discuss?|describe|explain|give|provide|state|suggest|compare)\b|\bagree or disagree\b|\bdiscuss both\b|\byour (?:own )?opinions?\b/i;
const asks = (text: string) => text.includes("?") || text.split(/[.!:;\n]+\s*/).some((sentence) => ASKS.test(sentence.trim()));
const lines = (text: string) => text.split("\n").filter((x) => x.trim()).length;

export function whyHidden({ area, body, cue, asset }: Question): Reason {
  const no = (problem: string): Reason => ({ problem, usable: false });
  const yes = (problem: string): Reason => ({ problem, usable: true });
  if (WEBSITE.test(body)) return no("Text from the website is left at the end. Remove it, then mark the question ready.");
  if (`${body}${cue ?? ""}`.includes("\uFFFD")) return no("A character is damaged and shows as \uFFFD. Correct it, then mark the question ready.");
  if (area === "Academic Writing Task 1") {
    return no(asset ? "The text was read from a scan and has errors. Correct it from its picture." : "The picture is missing.");
  }
  if (area.endsWith("Writing Task 2"))
    return asks(body)
      ? yes("The question looks complete. It was left out because it does not end with a question mark.")
      : no("The question itself is missing: only the topic is there.");
  if (area === "General Training Writing Task 1") {
    if (lines(body) < 4) return no("The points the letter must cover are missing.");
    return /write (?:a |an )?letter/i.test(body) ? yes("Not checked yet.") : yes("The task looks complete, but it does not say “Write a letter”.");
  }
  if (area === "Speaking Part 2") return lines(cue ?? body) < 4 ? no("The points on the cue card are missing.") : yes("Not checked yet.");
  if (area.startsWith("Speaking")) return no("No question was found in the text.");
  return no("Not checked yet.");
}
