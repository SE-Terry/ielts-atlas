import { z } from "zod";
import type { WordLookUp, WordTranslation } from "../../../../packages/contracts";
import { db, log, rows, sql } from "../../../../packages/database";

/**
 * Vietnamese from Google Cloud Translation. Callers pass a dictionary's own text only (look-up.ts). Each text is
 * asked for once and kept for everybody; who asked is never sent or stored. Without a key, over a limit, or when
 * Google does not answer in time, there is no Vietnamese and everything else goes on.
 */
const settings = z
  .object({
    TRANSLATE_ENABLED: z.enum(["true", "false"]).default("false"),
    GOOGLE_TRANSLATE_API_KEY: z.string().min(20).optional().or(z.literal("").transform(() => undefined)),
    // Google's first 500,000 characters of a month are free.
    TRANSLATE_MONTHLY_CHARACTERS: z.coerce.number().int().min(0).default(400_000),
    TRANSLATE_DAILY_WORDS: z.coerce.number().int().min(0).default(200),
  })
  .safeParse(process.env);
// A mistake in these lines must not stop the site: the Vietnamese stays off instead.
if (!settings.success) log.error({ settings: settings.error.issues.map((i) => i.path.join(".")) }, "Translation is off: these settings are not valid");

export const translation = {
  enabled: settings.data?.TRANSLATE_ENABLED === "true",
  key: settings.data?.GOOGLE_TRANSLATE_API_KEY as string | undefined,
  url: "https://translation.googleapis.com/language/translate/v2",
  monthlyCharacters: settings.data?.TRANSLATE_MONTHLY_CHARACTERS ?? 0,
  dailyWords: settings.data?.TRANSLATE_DAILY_WORDS ?? 0,
  timeoutMs: 3_000,
};
const usable = () => translation.enabled && Boolean(translation.key);
const NONE = { state: "unavailable", text: null } as const;
const HIDDEN = { state: "hidden", text: null } as const;

export async function wantsVietnamese(owner: string) {
  const [s] = await rows<{ vietnamese: boolean }>(sql`select vietnamese from word_settings where owner = ${owner}`);
  return s?.vietnamese ?? true;
}
export async function setVietnamese(owner: string, vietnamese: boolean) {
  await rows(sql`insert into word_settings(owner, vietnamese) values(${owner}, ${vietnamese}) on conflict(owner) do update set vietnamese = excluded.vietnamese`);
}

type Ready = { state: "ready"; text: string; corrected?: true };
/** Atlas's own correction if there is one, else Google's text. */
async function savedText(text: string): Promise<Ready | null> {
  const [t] = await rows<{ vietnamese: string; corrected: boolean }>(sql`
    select vietnamese, true corrected from word_corrections where text = ${text}
    union all select vietnamese, false from word_translations where text = ${text} order by corrected desc limit 1`);
  return t ? { state: "ready", text: t.vietnamese, ...(t.corrected ? { corrected: true } : {}) } : null;
}
/** What there is without asking Google. */
export async function savedVietnamese(owner: string, text: string): Promise<WordLookUp["vietnamese"]> {
  if (!(await wantsVietnamese(owner))) return HIDDEN;
  const known = await savedText(text);
  if (known) return known;
  return usable() ? { state: "ask", text: null } : NONE;
}

class Refused extends Error {}
/** Counts before asking, so that requests at the same moment cannot pass the limits together. */
async function reserve(owner: string | null, characters: number) {
  try {
    await db.transaction(async (tx) => {
      const month = await rows(
        sql`insert into word_translation_months(month, characters) select date_trunc('month', now())::date, ${characters}::int where ${characters}::int <= ${translation.monthlyCharacters}::int
          on conflict(month) do update set characters = word_translation_months.characters + excluded.characters
          where word_translation_months.characters + excluded.characters <= ${translation.monthlyCharacters}::int returning 1 ok`,
        tx,
      );
      if (!month.length) throw new Refused();
      if (!owner) return;
      const day = await rows(
        sql`insert into word_translation_days(owner, day, words) select ${owner}, current_date, 1 where ${translation.dailyWords}::int >= 1
          on conflict(owner, day) do update set words = word_translation_days.words + 1 where word_translation_days.words < ${translation.dailyWords}::int returning 1 ok`,
        tx,
      );
      if (!day.length) throw new Refused();
    });
    return true;
  } catch (e) {
    if (e instanceof Refused) return false;
    throw e;
  }
}

const reply = z.object({ data: z.object({ translations: z.array(z.object({ translatedText: z.string().trim().min(1).max(1000) })) }) });
async function ask(texts: string[], timeoutMs: number): Promise<string[]> {
  const r = await fetch(translation.url, {
    method: "POST",
    // In a header, not in the address: addresses end up in logs.
    headers: { "content-type": "application/json", "x-goog-api-key": String(translation.key) },
    body: JSON.stringify({ q: texts, source: "en", target: "vi", format: "text", model: "nmt" }),
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  });
  // Not the body: Google's messages can repeat the request.
  if (!r.ok) throw new Error(`Google Translate answered ${r.status}`);
  const list = reply.parse(await r.json()).data.translations.map((t) => t.translatedText);
  if (list.length !== texts.length) throw new Error("Google Translate answered with another number of texts");
  for (const [i, vietnamese] of list.entries()) await rows(sql`insert into word_translations(text, vietnamese) values(${texts[i]}, ${vietnamese}) on conflict(text) do nothing`);
  return list;
}

const running = new Map<string, Promise<WordTranslation>>();
export async function translateWord(owner: string, text: string): Promise<WordTranslation> {
  if (!(await wantsVietnamese(owner))) return HIDDEN;
  let answer = running.get(text);
  if (!answer) {
    answer = fresh(owner, text).finally(() => running.delete(text));
    running.set(text, answer);
  }
  return answer;
}
async function fresh(owner: string, text: string): Promise<WordTranslation> {
  const known = await savedText(text);
  if (known) return known;
  if (!usable() || !(await reserve(owner, text.length))) return NONE;
  try {
    return { state: "ready", text: (await ask([text], translation.timeoutMs))[0] };
  } catch (e) {
    log.warn({ reason: e instanceof z.ZodError ? "unexpected answer" : e instanceof Error && e.message.startsWith("Google Translate") ? e.message : e instanceof Error ? e.name : "unknown" }, "No Vietnamese from Google");
    // The learner got nothing for it. The month's characters stay counted: Google may have counted them.
    await rows(sql`update word_translation_days set words = words - 1 where owner = ${owner} and day = current_date and words > 0`);
    return NONE;
  }
}

/** For the operator: a list of texts, in batches. Can be stopped and started again; nothing is asked for twice. */
export async function translateList(texts: string[], batch = 100) {
  if (!usable()) throw new Error("Translation is not switched on, or it has no key");
  const all = [...new Set(texts)];
  const known = new Set((await rows<{ text: string }>(sql`select text from word_translations union select text from word_corrections`)).map((r) => r.text));
  const todo = all.filter((t) => !known.has(t));
  let translated = 0;
  while (translated < todo.length) {
    const part = todo.slice(translated, translated + batch);
    if (!(await reserve(null, part.reduce((n, t) => n + t.length, 0)))) break;
    await ask(part, 20_000);
    translated += part.length;
  }
  return { translated, saved: all.length - todo.length, left: todo.length - translated };
}
