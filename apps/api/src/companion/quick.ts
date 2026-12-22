import type { Evidence } from "./contexts";
import { senseText, sensesOf } from "./contexts";
import { rows, sql } from "../../../../packages/database";

/**
 * Questions the dictionary answers better than a model: at once, free, and with nothing invented.
 * Only a plain "what does X mean" is taken; anything more goes to the tutor.
 */
const PATTERNS = [
  /^(?:what(?:'s| is| does)?(?: the)?(?: meaning of| definition of)?|define|meaning of|definition of)\s+(?:the word\s+)?["“'‘]?([a-z][a-z' -]{1,40}?)["”'’]?(?:\s+mean(?:s|ing)?)?\s*\??$/i,
];
export function wordAsked(message: string): string | null {
  const m = message.trim();
  // "What is coherence?" may ask about IELTS, not about a word, unless it says so.
  if (/^what(?:'s| is)\s/i.test(m) && !/meaning|definition|["“'‘]/i.test(m)) return null;
  if (/^what\s/i.test(m) && !/mean|definition/i.test(m) && !/["“'‘]/.test(m)) return null;
  for (const p of PATTERNS) {
    const w = p.exec(m)?.[1]?.trim();
    if (w && w.split(/\s+/).length <= 4) return w.toLowerCase();
  }
  return null;
}

export async function lookUp(owner: string, v: string, message: string): Promise<{ answer: string; source: Evidence; followups: string[] } | null> {
  const w = wordAsked(message);
  if (!w) return null;
  const senses = await sensesOf(v, w, null, null);
  if (!senses.length) return null;
  const [entry] = await rows<{ id: string; saved: boolean }>(sql`select e.id, exists(select 1 from cards c where c.id = e.id and c.owner = ${owner}) saved from vocabulary e where e.v = ${v} and lower(e.word) = ${w} order by e.id limit 1`);
  const lines = senses.slice(0, 4).map((s, i) => `${i + 1}. ${s.definitions[0]}${s.examples[0] ? ` For example: “${s.examples[0]}”` : ""}`);
  return {
    answer: `**${w}** has ${senses.length === 1 ? "this meaning" : "these common meanings"} in the dictionary [R1]:\n\n${lines.join("\n")}${entry ? `\n\n${entry.saved ? "It is already in your vocabulary deck." : "It is in the vocabulary list, so you can add it to your deck."}` : ""}`,
    source: { id: senses[0].id, title: `“${w}”`, locator: "Open English WordNet", kind: "dictionary_sense", standing: "verified_source", visibility: "cloud", href: entry ? `/vocabulary/${entry.id}` : `/vocabulary/dictionary?q=${encodeURIComponent(w)}`, content: senseText(w, senses[0]) },
    followups: [`Use “${w}” in an IELTS Writing sentence.`, `Which words go together with “${w}”?`],
  };
}
