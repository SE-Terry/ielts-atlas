"use client";
import { type WordQuery, useWord } from "@/lib/queries";
import { selectedForm } from "@/lib/words";
import { CambridgeLink, Meanings, VietnameseLine } from "./parts";
import { Skeleton } from "@/components/ui";

/**
 * Vietnamese, a simple meaning and Cambridge for a word the page is already about: a word page, the back of a
 * flashcard, a typed word. An addition only: when it cannot answer, the page goes on without it.
 */
export function WordBlock({ query, className }: { query: WordQuery; className?: string }) {
  const { look, vietnamese } = useWord(query);
  const typed = "text" in query;
  // A typed text may be the start of a word or a description: wait quietly.
  if (look.isPending) return typed ? null : <Skeleton className="mb-4 h-32" />;
  if (look.data?.state === "paused") return <p className="mb-4 text-sm text-ink-muted">Word look-up is paused while your mock exam is open.</p>;
  const found = look.data?.state === "found" ? look.data : null;
  if (!found?.word || !vietnamese) return null;
  const form = typed ? selectedForm(query.text, found.word) : null;
  return (
    <section aria-label="Vietnamese and simple meaning" data-tour="word-block" className={className}>
      <div className="space-y-4 rounded-lg border border-rule bg-surface px-4 py-4">
        {typed ? (
          <div>
            <h2 className="text-xl font-extrabold tracking-tight">{found.word}</h2>
            {form ? <p className="text-sm text-ink-muted">You typed “{form}”. This is the word it comes from.</p> : null}
          </div>
        ) : null}
        <VietnameseLine vietnamese={vietnamese} />
        <Meanings found={found} />
        <div className="flex flex-wrap gap-2">
          <CambridgeLink word={found.word} />
        </div>
      </div>
    </section>
  );
}
