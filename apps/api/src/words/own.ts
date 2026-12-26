import { randomUUID } from "node:crypto";
import { createEmptyCard } from "ts-fsrs";
import * as c from "../../../../packages/contracts";
import { type Connection, db, rows, sql } from "../../../../packages/database";
import { one, Problem, route } from "../routes";
import { findText } from "./look-up";

/** What one learner may have. Far more than anybody reviews, and little enough for the deck to load at once. */
const MOST = 2000;

/** A learner's cards; those of their own words carry the word itself. */
export const cards = sql`(select c.*, case when o.id is null then null else json_build_object('word', o.word, 'meaning', o.meaning, 'example', o.example, 'vietnamese', o.vietnamese) end own
  from cards c left join own_words o on o.id = c.id and o.owner = c.owner) cards`;

/** Puts an entry of the word list in the deck, or takes a card back that was paused. */
export const learnEntry = (owner: string, v: string, id: string, q: { notes?: string; sense?: string } = {}, tx?: Connection) =>
  one(sql`
 insert into cards(owner,id,v,notes,sense,state,due) select ${owner},id,v,${q.notes ?? null},${q.sense ?? null},${JSON.stringify(createEmptyCard())},now() from vocabulary
 where v=${v} and id=${id} ${q.sense ? sql`and sense_id=${q.sense}` : sql``}
 on conflict(owner,id) do update set notes=coalesce(excluded.notes,cards.notes),sense=coalesce(excluded.sense,cards.sense),v=case when excluded.sense is null then cards.v else excluded.v end,suspended=false returning *`, tx);
/** The card of an own word, taken back; undefined when it is not one of this learner's own words. */
export const learnOwn = async (owner: string, id: string) =>
  (await rows(sql`update cards set suspended=false where owner=${owner} and id=(select id from own_words where id=${id} and owner=${owner}) returning *`))[0];

const kept = (s: string | undefined) => s || null;
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
/** Without a meaning of their own there must be a dictionary that has one: the pages ask it each time. */
async function known(v: string, q: c.OwnWordInput) {
  const found = await findText(v, q.word);
  if (!found) throw new Problem(422, "No dictionary here knows this word. Write what it means.");
  return found;
}

route("POST", "vocabulary/own", c.empty, c.ownWordInput, c.card, async ({ owner, v, q }) => {
  const found = q.meaning || q.vietnamese ? null : await known(v, q);
  if (found?.entry && !q.example) return learnEntry(owner, v, found.entry);
  const word = found?.word ?? oneLine(q.word);
  return db.transaction(async (tx) => {
    // One at a time for each learner: a word is there once, and the limit holds.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`atlas-own-words-${owner}`}))`);
    const [have] = await rows<{ id: string }>(sql`
      update own_words set meaning=coalesce(${kept(q.meaning)},meaning), example=coalesce(${kept(q.example)},example), vietnamese=coalesce(${kept(q.vietnamese)},vietnamese)
      where owner=${owner} and lower(word)=lower(${word}) returning id`, tx);
    const id = have?.id ?? `own-${randomUUID()}`;
    if (!have) {
      const [{ n }] = await rows<{ n: number }>(sql`select count(*)::int n from own_words where owner=${owner}`, tx);
      if (n >= MOST) throw new Problem(409, `You have ${MOST.toLocaleString("en")} words of your own, which is the most there can be. Delete one to add another.`);
      await rows(sql`insert into identities(id,kind) values(${id},'own_word')`, tx);
      await rows(sql`insert into own_words(id,owner,word,meaning,example,vietnamese) values(${id},${owner},${word},${kept(q.meaning)},${kept(q.example)},${kept(q.vietnamese)})`, tx);
    }
    return one(sql`insert into cards(owner,id,state,due) values(${owner},${id},${JSON.stringify(createEmptyCard())},now()) on conflict(owner,id) do update set suspended=false returning *`, tx);
  });
});

route("PUT", "vocabulary/own/:id", c.byId, c.ownWordInput, c.ownWord, async ({ owner, v, p, q }) => {
  await one(sql`select id from own_words where id=${p.id} and owner=${owner}`);
  if (!q.meaning && !q.vietnamese) await known(v, q);
  const word = oneLine(q.word);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`atlas-own-words-${owner}`}))`);
    if ((await rows(sql`select 1 from own_words where owner=${owner} and lower(word)=lower(${word}) and id<>${p.id}`, tx)).length) throw new Problem(409, "You already have this word.");
    return one(sql`update own_words set word=${word}, meaning=${kept(q.meaning)}, example=${kept(q.example)}, vietnamese=${kept(q.vietnamese)} where id=${p.id} and owner=${owner} returning word, meaning, example, vietnamese`, tx);
  });
});

route("DELETE", "vocabulary/own/:id", c.byId, c.empty, c.byId, ({ owner, p }) =>
  db.transaction(async (tx) => {
    const { id } = await one<{ id: string }>(sql`select id from own_words where id=${p.id} and owner=${owner} for update`, tx);
    // Its reviews belong to the card and cannot stay without it.
    await rows(sql`delete from reviews where owner=${owner} and entry=${id}`, tx);
    await rows(sql`delete from cards where owner=${owner} and id=${id}`, tx);
    await rows(sql`delete from own_words where id=${id}`, tx);
    return one(sql`delete from identities where id=${id} returning id`, tx);
  }),
);
