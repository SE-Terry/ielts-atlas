import { randomUUID } from "node:crypto";
import { z } from "zod";
import { decide } from "../../../packages/ai/routing";
import { db, rows, sql } from "../../../packages/database";
import * as c from "../../../packages/contracts";
import type { AuthorityV1 } from "../../../packages/contracts/ai";
import { config, notAvailable, preferences } from "./assessments";
import { cloudAllowed, companion, pauseFor, hasCompanion, requireCompanion } from "./companion/config";
import { resolve } from "./companion/contexts";
import { engines } from "./companion/engine";
import { eventsAfter } from "./companion/events";
import { refuseDuringExam, sitting } from "./companion/guard";
import { presented } from "./companion/prompt";
import { lookUp } from "./companion/quick";
import { localBusy, run, stopRunning } from "./companion/runner";
import { reads } from "./companion/types";
import { Problem, route } from "./routes";

/**
 * AI tutor. Asynchronous like assessments: the question is stored and answered in the background
 * (a local answer takes minutes; the public front door does not hold requests that long). The page
 * polls the stored answer; short resumable streams (TutorEventV1) tell it sooner. One provider per
 * message: Gemini's fast model with the learner's cloud consent, otherwise the local model.
 * COMPANION_ENABLED adds record contexts, progress, waiting instead of refusing, and retry. Without it
 * the question gets the prompt of Phase 5, on the same path: routing, retrieval rights, exam closure,
 * accounting and the check before each dispatch do not depend on the switch.
 */
const STALE_MINUTES = 20;
const byId = z.object({ id: z.uuid() });
type Row = { id: string; title: string; created: string; updated: string; context: (c.ContextCard & { ref: c.ContextRef }) | null };
const columns = sql`id, title, created::text, updated::text, context`;

/** The label is kept with the conversation. The study note is not: it is read again when it is needed. */
const stored = ({ note: _note, ...card }: c.ContextCard, ref: c.ContextRef) => JSON.stringify({ ...card, ref });

async function own(owner: string, id: string, tx?: Parameters<typeof rows>[1]) {
  const [conv] = await rows<Row>(sql`select ${columns} from tutor_conversations where id = ${id} and owner = ${owner}`, tx);
  if (!conv) throw new Problem(404, "Not found");
  return conv;
}

/** An answer nobody is writing any more (the server restarted) is marked, not left spinning. */
const settle = (which: { conversation: string } | { owner: string }, tx?: Parameters<typeof rows>[1]) =>
  rows(sql`update tutor_messages set status = 'failed', stage = null, error = 'interrupted', content = 'This answer was interrupted. Please ask again.'
    where ${"owner" in which ? sql`conversation_id in (select id from tutor_conversations where owner = ${which.owner})` : sql`conversation_id = ${which.conversation}`} and status = 'pending'
      and case when heartbeat is null then created < now() - make_interval(mins => ${STALE_MINUTES}) else heartbeat < now() - make_interval(secs => ${companion.interruptedSeconds}) end`, tx);

/**
 * A stopped answer is stored as failed with the reason `cancelled`. Releases before Phase 10 know no
 * other word for it, so they can still open the conversation; the companion shows it as stopped.
 */
const shownStatus = companion.enabled ? sql`case when status = 'failed' and error = 'cancelled' then 'cancelled' else status end` : sql`status`;

async function conversationOf(owner: string, id: string) {
  const conv = await own(owner, id);
  await settle({ conversation: id });
  const messages = await rows<z.infer<typeof c.tutorMessage>>(
    sql`select id, role, ${shownStatus} status, content, sources, citations, links, provider, model, created::text, stage, error, attempt, local_only "localOnly", notes, followups
      from tutor_messages where conversation_id = ${id} order by created, role desc`,
  );
  return { ...conv, messages, pending: messages.some((m) => m.status === "pending") };
}

async function allowed(owner: string) {
  const prefs = await preferences(owner);
  if (!prefs.tutor) notAvailable(owner, "The AI tutor");
  return prefs;
}

