"use client";
import type { TutorMessage } from "@atlas/contracts";
import { Send } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { messageOf } from "@/lib/api";
import { useAIPreferences, useAskTutor, useTutorConversation, useTutorConversations } from "@/lib/queries";
import { Button, Empty, Failure, Notice, PageHeader, RowsSkeleton, cx } from "@/components/ui";

const PROVIDER: Record<string, string> = { gemini: "Google Gemini", local: "Local AI" };
const SUGGESTIONS = [
  "Why did my last essay get this estimated band?",
  "Explain the grammar corrections from my last essay in Vietnamese.",
  "Find Writing Task 2 questions similar to my last one.",
  "Which official band descriptor covers linking words?",
];

/** Inline [R1]-style citations become superscript references to the source list below the answer. */
function Answer({ m }: { m: TutorMessage }) {
  // Split into text and [Rn] fragments, keyed by their character offset in the answer.
  let offset = 0;
  const parts = m.content.split(/(\[R\d+\])/g).map((text) => {
    const at = offset;
    offset += text.length;
    return { text, at, ref: /^\[(R\d+)\]$/.exec(text)?.[1] };
  });
  return (
    <div className="space-y-3">
      <div className="prose-reading max-w-prose whitespace-pre-wrap">
        {parts.map((p) =>
          p.ref ? (
            <a key={p.at} href={`#src-${m.id}-${p.ref}`} className="align-super text-xs text-primary-ink underline">
              {p.ref}
            </a>
          ) : (
            <span key={p.at}>{p.text.replace(/\*\*(.+?)\*\*/g, "$1")}</span>
          ),
        )}
      </div>
      {m.citations?.length ? (
        <div>
          <p className="text-xs font-bold text-ink-muted">Sources</p>
          <ol className="mt-1 space-y-1 text-sm">
            {(m.sources ?? [])
              .filter((s) => m.citations?.includes(s.ref))
              .map((s) => (
                <li key={s.ref} id={`src-${m.id}-${s.ref}`} className="text-ink-muted">
                  <span className="font-bold text-ink">{s.ref}</span> {s.title} <span className="text-xs">({s.locator})</span>
                </li>
              ))}
          </ol>
        </div>
      ) : null}
      {m.links?.length ? (
        <div>
          <p className="text-xs font-bold text-ink-muted">Practice</p>
          <ul className="mt-1 space-y-1 text-sm">
            {m.links.map((l) => (
              <li key={l.id}>
                <Link href={l.href} className="text-primary-ink underline-offset-4 hover:underline">
                  {l.area}: {l.text.slice(0, 120)}
                  {l.text.length > 120 ? "…" : ""}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="text-xs text-ink-muted">
        {m.provider ? `Answered by ${PROVIDER[m.provider] ?? m.provider}. ` : ""}AI study help, not official IELTS advice. Check the sources.
      </p>
    </div>
  );
}

export function Tutor() {
  const prefs = useAIPreferences();
  const list = useTutorConversations();
  const [current, setCurrent] = useState<string | null>(null);
  const conv = useTutorConversation(current);
  const ask = useAskTutor();
  const [text, setText] = useState("");
  const inputId = useId();
  const pending = conv.data?.pending || ask.isPending;
  const local = !prefs.data?.cloudConsent || prefs.data?.mode === "local";

  const send = (message: string) => {
    if (message.trim().length < 2 || pending) return;
    ask.mutate(
      { conversation: current ?? undefined, message: message.trim() },
      {
        onSuccess: (d) => {
          setCurrent(d.id);
          setText("");
        },
      },
    );
  };

  if (prefs.data && !prefs.data.tutor)
    return (
      <>
        <PageHeader title="Tutor" />
        <Notice>The AI tutor is not available for your account yet.</Notice>
      </>
    );

  return (
    <>
      <PageHeader
        title="Tutor"
        lede="Ask about your practice, the IELTS criteria, grammar or vocabulary. Answers cite the official guidance and your own results."
      />
      <div className="grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label="Conversations" className="order-2 lg:order-1">
          <Button variant="quiet" size="sm" onClick={() => setCurrent(null)} disabled={!current}>
            New conversation
          </Button>
          {list.isPending ? (
            <RowsSkeleton />
          ) : list.data?.length ? (
            <ul className="mt-3 divide-y divide-rule rounded-2xl border border-rule bg-surface px-4 text-sm shadow-1">
              {list.data.map((cv) => (
                <li key={cv.id}>
                  <button
                    type="button"
                    onClick={() => setCurrent(cv.id)}
                    aria-current={cv.id === current ? "page" : undefined}
                    className={cx("block w-full truncate py-2 text-left hover:text-primary-ink", cv.id === current && "font-bold text-primary-ink")}
                  >
                    {cv.title}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </nav>

        <section aria-label="Conversation" className="order-1 min-w-0 space-y-6 lg:order-2">
          {conv.error ? <Failure message={messageOf(conv.error)} retry={() => conv.refetch()} /> : null}
          {!current ? (
            <Empty title="Start a conversation" icon="info">
              <span className="block">Try one of these, or ask your own question:</span>
              <span className="mt-3 flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <Button key={s} size="sm" onClick={() => send(s)} disabled={pending}>
                    {s}
                  </Button>
                ))}
              </span>
            </Empty>
          ) : (
            <ol className="space-y-6" aria-busy={pending || undefined}>
              {conv.data?.messages.map((m) => (
                <li key={m.id} className={cx(m.role === "user" ? "ml-auto max-w-prose rounded-lg bg-surface-sunk px-4 py-3" : "rounded-lg border border-rule bg-surface px-4 py-3")}>
                  <p className="sr-only">{m.role === "user" ? "You asked:" : "Tutor:"}</p>
                  {m.role === "user" ? (
                    <p className="whitespace-pre-wrap">{m.content}</p>
                  ) : m.status === "pending" ? (
                    <p className="text-ink-muted">{local ? "The local AI is writing an answer. This can take a few minutes; you can leave and come back." : "Writing an answer…"}</p>
                  ) : m.status === "failed" ? (
                    <p className="text-wrong">{m.content}</p>
                  ) : (
                    <Answer m={m} />
                  )}
                </li>
              ))}
            </ol>
          )}

          {/* One contextual status message rather than a live conversation list. */}
          <p role="status" aria-atomic="true" className="sr-only">
            {current && conv.data ? (pending ? "The tutor is writing an answer." : conv.data.messages.at(-1)?.status === "failed" ? "The tutor could not answer." : "The tutor's answer is ready.") : ""}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(text);
            }}
            className="space-y-2"
          >
            <label htmlFor={inputId} className="text-sm font-bold">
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
              className="w-full resize-y rounded-md border border-rule-strong/70 bg-surface px-4 py-3 text-ink focus-visible:border-primary"
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" variant="primary" busy={ask.isPending} disabled={pending || text.trim().length < 2}>
                <Send aria-hidden className="size-4" /> Ask
              </Button>
              <span className="text-xs text-ink-muted">
                {local ? "Answered by the local AI on this server." : "Answered by Google Gemini (you allowed cloud processing in Settings)."}
              </span>
            </div>
            {ask.error ? (
              <p role="alert" className="text-sm text-wrong">
                {messageOf(ask.error)}
              </p>
            ) : null}
          </form>
        </section>
      </div>
    </>
  );
}
