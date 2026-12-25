/**
 * Words as text: what a learner selected, a pattern of the word list, and an entry of Simple English
 * Wiktionary (as extracted by kaikki.org). No database here, so all of it is tested directly.
 */
const MAX_WORDS = 5;
const MAX_LENGTH = 60;

/** The selection as a dictionary would write it, or null when it cannot be a word or a short phrase. */
export function clean(selected: string): string | null {
  const text = selected
    .normalize("NFC")
    .replace(/[‘’ʼ]/g, "'")
    .replace(/\s+/g, " ")
    .replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "")
    .toLowerCase();
  if (!text || text.length > MAX_LENGTH || text.split(" ").length > MAX_WORDS) return null;
  return /^[\p{Script=Latin}' -]+$/u.test(text) ? text : null;
}

/** "learner's" may be an entry of its own ("bachelor's"); otherwise the word without the ending is meant. */
export const spellings = (text: string) => (text.endsWith("'s") ? [text, text.slice(0, -2)] : [text]);

/**
 * What a regular form may come from, the likeliest first, each with the parts of speech that have such a form:
 * "planed" is from "plane", not "plan". The dictionary decides which of them is a word.
 */
export function endings(text: string): { word: string; pos: string[] }[] {
  const found: { word: string; pos: string[] }[] = [];
  const add = (word: string, pos: string[]) => {
    if (/[^ ]{3}$/.test(word)) found.push({ word, pos });
  };
  if (/[^siu]s$/.test(text)) {
    const pos = ["noun", "verb"];
    add(text.slice(0, -1), pos);
    if (text.endsWith("ies")) add(`${text.slice(0, -3)}y`, pos);
    // "foxes", but "jam" has no "james".
    if (/(?:[sxzo]|[cs]h)es$/.test(text)) add(text.slice(0, -2), pos);
  }
  const [, stem, ending] = /^(.+)(ed|ing|er|est)$/.exec(text) ?? [];
  if (!stem) return found;
  const pos = [ending === "ed" || ending === "ing" ? "verb" : "adj"];
  if (stem.endsWith("i")) add(`${stem.slice(0, -1)}y`, pos);
  add(`${stem}e`, pos);
  // A short word like "plan" doubles its last letter: "planned".
  if (!/(?:^| )[^aeiou ]*[aeiou][^aeiouwxy ]$/.test(stem)) add(stem, pos);
  if (/([^aeiou])\1$/.test(stem)) add(stem.slice(0, -1), pos);
  return found;
}

const ARTICLE = "a|an|the|my|your|his|her|their|its|one's";
/** Entries like "compared to/with sb/sth" are patterns: take the first alternative and write the short forms out. */
export function tidy(entry: string): string {
  let t = entry.replace(/[‘’ʼ]/g, "'").replace(/\s*\([^)]*\)/g, "").replace(/\s*\.\.\.\s*\??/g, " ").replace(/\s*\/\s*/g, "/").trim();
  t = t.split(";")[0];
  if (/\b(sb|sth)\b|\//.test(entry)) t = t.split(" or ")[0];
  // "to some degree/to a certain degree": two whole phrases.
  const [phrase, ...others] = t.split("/");
  const start = (x: string) => x.split(" ")[0].toLowerCase();
  if (others.some((o) => start(o) === start(phrase))) t = phrase;
  const short = t
    .replace(/\/etc\.?/g, "")
    .replace(/\b(sb\/sth|sth\/sb)\b/g, (both) => both.split("/")[0])
    .replace(new RegExp(`(?<=^|\\s)(${ARTICLE})/[^\\s/]+(?= )`, "g"), "$1")
    // Of a list with "etc." the first; the others have up to two words ("into/out of/through, etc.").
    .replace(/([^\s/]+)(?:\/[^\s/,]+(?: [^\s/,]+)?)*\/[^,/]*, etc\.?/g, "$1")
    .replace(/, etc\.?|\betc\.?/g, "")
    .replace(/\b(sb|sth)\/(?:doing|to do) sth\b/g, "$1")
    .replace(/\/to do sth\b/g, " sth")
    // "leave it/the matter"
    .replace(new RegExp(`([^\\s/]+)/(?:${ARTICLE}) [^\\s/]+`, "g"), "$1")
    .replace(/(\w-)\/[^\s/]+(?=\s)/g, "$1").replace(/(\w-)\s+(?=\w)/g, "$1")
    .replace(/([^\s/]+)(\/[^\s/]+)+/g, "$1");
  // Words that come twice: the choice was between longer parts than one word. What stands before it is a phrase.
  const twice = t.includes("/") && /\b(\w+) \1\b|\b(\w+ \w+)\b.*\b\2\b/.test(short);
  return (twice ? phrase : short)
    .replace(/\bsb\b/g, "somebody")
    .replace(/\bsth\b/g, "something")
    .replace(/\s+/g, " ")
    .trim();
}

