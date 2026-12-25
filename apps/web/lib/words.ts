import type { WordLookUp, WordMeaning, WordTranslation } from "@atlas/contracts";

const WORDS = 5;
const LENGTH = 60;
const EDGE = 12;
const GAP = 8;
/** Less height than this is no use: then the card may lie over the word. */
const LEAST = 200;

/** A selection worth asking the server about: a word or a short phrase. The server decides whether a dictionary has it. */
export function selectable(selected: string): string | null {
  const text = selected.replace(/\s+/g, " ").trim();
  return text && text.length <= LENGTH && text.split(" ").length <= WORDS && /\p{L}/u.test(text) ? text : null;
}

/** The address of Cambridge's own free search box: an ordinary link, nothing is read from its site. */
export const cambridgeUrl = (word: string) => `https://dictionary.cambridge.org/search/english/direct/?q=${encodeURIComponent(word)}`;

/** The dictionaries behind these meanings, each once. */
export function creditsOf(meanings: WordMeaning[]) {
  const simple = meanings.find((m) => m.source === "simple");
  const credits = [];
  if (meanings.some((m) => m.source === "wordnet")) credits.push({ name: "Open English WordNet", href: "https://en-word.net/", licence: "CC BY 4.0" });
  if (simple) credits.push({ name: "Simple English Wiktionary", href: `https://simple.wiktionary.org/wiki/${encodeURIComponent(simple.headword.replaceAll(" ", "_"))}`, licence: "CC BY-SA 4.0" });
  return credits;
}

/** What was selected, when the dictionary has it under another word ("policies" under "policy"). */
export function selectedForm(selected: string, word: string): string | null {
  const plain = (s: string) => s.replace(/[’ʼ]/g, "'").replace(/\s+/g, " ").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").replace(/'s$/, "");
  return plain(selected).toLowerCase() === plain(word).toLowerCase() ? null : plain(selected);
}

export type Vietnamese = { state: "ready" | "waiting" | "unavailable" | "hidden"; text: string | null; corrected?: true };
export function vietnameseOf(found: WordLookUp, answer: WordTranslation | undefined, failed: boolean): Vietnamese {
  const { state, ...saved } = found.vietnamese;
  if (state !== "ask") return { state, ...saved };
  if (answer) return answer.state === "unknown" ? { state: "unavailable", text: null } : { ...answer, state: answer.state };
  return { state: failed ? "unavailable" : "waiting", text: null };
}

export type Box = { left: number; top: number; width: number; height: number };
type Size = { width: number; height: number };
/** Under the word, or above it when only that side has the room; made shorter rather than covering the word; always inside the window. */
export function place(word: Box, card: Size, view: Size): { left: number; top?: number; bottom?: number; maxHeight: number } {
  const left = Math.max(EDGE, Math.min(word.left + word.width / 2 - card.width / 2, view.width - card.width - EDGE));
  const under = word.top + word.height + GAP;
  const below = view.height - EDGE - under;
  const above = word.top - GAP - EDGE;
  const down = below >= card.height || (above < card.height && below >= above);
  if ((down ? below : above) >= Math.min(card.height, LEAST))
    return down ? { left, top: under, maxHeight: below } : { left, bottom: view.height - word.top + GAP, maxHeight: above };
  return { left, top: Math.max(EDGE, view.height - card.height - EDGE), maxHeight: view.height - 2 * EDGE };
}
