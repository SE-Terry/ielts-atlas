import { BudgetExceeded, ProviderError } from "../../../../packages/ai";
import { assertTutorAccess, TUTOR_PROMPT_VERSION, tutorAnswer, tutorMessages, validateTutor } from "../../../../packages/ai/tutor";
import { LocalBusy, olderLocalTutor } from "../../../../packages/ai/workload";
import type { ContextRef, TutorError, TutorStage } from "../../../../packages/contracts";
import type { AuthorityV1 } from "../../../../packages/contracts/ai";
import { log, rows, sql } from "../../../../packages/database";
import { Problem } from "../routes";
import { cloudAllowed, companion, preferences } from "./config";
import { resolve, type Resolved } from "./contexts";
import type { EngineHooks, TutorEngine } from "./engine";
import { sitting } from "./guard";
import { COMPANION_PROMPT_VERSION, companionAnswer, compose, type Turn } from "./prompt";
import { retrieve } from "./retrieval";
import { reads } from "./types";

/** Answers being written by this process, by message id. */
const running = new Map<string, AbortController>();
export const stopRunning = (id: string) => running.get(id)?.abort();

/** Assessments the local model is doing or could start now. The same rule as in Phase 10B. */
export async function localBusy() {
  const [{ busy }] = await rows<{ busy: number }>(sql`select count(*)::int busy from assessment_runs where provider = 'local' and (status = 'running' or (status in ('pending','retry_scheduled') and run_after <= now()))`);
  return busy;
}

const TEXT: Record<TutorError, string> = {
  exam_active: "The tutor closed because you have a mock exam open.",
  budget: "The shared AI budget for now is used up. Try again later, or choose the AI on this server in Settings.",
  unavailable: "The AI model did not answer. Nothing you wrote was lost.",
  timeout: "The answer took too long and was stopped.",
  queue_timeout: "The AI on this server stayed busy. Try again later.",
  interrupted: "This answer was interrupted.",
  invalid_output: "The AI's answer did not pass the checks, so it is not shown.",
  cancelled: "Stopped.",
  context_gone: "The record this question is about is no longer available.",
};
class QueueTimeout extends Error {}
/** Something changed while the question waited, so it is not sent. */
class Withheld extends Error {
  constructor(readonly reason: TutorError) {
    super(reason);
  }
}

function reasonOf(e: unknown): TutorError {
  if (e instanceof BudgetExceeded) return "budget";
  if (e instanceof QueueTimeout) return "queue_timeout";
  if (e instanceof Withheld) return e.reason;
  if (e instanceof Problem) return "context_gone";
  const kind = e instanceof ProviderError ? e.kind : null;
  if (kind === "timeout") return "timeout";
  if (kind === "invalid_output") return "invalid_output";
  return "unavailable";
}

export type Work = { id: string; /** Stopped and asked again, the row belongs to the next attempt. */ attempt: number; owner: string; v: string; message: string; history: Turn[]; context: ContextRef | null; engine: TutorEngine; authority: AuthorityV1; /** The companion is off: the prompt and answer of Phase 5, under the same checks. */ plain?: boolean };

/**
 * Write one answer in the background. Progress is stored in the row, so any connection can follow it
 * and none is needed. The text is stored only when it is complete and has passed its checks. Every
 * write asks for status 'pending': an answer that was stopped, or taken over by a retry, is never
 * overwritten.
 */