export type Meaning = { pos: string; text: string; example: string | null };
export type Form = { form: string; word: string };
export type Entry = { word: string; meanings: Meaning[]; forms: Form[] };

// Almost half of the file only says "the plural form of ...". Such a line is not a meaning: it leads to its base word.
const LABEL = /^(\([^)]*\)\s*)+/;
const FORM = /^(?:more than one [^;]*;\s*)?(?:the |an? )?((?:(?:regular|simple|alternative|third[- ]person|singular|present|past|plural|comparative|superlative|participle|tense|and|or|form|spelling|possessive|-?ing)[ ,/]*)+)(?:of|for) (the (?:word|verb|noun|adjective) )?["“']?([\p{L}][\p{L}' -]*?)["”']?(?:$|[.;:,(])/iu;
// "a form of the verb be used to talk about ...", "the past tense of do as an auxiliary verb"
const EXPLAINED = / (?:used (?:to talk|about|with)|when|as an?) .*$/;
function baseOf(gloss: string): string | null {
  const [, kind, named, rest] = FORM.exec(gloss.replace(LABEL, "")) ?? [];
  // "A form of music" is a meaning, and so is a sentence about the superlative.
  if (!rest || (/^form\s*$/i.test(kind) && !named)) return null;
  const base = rest.replace(EXPLAINED, "").trim();
  return base.split(" ").length <= 5 ? base : null;
}
const NOTE = /^:?\s*Template:|\bneeds someone to\b|You can help Wiktionary/i;
const NAME = /\b(?:surname|(?:given|first|last|family) name|(?:male|female|boys?'?s?|girls?'?s?) name|name (?:for|given to) (?:an? )?(?:boys?|girls?|m[ae]n|wom[ae]n))\b/i;
const PARTS = new Set(["suffix", "prefix", "symbol", "character", "infix"]);

type Raw = { word?: string; pos?: string; lang_code?: string; forms?: { form?: string; tags?: string[] }[]; senses?: { glosses?: string[]; examples?: { text?: string }[] }[] };
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The word's own forms from its table. Contractions and words like "learning" carry the table of another word: none. */
function formsOf(word: string, table: NonNullable<Raw["forms"]>): string[] {
  // A cell may hold several forms ("was, were"), a dash, or a leftover of the table's headings.
  const cell = (form = "") => (/,| or /.test(word) ? [form] : form.split(/\s*,\s*|\s+or\s+/)).filter((f) => f && !/^(?:–|None)$|^(?:more|most) |^(?:Comparative|Superlative)/.test(f));
  const base = table.filter(({ tags = [] }) => !tags.length || tags.includes("canonical") || tags.includes("positive")).flatMap((f) => cell(f.form));
  if (base.length && !base.some((b) => same(b, word))) return [];
  return table.flatMap((f) => cell(f.form)).filter((f) => !same(f, word));
}

/** One line of the file; null when there is nothing in it for a learner. A line that is not JSON throws: the file is damaged. */
export function entryOf(line: string): Entry | null {
  const raw: Raw = JSON.parse(line);
  const word = raw.word?.trim();
  if (!word || raw.lang_code !== "en" || PARTS.has(raw.pos ?? "")) return null;
  const meanings: Meaning[] = [];
  const forms: Form[] = [];
  for (const s of raw.senses ?? []) {
    const text = s.glosses?.at(-1)?.trim();
    if (!text || NAME.test(text) || NOTE.test(text)) continue;
    const base = baseOf(text);
    if (!base) meanings.push({ pos: raw.pos ?? "", text, example: s.examples?.[0]?.text?.trim() || null });
    else if (!same(base, word)) forms.push({ form: word, word: base });
  }
  if (meanings.length) for (const form of formsOf(word, raw.forms ?? [])) forms.push({ form, word });
  return meanings.length || forms.length ? { word, meanings, forms } : null;
}
