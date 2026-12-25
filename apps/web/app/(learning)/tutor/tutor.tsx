"use client";
import type { ContextCard, TutorConversation, TutorDetail, TutorMessage, TutorStatus } from "@atlas/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, RotateCw, Send, Server, Square, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { type Live, exchanges, refFrom, said, useAsk, useContextCard, useDeleteConversation, useEditConversation, useLiveAnswer, useRetryAnswer, useStopAnswer, useTutorStatus } from "@/lib/companion";
import { ApiError } from "@/lib/api";
import { geminiBack } from "@/lib/gemini";
import { formatClock } from "@/lib/practice";
import { useAIPreferences, useTutorConversation, useTutorConversations } from "@/lib/queries";
import { Answer } from "@/components/companion/answer";
import { QuestionNote } from "@/components/companion/note";
import { ConfirmDialog } from "@/components/practice/chrome";
import { ShelfMark } from "@/components/shelf";
import { Button, Failure, Input, LinkButton, Notice, PageHeader, Skeleton, cx } from "@/components/ui";

const SUGGESTIONS = [
  "Why did my last essay get this estimated band?",
  "Explain the grammar corrections from my last essay in Vietnamese.",
  "Find Writing Task 2 questions similar to my last one.",
  "What is the difference between Band 6 and Band 7 for Coherence and Cohesion?",
];
/** Google Gemini gets no summary of the learner's reports, so it is not offered a question about them without a report. */
const GENERAL = ["What makes a clear overview in Writing Task 1?", "How can I link my ideas without too many linking words?", "Find Writing Task 2 questions about cities.", "What is the difference between Band 6 and Band 7 for Coherence and Cohesion?"];
const MARK: Record<ContextCard["type"], string> = { assessment: "AI", practice: "R", exam: "EX", word: "V", textbook: "TB", workbook: "WB", interview: "S", plan: "PLAN" };

export function Tutor() {
  const status = useTutorStatus();
  const params = useSearchParams();
  const router = useRouter();
  const current = params.get("c");
  const about = current ? null : refFrom(params);
  const list = useTutorConversations();
  const conv = useTutorConversation(current && !status.data?.exam ? current : null);
  const card = useContextCard(status.data?.companion && !status.data.exam ? about : null);

  if (status.isPending) return <Skeleton className="h-64" />;
  if (status.error) return <Failure message={said(status.error)} retry={() => status.refetch()} />;
  const s = status.data;
  if (s.exam) return <Closed />;
  if (!s.available)
    return (
      <>
        <PageHeader title="Tutor" />
        <Notice>The AI tutor is not available at the moment. Your practice and your saved conversations are not affected.</Notice>
      </>
    );
  const context = current ? (conv.data?.context ?? null) : (card.data ?? null);
  return (
    <>
      <PageHeader title="Tutor" lede="Ask about your practice, the IELTS criteria, grammar or vocabulary. Answers show the sources they are based on."
        actions={
          current || about ? (
            <LinkButton href="/tutor">
              <Plus aria-hidden className="size-4" /> New conversation
            </LinkButton>
          ) : undefined
        }
      />
      <div className="grid grid-cols-1 gap-x-10 gap-y-10 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <Conversations list={list.data ?? []} current={current} loading={list.isPending} />
        <section aria-label="Conversation" className="order-1 min-w-0 lg:order-2">
          {current && conv.error && !conv.data ? (
            <Failure message={said(conv.error)} retry={() => conv.refetch()} />
          ) : current && !conv.data ? (
            <Skeleton className="h-64" />
          ) : (
            <Desk
              key={current ?? "new"}
              conversation={conv.data ?? null}
              context={context}
              contextError={card.error ? said(card.error) : null}
              contextPending={Boolean(about) && card.isPending}
              about={about}
              status={s}
              onStarted={(id) => router.replace(`/tutor?c=${id}`, { scroll: false })}
              onDropContext={() => router.replace("/tutor", { scroll: false })}
            />
          )}
        </section>
      </div>
    </>
  );
}

