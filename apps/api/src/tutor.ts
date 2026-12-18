import { z } from "zod";
import { generateStructured, metered } from "../../../packages/ai";
import { TUTOR_PROMPT_VERSION, tutorAnswer, tutorMessages, validateTutor } from "../../../packages/ai/tutor";
import { log, rows, sql } from "../../../packages/database";
import * as c from "../../../packages/contracts";
import { config, preferences, providers } from "./assessments";
import { Problem, route } from "./routes";

/**
 * AI tutor. Asynchronous like assessments: the question is stored and answered in the
 * background (a local answer takes minutes; the public front door does not hold requests that
 * long); the page polls the conversation. One provider per message: Gemini's fast model with
 * the learner's cloud consent, otherwise the local model, which is refused while assessments
 * are waiting so tutoring never delays them.
 */
const message = c.tutorMessage;
const conversation = c.tutorConversation;
const detail = c.tutorDetail;
const ask = c.tutorAsk;

const STALE_MINUTES = 20;

async function localBusy() {
  const [{ busy }] = await rows<{ busy: boolean }>(
    sql`select exists(select 1 from assessment_runs where provider = 'local' and status in ('pending','running','retry_scheduled')) busy`,
  );
  return busy;
}

async function conversationOf(owner: string, id: string) {
  const [conv] = await rows<z.infer<typeof conversation>>(sql`select id, title, created::text, updated::text from tutor_conversations where id = ${id} and owner = ${owner}`);
  if (!conv) throw new Problem(404, "Not found");
  // A background answer that never finished (e.g. the API restarted) is marked failed, not left spinning.
  await rows(sql`update tutor_messages set status = 'failed', content = 'This answer was interrupted. Please ask again.'
    where conversation_id = ${id} and status = 'pending' and created < now() - make_interval(mins => ${STALE_MINUTES})`);
  const messages = await rows<z.infer<typeof message>>(
    sql`select id, role, status, content, sources, citations, links, provider, model, created::text from tutor_messages where conversation_id = ${id} order by created`,
  );
  return { ...conv, messages, pending: messages.some((m) => m.status === "pending") };
}

route("GET", "tutor/conversations", c.empty, c.empty, conversation.array(), ({ owner }) =>
  rows(sql`select id, title, created::text, updated::text from tutor_conversations where owner = ${owner} order by updated desc limit 50`),
);
const byId = z.object({ id: z.uuid() });
route("GET", "tutor/conversations/:id", byId, c.empty, detail, ({ owner, p }) => conversationOf(owner, p.id));
route("DELETE", "tutor/conversations/:id", byId, c.empty, byId, async ({ owner, p }) => {
  const [d] = await rows<{ id: string }>(sql`delete from tutor_conversations where id = ${p.id} and owner = ${owner} returning id`);
  if (!d) throw new Problem(404, "Not found");
  return d;
});

route("POST", "tutor/messages", c.empty, ask, detail, async ({ owner, q }) => {
  if (!config.AI_ENABLED) throw new Problem(503, "The AI tutor is not available on this server yet");
  const prefs = await preferences(owner);
  const useCloud = prefs.cloudConsent && prefs.mode !== "local" && Boolean(providers.gemini);
  const provider = useCloud ? providers.gemini : providers.local;
  if (!provider) throw new Problem(503, "No AI model is available for the tutor");
  if (!useCloud && (await localBusy()))
    throw new Problem(503, "The local AI is busy with assessments. Try again in a few minutes, or allow Google Gemini in Settings for faster tutor answers.");
  const [{ today }] = await rows<{ today: number }>(sql`
    select count(*)::int today from tutor_messages m join tutor_conversations t on t.id = m.conversation_id
    where t.owner = ${owner} and m.role = 'user' and m.created > now() - interval '1 day'`);
  if (today >= config.AI_USER_DAILY_TUTOR_MESSAGES) throw new Problem(429, `You have reached today's limit of ${config.AI_USER_DAILY_TUTOR_MESSAGES} tutor messages.`);

  let id = q.conversation;
  if (id) {
    const current = await conversationOf(owner, id);
    if (current.pending) throw new Problem(409, "Wait for the current answer first");
  } else {
    [{ id }] = await rows<{ id: string }>(sql`insert into tutor_conversations(owner, title) values(${owner}, ${q.message.slice(0, 80)}) returning id`);
  }
  const history = await rows<{ role: "user" | "assistant"; content: string }>(
    sql`select role, content from tutor_messages where conversation_id = ${id} and status = 'complete' order by created`,
  );
  await rows(sql`insert into tutor_messages(conversation_id, role, content) values(${id}, 'user', ${q.message})`);
  const [pending] = await rows<{ id: string }>(sql`insert into tutor_messages(conversation_id, role, status, content) values(${id}, 'assistant', 'pending', '') returning id`);
  await rows(sql`update tutor_conversations set updated = now() where id = ${id}`);

  // Answer in the background; the page polls the conversation.
  void (async () => {
    try {
      const built = await tutorMessages({ owner, message: q.message, history, external: useCloud });
      const gateway = metered(config, provider.provider, provider.limiter, { purpose: "tutor", owner, jobId: null });
      const r = await generateStructured(
        gateway,
        { purpose: "tutor", system: built.system, messages: built.messages, maxOutputTokens: useCloud ? 2000 : 900, model: useCloud ? config.GEMINI_FAST_MODEL : config.LOCAL_AI_MODEL },
        tutorAnswer,
        1,
      );
      const v = validateTutor(r.value, built.sources, built.questions);
      await rows(sql`update tutor_messages set status = 'complete', content = ${v.answer},
        sources = ${JSON.stringify(built.sources.map(({ content: _c, ...s }) => s))}, citations = ${JSON.stringify(v.citations)},
        links = ${JSON.stringify(built.questions.filter((x) => v.questionLinks.includes(x.id)))}, provider = ${provider.provider.id}, model = ${`${r.model} (${TUTOR_PROMPT_VERSION})`}
        where id = ${pending.id}`);
    } catch (e) {
      log.warn({ event: "tutor-failed", reason: e instanceof Error ? e.message : String(e) });
      await rows(sql`update tutor_messages set status = 'failed', content = 'The tutor could not answer this time. Please try again.' where id = ${pending.id}`);
    }
  })();
  return conversationOf(owner, id as string);
});