route("GET", "tutor/status", c.empty, c.empty, c.tutorStatus, async ({ owner }) => {
  const prefs = await preferences(owner);
  const [exam, waiting, used, geminiPause] = await Promise.all([sitting(owner), localBusy(), usedToday(owner), pauseFor(prefs)]);
  const cloud = cloudAllowed(prefs) && !geminiPause;
  return {
    available: prefs.tutor, companion: hasCompanion(owner), exam: exam !== null, route: !prefs.tutor ? null : cloud ? "cloud" : engines.local ? "local" : null,
    geminiPause, waiting: cloud ? 0 : waiting, remaining: Math.max(0, config.AI_USER_DAILY_TUTOR_MESSAGES - used),
  };
});

route("GET", "tutor/conversations", c.empty, c.empty, c.tutorConversation.array(), async ({ owner }) => {
  await refuseDuringExam(owner); // titles are the learner's earlier questions
  return rows(sql`select ${columns} from tutor_conversations where owner = ${owner} order by updated desc limit 50`);
});
route("GET", "tutor/conversations/:id", byId, c.empty, c.tutorDetail, async ({ owner, p }) => {
  await refuseDuringExam(owner); // an earlier answer may be about the kind of task now in front of the learner
  return conversationOf(owner, p.id);
});
route("PUT", "tutor/conversations/:id", byId, c.tutorEdit, c.tutorDetail, async ({ owner, v, p, q }) => {
  requireCompanion(owner);
  await refuseDuringExam(owner);
  await own(owner, p.id);
  if (q.title) await rows(sql`update tutor_conversations set title = ${q.title} where id = ${p.id} and owner = ${owner}`);
  if (q.context !== undefined) {
    const prefs = await allowed(owner);
    const card = q.context ? stored((await resolve(owner, v, q.context, prefs, reads)).card, q.context) : null;
    await rows(sql`update tutor_conversations set context = ${card} where id = ${p.id} and owner = ${owner}`);
  }
  return conversationOf(owner, p.id);
});
route("DELETE", "tutor/conversations/:id", byId, c.empty, byId, async ({ owner, p }) => {
  const writing = await rows<{ id: string }>(sql`select m.id from tutor_messages m join tutor_conversations t on t.id = m.conversation_id where t.id = ${p.id} and t.owner = ${owner} and m.status = 'pending'`);
  const [d] = await rows<{ id: string }>(sql`delete from tutor_conversations where id = ${p.id} and owner = ${owner} returning id`);
  if (!d) throw new Problem(404, "Not found");
  for (const m of writing) stopRunning(m.id);
  return d;
});

/** What a reference is about, before a question is asked. */
route("POST", "tutor/context", c.empty, z.strictObject({ context: c.contextRef }), c.contextCard, async ({ owner, v, q }) => {
  requireCompanion(owner);
  await refuseDuringExam(owner);
  return (await resolve(owner, v, q.context, await allowed(owner), reads)).card;
});

async function usedToday(owner: string, tx?: Parameters<typeof rows>[1]) {
  // Every attempt counts, a retry included. Look-ups in the dictionary (attempt 0) are free.
  // The shared record of requests outlives a deleted conversation.
  const [{ n }] = await rows<{ n: number }>(sql`select greatest(coalesce(sum(m.attempt), 0), (select count(*) from ai_tutor_requests q where q.owner = ${owner} and q.created > now() - interval '1 day'))::int n from tutor_messages m join tutor_conversations t on t.id = m.conversation_id
    where t.owner = ${owner} and m.role = 'assistant' and m.created > now() - interval '1 day'`, tx);
  return n;
}
/** Quota and one-answer-at-a-time, under the learner's lock so parallel requests cannot pass both. */
async function admit(owner: string, tx: Parameters<typeof rows>[1]) {
  if ((await usedToday(owner, tx)) >= config.AI_USER_DAILY_TUTOR_MESSAGES) throw new Problem(429, `You have reached today's limit of ${config.AI_USER_DAILY_TUTOR_MESSAGES} tutor messages.`);
  await settle({ owner }, tx); // in any conversation: an answer cut off by a restart must not block the next question
  const busy = await rows(sql`select 1 from tutor_messages m join tutor_conversations t on t.id = m.conversation_id where t.owner = ${owner} and m.status = 'pending'`, tx);
  if (busy.length) throw new Problem(409, "Wait for the current answer first");
}
/** Written in the transaction that starts an answer: the idempotency key, and one entry for each attempt. */
const remember = (owner: string, request: string, conversation: string, tx: Parameters<typeof rows>[1]) =>
  rows(sql`insert into ai_tutor_requests(owner, request_id, conversation) values(${owner}, ${request}, ${conversation})`, tx);
