"use client";
import { Search } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { messageOf } from "@/lib/api";
import { useDictionary, useLookUp } from "@/lib/queries";
import { useUrlState } from "@/lib/url";
import { selectable } from "@/lib/words";
import { VocabNav } from "@/components/vocab-nav";
import { WordBlock } from "@/components/words/block";
import { AddWord } from "@/components/words/own";
import { Empty, Failure, Input, Label, PageHeader, Pager, RowsSkeleton } from "@/components/ui";
import { Sense } from "../[id]/entry";

export function Dictionary() {
  const { values, set, offset } = useUrlState(["q"] as const);
  const id = useId();
  const [q, setQ] = useState(values.q);
  useEffect(() => setQ(values.q), [values.q]);
  useEffect(() => {
    if (q === values.q) return;
    const t = setTimeout(() => set({ q: q.trim() || null }), 350);
    return () => clearTimeout(t);
  }, [q, values.q, set]);
  const results = useDictionary(values.q, offset);
  const word = selectable(values.q);
  return (
    <>
      <PageHeader title="Vocabulary" lede="Search English definitions and examples from Open English WordNet." />
      <VocabNav />
      <search data-tour="dictionary-search"><form onSubmit={(e) => e.preventDefault()} className="mb-6 max-w-xl">
        <Label htmlFor={`${id}-q`}>Search definitions, examples and words</Label>
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted" />
          <Input id={`${id}-q`} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. reduce gradually" className="pl-9" autoFocus />
        </div>
      </form></search>
      {word ? <Typed key={word} word={word} nothing={results.data?.length === 0} /> : null}
      {!values.q ? (
        <p data-tour="dictionary-results" className="text-ink-muted">Type a word or a phrase to search.</p>
      ) : results.isPending ? (
        <RowsSkeleton label="Searching" />
      ) : results.error ? (
        <Failure message={messageOf(results.error)} retry={() => results.refetch()} />
      ) : results.data.length === 0 ? (
        word ? null : <Empty title={`Nothing found for “${values.q}”`}>Try a single word or a simpler phrase.</Empty>
      ) : (
        <div data-tour="dictionary-results" className={results.isPlaceholderData ? "opacity-60" : undefined}>
          <ol className="max-w-3xl space-y-3">
            {results.data.map((s) => (
              <Sense key={s.id} sense={s} words />
            ))}
          </ol>
          <Pager offset={offset} limit={20} count={results.data.length} onChange={(o) => set({ offset: o })} noun="Senses" />
        </div>
      )}
    </>
  );
}

/** What was typed, as a word: its meaning, or a way to add it when nobody here knows it. `nothing`: the search found nothing either. */
function Typed({ word, nothing }: { word: string; nothing: boolean }) {
  const look = useLookUp({ text: word });
  if (look.isPending) return null;
  if (look.data?.state === "found" || look.data?.state === "paused") return <WordBlock query={{ text: word }} actions={<AddWord text={word} />} className="mb-6 max-w-3xl" />;
  return nothing ? (
    <Empty title={`Nothing found for “${word}”`} action={<AddWord text={word} variant="primary" />}>
      Try a single word or a simpler phrase, or add it as a word of your own.
    </Empty>
  ) : (
    <div className="mb-6">
      <AddWord text={word} />
    </div>
  );
}