function Closed() {
  return (
    <>
      <PageHeader title="Tutor" />
      <Notice title="The tutor is closed during your mock exam">
        It opens again, with all your conversations, when the exam is finished or cancelled.{" "}
        <Link href="/exams" className="font-bold text-primary-ink underline underline-offset-4">
          Go to your exam
        </Link>
      </Notice>
    </>
  );
}

function Conversations({ list, current, loading }: { list: TutorConversation[]; current: string | null; loading: boolean }) {
  return (
    <nav aria-label="Conversations" data-tour="tutor-list" className="order-2 lg:order-1">
      <h2 className="text-sm font-bold text-ink-muted">Earlier conversations</h2>
      {loading ? (
        <Skeleton className="mt-3 h-32" />
      ) : list.length ? (
        <ul className="mt-2 -ml-3 space-y-0.5 text-sm">
          {list.map((c) => (
            <li key={c.id}>
              <Link
                href={`/tutor?c=${c.id}`}
                aria-current={c.id === current ? "page" : undefined}
                className={cx("flex min-h-11 flex-col justify-center rounded-lg px-3 py-1.5 transition-colors duration-150", c.id === current ? "bg-ai-tint font-bold text-ai-ink" : "text-ink hover:bg-surface-hover")}
              >
                <span className="truncate">{c.title}</span>
                {c.context ? <span className={cx("truncate text-xs font-normal", c.id === current ? "text-ai-ink" : "text-ink-muted")}>{c.context.label}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-ink-muted">Your conversations are kept here. Only you can read them.</p>
      )}
    </nav>
  );
}

type Status = Pick<TutorStatus, "companion" | "route" | "geminiPause" | "waiting" | "remaining">;
function Desk({ conversation, context, contextError, contextPending, about, status, onStarted, onDropContext }: {
  conversation: TutorDetail | null;
  context: ContextCard | null;
  contextError: string | null;
  contextPending: boolean;
  about: ReturnType<typeof refFrom>;
  status: Status;
  onStarted: (id: string) => void;
  onDropContext: () => void;
}) {
  const client = useQueryClient();
  const ask = useAsk();
  const again = useRetryAnswer();
  const stop = useStopAnswer();
  const edit = useEditConversation();
  const [text, setText] = useState("");
  const inputId = useId();
  const list = exchanges(conversation?.messages ?? []);
  const open = conversation?.messages.find((m) => m.status === "pending") ?? null;
  const live = useLiveAnswer(open && status.companion ? { id: open.id, attempt: open.attempt ?? 1 } : null, () => {
    client.invalidateQueries({ queryKey: ["tutor"] });
  });
  const pending = Boolean(open) || ask.isPending;
  // What the server will decide too: a private record, or an earlier answer from the model here, keeps the conversation here.
  const kept = conversation?.messages.some((m) => m.role === "assistant" && (m.localOnly || (m.provider !== "gemini" && m.provider !== "atlas")));
  const local = status.route !== "cloud" || Boolean(context?.localOnly || kept);
  const prefs = useAIPreferences();
  // Only where agreeing would change this very question: a private record or conversation stays here in any case.
  const canAllow = status.route === "local" && !context?.localOnly && !kept && Boolean(prefs.data?.providers.gemini) && !prefs.data?.tutorConsent;
  // Only where Gemini would have answered this very question.
  const rests = local && !context?.localOnly && !kept ? status.geminiPause : null;
  const used = status.companion && status.remaining === 0;
  const newest = list.at(-1)?.question.id;
  // A new question comes into view; its answer then appears below it without moving the page.
  useEffect(() => {
    if (newest && open) document.getElementById(`q-${newest}`)?.scrollIntoView({ block: "start" });
  }, [newest, open]);

  const send = (message: string) => {
    const m = message.trim();
    if (m.length < 2 || pending || contextPending) return;
    ask.mutate(conversation ? { conversation: conversation.id, message: m } : { message: m, ...(about && context ? { context: about } : {}) }, {
      onSuccess: (d) => {
        setText("");
        if (!conversation) onStarted(d.id);
      },
    });
  };
  const suggestions = context?.suggestions.length ? context.suggestions : local ? SUGGESTIONS : GENERAL;
  const last = conversation?.messages.at(-1);
  // Stopping an answer that had just finished is not a failure: the answer is shown.
  const failure = again.error ?? edit.error ?? (stop.error instanceof ApiError && stop.error.status === 404 ? null : stop.error);
  return (
    <div className="space-y-8">
      {conversation && status.companion ? <Title conversation={conversation} /> : null}
      {contextError ? (
        <Notice tone="warn" title="This record cannot be opened in the tutor">
          {contextError} You can still ask a general question.
        </Notice>
      ) : contextPending ? (
        <Skeleton className="h-20" />
      ) : context ? (
        <Slip card={context} busy={edit.isPending} onRemove={pending ? undefined : () => (conversation ? edit.mutate({ id: conversation.id, context: null }) : onDropContext())} />
      ) : null}
      {!list.length && context?.note ? <QuestionNote note={context.note} href={context.href} /> : null}

      {list.length ? (
        <ol className="space-y-12" aria-busy={pending || undefined}>
          {list.map((x, i) => (
            <li key={x.question.id} id={`q-${x.question.id}`} className="scroll-mt-24">
              <article aria-labelledby={`t-${x.question.id}`}>
                <h2 id={`t-${x.question.id}`} className="mb-5 max-w-[60ch] border-b border-rule pb-3 text-lg leading-snug font-extrabold tracking-tight whitespace-pre-wrap text-ink">
                  <span className="sr-only">You asked: </span>
                  {x.question.content}
                </h2>
                {!x.answer ? null : x.answer.status === "pending" ? (
                  <Writing m={x.answer} live={live} local={local} waiting={status.waiting} onStop={status.companion && conversation ? () => stop.mutate(conversation.id) : undefined} stopping={stop.isPending} />
                ) : x.answer.status === "complete" ? (
                  <Answer m={x.answer} last={i === list.length - 1} onAsk={pending ? undefined : send} />
                ) : (
                  <Unfinished m={x.answer} busy={again.isPending} onRetry={status.companion && i === list.length - 1 && !pending && !used ? () => again.mutate((x.answer as TutorMessage).id) : undefined} />
                )}
              </article>
            </li>
          ))}
        </ol>
      ) : (
        <div data-tour="tutor-ideas">
          <h2 className="text-lg font-extrabold tracking-tight text-ink">{context ? "You could ask" : "What would you like to understand?"}</h2>
          <ul className="mt-2 divide-y divide-rule border-y border-rule">
            {suggestions.map((s) => (
              <li key={s}>
                <button type="button" onClick={() => send(s)} disabled={pending || used} className="flex min-h-12 w-full cursor-pointer items-center py-2.5 text-left font-bold text-ink transition-colors duration-150 hover:text-primary-ink disabled:cursor-not-allowed disabled:opacity-60">
                  {s}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {failure ? (
        <p role="alert" className="text-sm text-wrong">
          {said(failure)}
        </p>
      ) : null}

      {/* One status message for each change, instead of a live region that reads every word as it arrives. */}
      <p role="status" aria-atomic="true" className="sr-only">
        {!last || last.role !== "assistant" ? "" : last.status === "pending" ? "The tutor is working on an answer." : last.status === "complete" ? "The tutor's answer is ready." : last.status === "cancelled" ? "The answer was stopped." : "The tutor could not answer."}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
        data-tour="tutor-form"
        className="rounded-2xl border border-rule bg-surface-raised p-4 shadow-1 sm:p-5"
      >
        <label htmlFor={inputId} className="text-sm font-bold text-ink">
          Your question
        </label>
        <textarea
          id={inputId}
          value={text}
          maxLength={2000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(text);
          }}
          rows={3}
          aria-describedby={`${inputId}-by`}
          className="mt-1.5 w-full resize-y rounded-lg border border-rule-strong bg-surface-raised px-3.5 py-2.5 text-base text-ink focus-visible:border-primary"
        />
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="submit" variant="primary" busy={ask.isPending} disabled={pending || contextPending || text.trim().length < 2}>
            <Send aria-hidden className="size-4" /> Ask
          </Button>
          <p id={`${inputId}-by`} className="min-w-0 flex-1 basis-56 text-xs text-ink-muted">
            {rests ? `${geminiBack(rests)} You can ask Qwen, the AI on this server, now: it usually takes 3 to 15 minutes, and this conversation then stays with it.` : local ? `The AI on this server answers${canAllow ? ", usually in 3 to 15 minutes" : ""}. Your question stays here.` : "Google Gemini answers (you allowed this in Settings)."}
            {status.companion && !used ? ` ${status.remaining} ${status.remaining === 1 ? "question" : "questions"} left today.` : ""}
            {canAllow ? (
              <>
                {" "}
                <Link href="/settings#ai" className="text-primary-ink underline underline-offset-4">
                  Allow Google Gemini for quick answers
                </Link>
              </>
            ) : null}
          </p>
        </div>
        {used ? <p className="mt-2 text-sm font-bold text-ink">You have used today&apos;s questions. More become free 24 hours after you asked them. You can still ask what a word means, and read your conversations.</p> : null}
        {ask.error ? (
          <p role="alert" className="mt-2 text-sm text-wrong">
            {said(ask.error)}
          </p>
        ) : null}
      </form>
    </div>
  );
}

function Title({ conversation }: { conversation: TutorDetail }) {
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [title, setTitle] = useState(conversation.title);
  const edit = useEditConversation();
  const remove = useDeleteConversation();
  const router = useRouter();
  const field = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const renamed = useRef(false);
  useEffect(() => {
    if (renaming) field.current?.select();
    else if (renamed.current) opener.current?.focus(); // the button is back on the page only now, however long that took
    renamed.current = renaming;
  }, [renaming]);
  const close = () => setRenaming(false);
  return (
    <div>
      {renaming ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim()) edit.mutate({ id: conversation.id, title: title.trim() }, { onSuccess: close });
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") close();
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <Input ref={field} aria-label="Conversation name" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} className="min-w-0 flex-1 basis-60" />
          <Button type="submit" variant="primary" busy={edit.isPending} disabled={!title.trim()}>
            Save name
          </Button>
          <Button variant="quiet" onClick={close}>
            Cancel
          </Button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="min-w-0 flex-1 basis-48 truncate text-sm font-bold text-ink-muted">{conversation.title === conversation.messages[0]?.content.slice(0, 80) ? "" : conversation.title}</p>
          <div className="flex gap-1">
            <Button
              ref={opener}
              variant="quiet"
              size="sm"
              onClick={() => {
                setTitle(conversation.title);
                setRenaming(true);
              }}
            >
              <Pencil aria-hidden className="size-4" /> Rename
            </Button>
            <Button variant="quiet" size="sm" onClick={() => setDeleting(true)}>
              <Trash2 aria-hidden className="size-4" /> Delete
            </Button>
          </div>
        </div>
      )}
      {edit.error || remove.error ? (
        <p role="alert" className="mt-1 text-sm text-wrong">
          {said(edit.error ?? remove.error)}
        </p>
      ) : null}
      <ConfirmDialog open={deleting} title="Delete this conversation?" confirm="Delete conversation" cancel="Keep it" busy={remove.isPending} onConfirm={() => remove.mutate(conversation.id, { onSuccess: () => router.replace("/tutor") })} onClose={() => setDeleting(false)}>
        <p>The questions and answers are removed for good. Your essays, recordings and results are not touched.</p>
      </ConfirmDialog>
    </div>
  );
}

/** The record this conversation is about. */
function Slip({ card, onRemove, busy }: { card: ContextCard; onRemove?: () => void; busy: boolean }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-dashed border-ai-ink/45 bg-ai-tint/60 px-4 py-3.5">
      <ShelfMark mark={MARK[card.type]} className="mt-0.5" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-bold text-ink">
          {card.href ? (
            <Link href={card.href} className="underline decoration-1 underline-offset-4 hover:text-primary-ink">
              {card.label}
            </Link>
          ) : (
            card.label
          )}
        </p>
        {card.detail ? <p className="text-ink-muted">{card.detail}</p> : null}
        {card.localOnly ? (
          <p className="mt-1 flex items-start gap-1.5 text-xs text-ink-muted">
            <Server aria-hidden className="mt-0.5 size-3.5 shrink-0" /> This material is read only by the AI on this server, never by Google Gemini.
          </p>
        ) : null}
      </div>
      {onRemove ? (
        <Button variant="quiet" size="sm" busy={busy} onClick={onRemove} aria-label="Stop using this record" className="-mr-2 px-2">
          <X aria-hidden className="size-4" />
        </Button>
      ) : null}
    </div>
  );
}

const STAGE: Record<string, string> = {
  queued: "Waiting for its turn",
  preparing: "Looking for sources",
  starting_model: "Starting the AI",
  generating: "Writing and checking the answer",
};
function Writing({ m, live, local, waiting, onStop, stopping }: { m: TutorMessage; live: Live; local: boolean; waiting: number; onStop?: () => void; stopping: boolean }) {
  const stage = m.stage ?? "generating";
  const arriving = live.text !== "";
  const [since] = useState(() => Date.now());
  const [now, setNow] = useState(since);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  // The server's clock and this one can differ, so an old answer counts from its own start only when that is plausible.
  const started = Math.min(since, Date.parse(m.created) || since);
  const seconds = Math.max(0, Math.round((now - started) / 1000));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <p className="flex min-w-0 items-center gap-2 text-ai-ink">
          <RotateCw aria-hidden className="size-4 shrink-0 motion-safe:animate-spin" />
          <span className="font-bold">{arriving ? "The answer is ready. Opening it" : (STAGE[stage] ?? "Working")}</span>
          {seconds >= 5 ? <span className="tabular-nums text-ink-muted">{formatClock(seconds)}</span> : null}
        </p>
        {onStop && !arriving ? (
          <Button size="sm" busy={stopping} onClick={onStop}>
            <Square aria-hidden className="size-3.5" /> Stop
          </Button>
        ) : null}
      </div>
      {arriving ? null : (
        <p className="max-w-prose text-sm text-ink-muted">
          {stage === "queued" ? `The AI on this server handles assessments first, then waiting questions${waiting ? `, and ${waiting} ${waiting === 1 ? "is" : "are"} ahead of you` : ""}. ` : ""}
          The whole answer appears at once, when its sources have been checked.
          {local ? " On this server that usually takes 3 to 15 minutes, longer after an assessment. You can leave this page; the answer will be here when you come back." : ""}
        </p>
      )}
    </div>
  );
}

const WHY: Record<string, string> = {
  exam_active: "The tutor closed because you have a mock exam open.",
  budget: "Google Gemini has just reached its limit. Try again: the AI on this server answers now.",
  cancelled: "You stopped this answer.",
  unavailable: "The AI could not be reached.",
  timeout: "The AI took too long to answer.",
  queue_timeout: "The AI on this server stayed busy for too long.",
  interrupted: "The server restarted while this answer was being written.",
  invalid_output: "The AI gave an answer that could not be used.",
  context_gone: "The record this conversation is about is no longer available.",
};
function Unfinished({ m, onRetry, busy }: { m: TutorMessage; onRetry?: () => void; busy: boolean }) {
  const stopped = m.status === "cancelled";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <p className={cx("max-w-prose text-sm", stopped ? "text-ink-muted" : "text-wrong")}>
        {m.error ? (WHY[m.error] ?? "The tutor could not answer this time.") : m.content}
        {stopped ? " It still counts as one of today's questions." : ""}
      </p>
      {onRetry ? (
        <Button size="sm" busy={busy} onClick={onRetry}>
          <RotateCw aria-hidden className="size-4" /> Answer again
        </Button>
      ) : null}
    </div>
  );
}