const lock = (owner: string) => sql`select pg_advisory_xact_lock(hashtext(${`atlas-tutor-${owner}`}))`;

type Turn = { role: "user" | "assistant"; content: string; cloud: boolean };
// Select the last four eligible messages, then restore prompt order. Apply the
// cloud filter before LIMIT so intervening private turns cannot displace them.
const historyOf = (conversation: string, before: string | null, external: boolean, tx: Parameters<typeof rows>[1]) =>
  rows<Turn>(sql`select role, left(content,800) content, (role = 'assistant' and provider = 'gemini' and not local_only) as cloud
    from tutor_messages where conversation_id = ${conversation} and status = 'complete'
    ${external ? sql`and role = 'assistant' and provider = 'gemini' and not local_only` : sql``}
    ${before ? sql`and created < (select created from tutor_messages where id = ${before})` : sql``}
    order by created desc, role asc limit 4`, tx).then((turns) => turns.reverse());

/**
 * A conversation meant for the local model stays on this server, whatever the settings say later: also
 * when its answer failed or was stopped, or when nobody recorded who was asked. A dictionary entry does not count.
 */
const keptHere = async (conversation: string) =>
  (await rows(sql`select 1 from tutor_messages where conversation_id = ${conversation} and role = 'assistant' and (local_only or provider is null or provider not in ('gemini','atlas')) limit 1`)).length > 0;

/** Which engine answers. Local-only material and history never go to an external provider: without the local model there is no answer. */
async function choose(owner: string, prefs: Awaited<ReturnType<typeof preferences>>, localOnly: boolean) {
  const authority: AuthorityV1 = { owner, subject: owner, cloudConsent: cloudAllowed(prefs) && !(await pauseFor(prefs)), localOnly };
  const [first] = decide("tutor", authority, { mode: prefs.mode, local: engines.local?.capabilities, gemini: engines.cloud?.capabilities }).providers;
  const engine = first === "gemini" ? engines.cloud : first === "local" ? engines.local : null;
  if (!engine) throw new Problem(503, localOnly ? "This can only be answered by the AI on this server, which is not available now. Try again later, or ask a general question in a new conversation." : "No AI model is available for the tutor");
  return { engine, authority };
}

