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

/** Entries like "compared to/with sb/sth" are patterns: take the first alternative and write the short forms out. */
export function tidy(entry: string): string {
  let t = entry.replace(/[‘’ʼ]/g, "'").replace(/\s*\([^)]*\)/g, "");
  if (/\b(sb|sth)\b|\//.test(entry)) t = t.split(" or ")[0];
  return t
    .replace(/([^\s/]+)\/[^,]*, etc\.?/g, "$1")
    .replace(/, etc\.?|\betc\.?/g, "")
    .replace(/(\w-)\/[^\s/]+(?=\s)/g, "$1").replace(/(\w-)\s+(?=\w)/g, "$1")
    .replace(/\bsth\/doing sth\b/g, "sth")
    .replace(/([^\s/]+)(\/[^\s/]+)+/g, "$1")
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
const FORM = /^(?:more than one [^;]*;\s*)?(?:the |an? )?(?:(?:regular|simple|alternative|third[- ]person|singular|present|past|plural|comparative|superlative|participle|tense|and|or|form|spelling|possessive|-?ing)[ ,/]*)+(?:of|for) (?:the (?:word|verb|noun|adjective) )?["“']?([\p{L}][\p{L}' -]*?)["”']?(?:$|[.;:,(])/iu;
const NAME = /\b(?:surname|(?:given|first|last|family) name|(?:male|female|boys?'?s?|girls?'?s?) name|name (?:for|given to) (?:an? )?(?:boys?|girls?|m[ae]n|wom[ae]n))\b/i;
const PARTS = new Set(["suffix", "prefix", "symbol", "character", "infix"]);

type Raw = { word?: string; pos?: string; lang_code?: string; forms?: { form?: string }[]; senses?: { glosses?: string[]; examples?: { text?: string }[] }[] };

/** One line of the file; null when there is nothing in it for a learner. */
export function entryOf(line: string): Entry | null {
  let raw: Raw;
  try {
    raw = JSON.parse(line);
  } catch {
    return null;
  }
  const word = raw.word?.trim();
  if (!word || raw.lang_code !== "en" || PARTS.has(raw.pos ?? "")) return null;
  const meanings: Meaning[] = [];
  const forms: Form[] = [];
  for (const s of raw.senses ?? []) {
    const text = s.glosses?.at(-1)?.trim();
    if (!text || NAME.test(text)) continue;
    const base = FORM.exec(text.replace(LABEL, ""))?.[1].trim();
    if (base) {
      if (base.toLowerCase() !== word.toLowerCase()) forms.push({ form: word, word: base });
    } else meanings.push({ pos: raw.pos ?? "", text, example: s.examples?.[0]?.text?.trim() || null });
  }
  if (meanings.length)
    for (const { form } of raw.forms ?? []) if (form && form.toLowerCase() !== word.toLowerCase() && !/^(more|most) /.test(form)) forms.push({ form, word });
  return meanings.length || forms.length ? { word, meanings, forms } : null;
}
