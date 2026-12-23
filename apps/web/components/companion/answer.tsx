"use client";
import type { TutorMessage, TutorSource } from "@atlas/contracts";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import { type Block, blocks } from "@/lib/companion";
import { PLACE } from "@/lib/evidence";
import { Disclosure } from "@/components/companion/disclosure";
import { Standing } from "./standing";

const BY: Record<string, string> = { gemini: "Written by Google Gemini", local: "Written by the AI on this server", atlas: "Looked up in the dictionary, without AI" };

function Inline({ text, message }: { text: string; message: string | null }) {
  let at = 0;
  return text.split(/(\[R\d+\]|\*\*[^*]+\*\*|(?<![\w*\\])\*(?!\s)[^*]+(?<!\s)\*(?![\w*]))/g).map((part) => {
    const key = at;
    at += part.length;
    const ref = /^\[(R\d+)\]$/.exec(part)?.[1];
    if (ref)
      return message ? (
        <a key={key} href={`#src-${message}-${ref}`} aria-label={`Source ${ref.slice(1)}`} className="mx-0.5 inline-flex min-w-5 justify-center rounded bg-ai-tint px-1 align-[0.15em] font-sans text-[0.6875rem] leading-5 font-extrabold text-ai-ink no-underline hover:underline">
          {ref.slice(1)}
        </a>
      ) : null;
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (/^\*(?!\s)[^*]+(?<!\s)\*$/.test(part)) return <em key={key}>{part.slice(1, -1)}</em>;
    return <Fragment key={key}>{part}</Fragment>;
  });
}
export function Prose({ text, message }: { text: string; message: string | null }) {
  const list: Block[] = blocks(text);
  return (
    <div className="prose-reading space-y-3 text-ink">
      {list.map((b, i) => {
        const key = `${i}-${b.kind}`;
        if (b.kind === "text")
          return (
            <p key={key}>
              <Inline text={b.text} message={message} />
            </p>
          );
        const List = b.ordered ? "ol" : "ul";
        return (
          <List key={key} className={b.ordered ? "list-decimal space-y-1.5 pl-6" : "list-disc space-y-1.5 pl-6"}>
            {b.items.map((x, n) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the text of a finished answer does not reorder
              <li key={n}>
                <Inline text={x} message={message} />
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}

function Source({ s, message }: { s: TutorSource; message: string }) {
  const title = <span className="font-bold text-ink">{s.title}</span>;
  return (
    <li id={`src-${message}-${s.ref}`} className="scroll-mt-20 py-3 first:pt-0 target:bg-ai-tint">
      <div className="flex gap-2.5">
        <span aria-hidden className="mt-0.5 inline-flex h-5 min-w-5 shrink-0 justify-center rounded bg-ai-tint px-1 text-[0.6875rem] leading-5 font-extrabold text-ai-ink">
          {s.ref.slice(1)}
        </span>
        <div className="min-w-0 text-sm">
          {s.standing ? <Standing value={s.standing} /> : null}
          <p className="leading-snug">
            {s.href ? (
              <Link href={s.href} className="underline underline-offset-4 hover:text-primary-ink">
                {title}
                <ArrowUpRight aria-hidden className="ml-0.5 inline size-3.5" />
              </Link>
            ) : (
              title
            )}
          </p>
          <p className="text-xs text-ink-muted">{s.locator}</p>
          {s.method ? <p className="mt-0.5 text-xs text-ink-muted">Evidence: {PLACE[s.method].label.toLowerCase()}</p> : null}
          {s.localOnly ? <p className="text-xs text-ink-muted">Stays on this server</p> : null}
          {s.excerpt ? (
            <Disclosure summary="Read the extract">
              <blockquote className="font-serif text-[0.9375rem] leading-relaxed whitespace-pre-line text-ink-muted">{s.excerpt}</blockquote>
            </Disclosure>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/** A finished answer with its evidence beside it, like notes in a margin. */
export function Answer({ m, onAsk, last }: { m: TutorMessage; onAsk?: (q: string) => void; last: boolean }) {
  const cited = (m.sources ?? []).filter((s) => m.citations?.includes(s.ref));
  return (
    <div className="grid grid-cols-1 gap-x-10 gap-y-6 xl:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="min-w-0 space-y-5">
        <Prose text={m.content} message={m.id} />
        {m.notes?.length ? (
          <div className="max-w-[68ch] rounded-xl border border-warn/30 bg-warn-tint px-4 py-3 text-sm text-ink">
            <p className="font-bold">What this answer is not sure of</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {m.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {m.links?.length ? (
          <div>
            <h3 className="text-sm font-bold text-ink">Practise this</h3>
            <ul className="mt-1 divide-y divide-rule">
              {m.links.map((l) => (
                <li key={l.id}>
                  <Link href={l.href} className="flex min-h-11 items-center py-2 text-sm text-primary-ink underline-offset-4 hover:underline">
                    <span>
                      <span className="font-bold">{l.area}:</span> {l.text.slice(0, 120)}
                      {l.text.length > 120 ? "…" : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {last && onAsk && m.followups?.length ? (
          <div>
            <h3 className="text-sm font-bold text-ink">Ask next</h3>
            <ul className="mt-2 flex flex-wrap gap-2">
              {m.followups.map((q) => (
                <li key={q}>
                  <button type="button" onClick={() => onAsk(q)} className="min-h-11 cursor-pointer rounded-xl border border-ai-ink/40 bg-ai-tint px-3.5 py-2 text-left text-sm font-semibold text-ai-ink hover:border-ai-ink">
                    {q}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <p className="text-xs text-ink-muted">
          {m.provider ? `${BY[m.provider] ?? m.provider}. ` : ""}
          {m.provider === "atlas" ? null : "This is AI advice, not official IELTS advice."}
          {m.localOnly ? " This record was read only by the AI on this server." : ""}
        </p>
      </div>
      {cited.length ? (
        <section aria-label="Sources of this answer" className="min-w-0 border-t border-rule pt-4 xl:border-t-0 xl:pt-0">
          <h3 className="mb-2 text-sm font-bold text-ink">What this is based on</h3>
          <ol className="divide-y divide-rule">
            {cited.map((s) => (
              <Source key={s.ref} s={s} message={m.id} />
            ))}
          </ol>
        </section>
      ) : m.provider !== "atlas" && m.sources ? (
        <p className="text-sm text-ink-muted">No source was found for this answer. Treat it as general advice.</p>
      ) : null}
    </div>
  );
}