route("POST", "tutor/messages", c.empty, c.tutorAsk, c.tutorDetail, async ({ owner, v, q }) => {
  const prefs = await allowed(owner);
  await refuseDuringExam(owner);
  if (q.context) requireCompanion(owner);
  if (q.requestId) {
    const again = await repeated(owner, q.requestId);
    if (again) return again;
  }
  const existing = q.conversation ? await own(owner, q.conversation) : null;
  const ref = existing ? (existing.context?.ref ?? null) : (q.context ?? null);
  // A record that has gone since the conversation began is said, not silently dropped.
  const resolved = ref ? await resolve(owner, v, ref, prefs, reads) : null;
  const card = resolved?.card ?? null;
  const quick = !companion.enabled || (ref && ref.type !== "word") ? null : await lookUp(owner, v, q.message);
  const chosen = quick ? null : await choose(owner, prefs, Boolean(card?.localOnly) || (existing !== null && (await keptHere(existing.id))));
  if (!companion.enabled && chosen && !chosen.engine.external && (await localBusy())) throw new Problem(503, "The local AI is busy with assessments. Try again in a few minutes.");
  const request = q.requestId ?? randomUUID();
  const made = await db.transaction(async (tx) => {
    await tx.execute(lock(owner));
    if ((await rows(sql`select 1 from ai_tutor_requests where owner = ${owner} and request_id = ${request} union all select 1 from tutor_messages where request = ${request}`, tx)).length) return null;
    if (!quick) await admit(owner, tx);
    await refuseDuringExam(owner, "The tutor", tx);
    const id = existing?.id ?? (await rows<{ id: string }>(sql`insert into tutor_conversations(owner, title, context) values(${owner}, ${q.message.slice(0, 80)}, ${card ? stored(card, ref as c.ContextRef) : null}) returning id`, tx))[0].id;
    const history = chosen ? await historyOf(id, null, chosen.engine.external, tx) : [];
    await rows(sql`insert into tutor_messages(conversation_id, role, content, request) values(${id}, 'user', ${q.message}, ${request})`, tx);
    if (!quick) await remember(owner, request, id, tx);
    const context = ref ? JSON.stringify(ref) : null;
    const [answer] = quick
      ? await rows<{ id: string }>(sql`insert into tutor_messages(conversation_id, role, status, content, attempt, sources, citations, links, notes, followups, provider, context, heartbeat, created)
          values(${id}, 'assistant', 'complete', ${quick.answer}, 0, ${JSON.stringify([presented({ ...quick.source, ref: "R1" })])}, '["R1"]', '[]', '[]', ${JSON.stringify(quick.followups)}, 'atlas', ${context}, now(), clock_timestamp()) returning id`, tx)
      : await rows<{ id: string }>(sql`insert into tutor_messages(conversation_id, role, status, content, stage, context, provider, heartbeat, created) values(${id}, 'assistant', 'pending', '', 'preparing', ${context}, ${chosen?.engine.id ?? null}, now(), clock_timestamp()) returning id`, tx);
    await rows(sql`update tutor_conversations set updated = now() where id = ${id}`, tx);
    return { id, history, answer: answer.id };
  });
  if (!made) {
    const again = await repeated(owner, q.requestId as string);
    if (again) return again;
    throw new Problem(409, "This request was already used");
  }
  if (chosen) run({ id: made.answer, attempt: 1, owner, v, message: q.message, history: made.history, context: ref, plain: !companion.enabled, ...chosen });
  return conversationOf(owner, made.id);
});

/** The same request sent again (a lost response, a double click) returns what the first one started. */
async function repeated(owner: string, request: string) {
  const [m] = await rows<{ id: string }>(sql`select conversation id from ai_tutor_requests where owner = ${owner} and request_id = ${request}
    union select t.id from tutor_messages m join tutor_conversations t on t.id = m.conversation_id where m.request = ${request} and t.owner = ${owner} limit 1`);
  return m ? conversationOf(owner, m.id) : null; // 404 when that conversation was deleted: the answer is not bought again
}

type Answer = { id: string; conversation: string; status: string; attempt: number; context: c.ContextRef | null; created: string };
async function answerOf(owner: string, id: string, tx?: Parameters<typeof rows>[1]) {
  const [m] = await rows<Answer>(sql`select m.id, m.conversation_id conversation, m.status, m.attempt, m.context, m.created::text created from tutor_messages m join tutor_conversations t on t.id = m.conversation_id
    where m.id = ${id} and t.owner = ${owner} and m.role = 'assistant'`, tx);
  if (!m) throw new Problem(404, "Not found");
  return m;
}

/** The route and reply of Phase 10B. A request already sent may still cost money, and counts towards the day. */
route("POST", "tutor/conversations/:id/cancel", byId, c.empty, byId, async ({ owner, p }) => {
  await own(owner, p.id);
  const stopped = await rows<{ id: string }>(sql`update tutor_messages set status = 'failed', stage = null, error = 'cancelled', heartbeat = now(), content = 'Answer cancelled.' where conversation_id = ${p.id} and status = 'pending' returning id`);
  if (!stopped.length) throw new Problem(404, "Pending answer not found");
  for (const m of stopped) stopRunning(m.id);
  return p;
});