export function run(work: Work) {
  const controller = new AbortController();
  running.set(work.id, controller);
  const { owner, engine } = work;
  const mine = sql`id = ${work.id} and attempt = ${work.attempt} and status = 'pending'`;
  let stage: TutorStage = "preparing";
  const save = async () => {
    try {
      const [alive] = await rows(sql`update tutor_messages set stage = ${stage}, heartbeat = now() where ${mine} returning 1`);
      if (!alive) controller.abort(); // stopped in another process, or deleted
    } catch (e) {
      log.warn({ event: "tutor-progress-failed", reason: e instanceof Error ? e.name : "unknown" });
    }
  };
  const reach = (s: TutorStage) => {
    if (s === stage) return;
    stage = s;
    void save();
  };
  const timer = setInterval(() => void save(), companion.heartbeatMs);

  const started = performance.now();
  let queueMs = 0;
  let prepareMs = 0;
  const until = Date.now() + companion.queueMinutes * 60_000;
  const answer = async (): Promise<void> => {
    await save();
    if (!engine.external && !work.plain) {
      const waiting = performance.now();
      await turn(work.id, controller.signal, until, () => reach("queued"));
      queueMs += performance.now() - waiting;
    }
    if (controller.signal.aborted) return;
    const preparing = performance.now();
    reach("preparing");
    // Checked again here: the record may have been deleted while the answer waited.
    const context: Resolved | null = work.context ? await resolve(owner, work.v, work.context, await preferences(owner), reads) : null;
    const built = work.plain ? await composePlain(work) : await compose({ ...work, external: engine.external, context });
    await rows(sql`update tutor_messages set sources = ${JSON.stringify(built.shown)}, local_only = ${built.localOnly} where ${mine}`);
    /** Before every dispatch, a repair included, and before the answer is stored: the exam, the account, the consent and the sources, as they are now. */
    const authorize = async () => {
      if (await sitting(owner)) throw new Withheld("exam_active");
      await assertTutorAccess(owner, engine.external);
      const [live] = await rows(sql`select 1 from tutor_messages m join tutor_conversations t on t.id = m.conversation_id join "user" u on u.id = t.owner where m.id = ${work.id} and m.attempt = ${work.attempt} and t.owner = ${owner} and m.status = 'pending' and u.status = 'active'`);
      if (!live) throw new Withheld("cancelled");
      const prefs = await preferences(owner); // both consents as they are now, not as they were when the question was asked
      if (engine.external && !cloudAllowed(prefs)) throw new Withheld("unavailable");
      if (built.passages.length && (await retrieve({ query: "", authority: work.authority, external: engine.external, ids: built.passages }, undefined, built.passages.length)).length < built.passages.length) throw new Withheld("context_gone");
      // The record under discussion too: deleted, withdrawn, or since then kept on this server.
      if (work.context) {
        const now = await resolve(owner, work.v, work.context, prefs, reads);
        const usable = new Set(now.evidence.filter((e) => !engine.external || e.visibility === "cloud").map((e) => e.id));
        if (built.record.some((id) => !usable.has(id))) throw new Withheld("context_gone");
      }
      if (await sitting(owner)) throw new Withheld("exam_active"); // last as well: the checks above take time
    };
    prepareMs += performance.now() - preparing;
    const hooks: EngineHooks = { signal: controller.signal, onStage: reach, authorize };
    const r = work.plain
      ? await engine.answer(owner, built, tutorAnswer, hooks).then((a) => ({ ...a, value: { ...a.value, uncertain: null, followups: [] as string[] } }))
      : await engine.answer(owner, built, companionAnswer, hooks);
    await authorize();
    if (controller.signal.aborted) return;
    const v = validateTutor(r.value, built.sources, built.questions);
    const saving = performance.now();
    const [stored] = await rows(sql`update tutor_messages set status = 'complete', stage = null, error = null, heartbeat = now(), content = ${v.answer}, citations = ${JSON.stringify(v.citations)},
      links = ${JSON.stringify(built.questions.filter((q) => v.questionLinks.includes(q.id)))}, notes = ${JSON.stringify(r.value.uncertain ? [r.value.uncertain] : [])}, followups = ${JSON.stringify(r.value.followups)},
      provider = ${r.provider}, model = ${`${r.model} (${work.plain ? TUTOR_PROMPT_VERSION : COMPANION_PROMPT_VERSION})`} where ${mine}
        and not exists(select 1 from exams e where e.owner = ${owner} and e.tier = 'exam' and e.status in ('ready','in_progress')) returning 1`);
    if (!stored) throw new Withheld((await sitting(owner)) ? "exam_active" : "cancelled");
    log.info({
      event: "tutor-complete", provider: engine.id,
      queueMs: Math.round(queueMs), prepareMs: Math.round(prepareMs),
      persistMs: Math.round(performance.now() - saving), totalMs: Math.round(performance.now() - started),
    });
  };
  /** The local model can be taken between the wait and the call. Nothing was sent then, so wait again. */
  const patiently = async (): Promise<void> => {
    for (;;) {
      try {
        return await answer();
      } catch (e) {
        if (!(e instanceof LocalBusy) || work.plain || controller.signal.aborted) throw e;
        if (Date.now() > until) throw new QueueTimeout("queue");
        reach("queued");
        const waiting = performance.now();
        await rest(controller.signal);
        queueMs += performance.now() - waiting;
      }
    }
  };
  void patiently()
    .catch(async (e) => {
      if (controller.signal.aborted) return; // stopped by the learner: the row already says so
      const reason = reasonOf(e);
      log.warn({ event: "tutor-failed", reason, detail: e instanceof ProviderError ? e.kind : e instanceof Error ? e.name : "unknown" });
      await rows(sql`update tutor_messages set status = 'failed', stage = null, error = ${reason}, heartbeat = now(), content = ${TEXT[reason]} where ${mine}`);
    })
    .catch((e) => log.error({ event: "tutor-failure-not-stored", reason: e instanceof Error ? e.name : "unknown" }))
    .finally(() => {
      clearInterval(timer);
      if (running.get(work.id) === controller) running.delete(work.id);
    });
}

/** Assessments go first on the local model. The learner sees that the question is waiting. */
async function turn(id: string, signal: AbortSignal, until: number, waiting: () => void) {
  while ((await localBusy()) || (await olderLocalTutor(id))) {
    waiting();
    if (Date.now() > until) throw new QueueTimeout("queue");
    await rest(signal);
    if (signal.aborted) return;
  }
}

const rest = (signal: AbortSignal) =>
  new Promise<void>((done) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      done();
    };
    const timer = setTimeout(finish, companion.queuePollMs);
    if (signal.aborted) finish();
    else signal.addEventListener("abort", finish, { once: true });
  });

/** The request of Phase 5, for servers where the companion is off. */
async function composePlain({ owner, message, history, engine }: Work) {
  const turns = history.filter((m) => !engine.external || m.cloud).map((m) => ({ role: m.role, content: m.content, localOnly: !m.cloud }));
  const built = await tutorMessages({ owner, message, history: turns, external: engine.external });
  return { ...built, shown: built.sources.map(({ content: _content, ...s }) => s), passages: built.sources.map((s) => s.id), record: [] as string[], localOnly: !engine.external };
}
