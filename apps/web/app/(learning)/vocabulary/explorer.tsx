"use client";
import type { VocabularyEntry } from "@atlas/contracts";
import { Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { messageOf } from "@/lib/api";
import { useDeck, useLearn, useList, useVocabulary } from "@/lib/queries";
import { useUrlState } from "@/lib/url";
import { MoreFilters } from "@/components/filters";
import { VocabNav, matchLabel } from "@/components/vocab-nav";
import { WordBlock } from "@/components/words/block";
import { AddWord } from "@/components/words/own";
import { Button, Empty, Failure, Input, Label, PageHeader, Pager, RowsSkeleton, Select, Tag } from "@/components/ui";

const LIMIT = 50;
const keys = ["q", "level", "pos", "topic", "status", "definition", "example"] as const;
const levels = ["B1", "B2", "C1", "C2"];
const posList = ["noun", "phrase", "adjective", "verb", "phrasal verb", "adverb", "preposition", "pronoun", "determiner", "modal verb", "exclamation", "auxiliary verb"];

export function Explorer() {
  const { values, set, offset } = useUrlState(keys);
  const id = useId();
  const topics = useList("vocabulary/topics");
  const deck = useDeck();
  const inDeck = new Set((deck.data ?? []).filter((d) => !d.suspended).map((d) => d.id));
  const list = useVocabulary({
    q: values.q || undefined,
    level: values.level || undefined,
    pos: values.pos || undefined,
    topic: values.topic || undefined,
    status: values.status || undefined,
    definition: values.definition || undefined,
    example: values.example || undefined,
    sort: "text",
    limit: LIMIT,
    offset,
  });
  // Everything that matches is on the screen, and the word itself is not among it.
  const missing = !!values.q && !offset && !!list.data && !list.isPlaceholderData && list.data.length < LIMIT && !list.data.some((v) => v.word.toLowerCase() === values.q.toLowerCase());
  const [q, setQ] = useState(values.q);
  useEffect(() => setQ(values.q), [values.q]);
  useEffect(() => {
    if (q === values.q) return;
    const t = setTimeout(() => set({ q: q.trim() || null }), 350);
    return () => clearTimeout(t);
  }, [q, values.q, set]);
  return (
    <>
      <PageHeader title="Vocabulary" lede="Words graded by CEFR level, with dictionary senses where a match was found. Add words to your review deck to study them on a schedule." />
      <VocabNav />
      <search data-tour="filters"><form onSubmit={(e) => e.preventDefault()} className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="sm:col-span-2 lg:col-span-1">
          <Label htmlFor={`${id}-q`}>Search words</Label>
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted" />
            <Input id={`${id}-q`} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. sustain" className="pl-9" />
          </div>
        </div>
        <MoreFilters active={[values.level, values.pos, values.topic, values.status, values.definition, values.example].filter(Boolean).length}>
        <div>
          <Label htmlFor={`${id}-l`}>Level</Label>
          <Select id={`${id}-l`} value={values.level} onChange={(e) => set({ level: e.target.value })}>
            <option value="">All levels</option>
            {levels.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor={`${id}-p`}>Part of speech</Label>
          <Select id={`${id}-p`} value={values.pos} onChange={(e) => set({ pos: e.target.value })}>
            <option value="">Any</option>
            {posList.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor={`${id}-t`}>Topic</Label>
          <Select id={`${id}-t`} value={values.topic} onChange={(e) => set({ topic: e.target.value })} disabled={!topics.data}>
            <option value="">Any topic</option>
            {topics.data?.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor={`${id}-s`}>Dictionary sense</Label>
          <Select id={`${id}-s`} value={values.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">Any</option>
            {Object.entries(matchLabel).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-wrap gap-x-6 sm:col-span-2 lg:col-span-5">
          {(
            [
              ["definition", "With a definition"],
              ["example", "With an example"],
            ] as const
          ).map(([k, l]) => (
            <label key={k} className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={values[k] === "true"} onChange={(e) => set({ [k]: e.target.checked ? "true" : null })} className="size-4 accent-[var(--primary)]" />
              {l}
            </label>
          ))}
        </div>
        </MoreFilters>
      </form></search>
      {list.isPending ? (
        <RowsSkeleton label="Loading vocabulary" />
      ) : list.error ? (
        <Failure message={messageOf(list.error)} retry={() => list.refetch()} />
      ) : list.data.length === 0 ? (
        <>
          <Empty title="No words match" action={values.q ? <AddWord key={values.q} text={values.q} variant="primary" /> : undefined}>
            {values.q ? `“${values.q}” is not in this list. Try a shorter search or fewer filters, or add it as a word of your own.` : "Try fewer filters."}
          </Empty>
          {values.q ? <WordBlock key={values.q} query={{ text: values.q }} className="mt-6 max-w-3xl" /> : null}
        </>
      ) : (
        <div className={list.isPlaceholderData ? "opacity-60 transition-opacity" : undefined}>
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">Vocabulary entries</caption>
            <thead>
              <tr className="border-b border-rule-strong/60 text-left text-xs text-ink-muted">
                <th scope="col" className="py-2 pr-3 font-bold">Word</th>
                <th scope="col" className="py-2 pr-3 font-bold">Level</th>
                <th scope="col" className="hidden py-2 pr-3 font-bold sm:table-cell">Part of speech</th>
                <th scope="col" className="hidden py-2 pr-3 font-bold md:table-cell">Dictionary</th>
                <th scope="col" className="py-2 text-right font-bold">
                  <span className="sr-only">Review deck</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((v) => (
                <Row key={v.id} entry={v} inDeck={inDeck.has(v.id)} deckReady={!deck.isPending} />
              ))}
            </tbody>
          </table>
          <Pager offset={offset} limit={LIMIT} count={list.data.length} onChange={(o) => set({ offset: o })} noun="Words" />
          {missing ? (
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <p className="text-ink-muted">“{values.q}” itself is not in this list.</p>
              <AddWord key={values.q} text={values.q} />
            </div>
          ) : null}
        </div>
      )}
    </>
  );
}

function Row({ entry, inDeck, deckReady }: { entry: VocabularyEntry; inDeck: boolean; deckReady: boolean }) {
  const learn = useLearn();
  return (
    <tr data-tour="word-row" className="border-b border-rule align-middle">
      <td className="py-2 pr-3">
        <Link href={`/vocabulary/${entry.id}`} className="font-bold text-ink underline-offset-4 hover:text-primary-ink hover:underline">
          {entry.word}
        </Link>
        {entry.guideword ? <span className="ml-2 text-ink-muted">({entry.guideword.toLowerCase()})</span> : null}
      </td>
      <td className="py-2 pr-3 tabular-nums">{entry.level}</td>
      <td className="hidden py-2 pr-3 text-ink-muted sm:table-cell">{entry.part_of_speech ?? "—"}</td>
      <td className="hidden py-2 pr-3 md:table-cell">
        <Tag tone={entry.status === "exact_match" ? "ready" : "plain"}>{matchLabel[entry.status]}</Tag>
      </td>
      <td data-tour="word-add" className="py-2 text-right">
        {inDeck || learn.isSuccess ? (
          <span className="inline-flex min-h-9 items-center text-sm text-ink-muted">In deck</span>
        ) : (
          <Button size="sm" disabled={!deckReady} busy={learn.isPending} onClick={() => learn.mutate({ id: entry.id })} aria-label={`Add ${entry.word} to review deck`}>
            Add
          </Button>
        )}
      </td>
    </tr>
  );
}