/** Try a failed or stopped answer again in its own row. A finished answer is never paid for twice. */
route("POST", "tutor/messages/:id/retry", byId, c.empty, c.tutorDetail, async ({ owner, v, p }) => {
  requireCompanion(owner);
  const prefs = await allowed(owner);
  await refuseDuringExam(owner);
  const m = await answerOf(owner, p.id);
  const card = m.context ? (await resolve(owner, v, m.context, prefs, reads)).card : null;
  const chosen = await choose(owner, prefs, Boolean(card?.localOnly) || (await keptHere(m.conversation)));
  const { message, attempt, history } = await db.transaction(async (tx) => {
    await tx.execute(lock(owner));
    const now = await answerOf(owner, p.id, tx);
    if (now.status === "complete") throw new Problem(409, "This question already has an answer");
    await admit(owner, tx);
    if (now.attempt >= companion.maxAttempts) throw new Problem(409, "This question was tried several times. Ask it again as a new message.");
    const [later] = await rows(sql`select 1 from tutor_messages where conversation_id = ${m.conversation} and role = 'user' and created > (select created from tutor_messages where id = ${m.id})`, tx);
    if (later) throw new Problem(409, "Only the latest question can be tried again");
    const [asked] = await rows<{ id: string; content: string }>(sql`select id, content from tutor_messages where conversation_id = ${m.conversation} and role = 'user' order by created desc limit 1`, tx);
    await rows(sql`update tutor_messages set status = 'pending', content = '', stage = 'preparing', error = null, notes = null, sources = null, citations = null, followups = null, provider = ${chosen.engine.id}, attempt = attempt + 1, heartbeat = now() where id = ${m.id}`, tx);
    await remember(owner, randomUUID(), m.conversation, tx);
    return { message: asked.content, attempt: now.attempt + 1, history: await historyOf(m.conversation, asked.id, chosen.engine.external, tx) };
  });
  run({ id: m.id, attempt, owner, v, message, history, context: m.context, ...chosen });
  return conversationOf(owner, m.conversation);
});

/**
 * Follow an answer as TutorEventV1. The events are worked out from the stored row, so a stream can end
 * and be taken up after any `seq`, from any device; ending without a last event only means "ask again".
 * The text comes once it is complete and checked: this tells the page sooner, it does not make it faster.
 */
route("GET", "tutor/messages/:id/events", byId, z.strictObject({ after: z.coerce.number().int().min(-1).default(-1) }), null, async ({ owner, p, q, res }) => {
  requireCompanion(owner);
  await refuseDuringExam(owner);
  const first = await answerOf(owner, p.id);
  res.set({ "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "private, no-store, no-transform", "X-Accel-Buffering": "no" });
  res.flushHeaders();
  let after = q.after;
  const until = Date.now() + companion.streamSeconds * 1000;
  try {
    while (!res.destroyed) {
      // The guard again on every step: an exam started in another tab ends this stream too.
      if (await sitting(owner)) break;
      await settle({ conversation: first.conversation });
      const [m] = await rows<{ status: string; content: string; stage: string | null; error: string | null; attempt: number }>(sql`select ${shownStatus} status, content, stage, error, attempt from tutor_messages where id = ${p.id}`);
      if (!m || m.attempt !== first.attempt) break; // deleted, or tried again: that attempt has its own events
      for (const e of eventsAfter(p.id, after, m)) {
        res.write(`data: ${JSON.stringify(e)}\n\n`);
        after = e.seq;
      }
      if (m.status !== "pending" || Date.now() > until) break;
      await new Promise((r) => setTimeout(r, companion.pollMs));
    }
  } finally {
    res.end(); // the page asks again; it never waits on a stream that failed
  }
});
