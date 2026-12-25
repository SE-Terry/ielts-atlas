"use client";
import type { Card } from "@atlas/contracts";
import Link from "next/link";
import { messageOf } from "@/lib/api";
import { useDeck, useEntry, useLearn, useSuspend } from "@/lib/queries";
import { VocabNav } from "@/components/vocab-nav";
import { Button, Empty, Failure, LinkButton, PageHeader, RowsSkeleton } from "@/components/ui";

const when = (iso: string) => {
  const d = new Date(iso);
  return d.getTime() <= Date.now() ? "Due now" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};

export function Deck() {
  const deck = useDeck();
  const cards = deck.data ?? [];
  return (
    <>
      <PageHeader title="Vocabulary" lede="Every word you are studying, ordered by when it is next due." />
      <VocabNav />
      {deck.isPending ? (
        <RowsSkeleton label="Loading your deck" />
      ) : deck.error ? (
        <Failure message={messageOf(deck.error)} retry={() => deck.refetch()} />
      ) : cards.length === 0 ? (
        <Empty title="Your deck is empty" action={<LinkButton href="/vocabulary">Find words</LinkButton>}>
          Add words from the explorer or a word page. They come back for review on a schedule.
        </Empty>
      ) : (
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">Words in your review deck</caption>
          <thead>
            <tr className="border-b border-rule-strong/60 text-left text-xs text-ink-muted">
              <th scope="col" className="py-2 pr-3 font-bold">Word</th>
              <th scope="col" className="py-2 pr-3 font-bold">Next review</th>
              <th scope="col" className="hidden py-2 pr-3 text-right font-bold sm:table-cell">Reviews</th>
              <th scope="col" className="py-2 text-right font-bold"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {cards.map((c) => (
              <Row key={c.id} card={c} />
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function Row({ card }: { card: Card }) {
  const entry = useEntry(card.id);
  const suspend = useSuspend();
  const learn = useLearn();
  const word = entry.data?.word ?? "…";
  return (
    <tr data-tour="deck-row" className="border-b border-rule">
      <td className="py-2 pr-3">
        <Link href={`/vocabulary/${card.id}`} className={card.suspended ? "text-ink-muted line-through" : "font-bold hover:text-primary-ink"}>
          {word}
        </Link>
        {card.suspended ? <span className="ml-2 text-xs text-ink-muted">Paused</span> : null}
      </td>
      <td className="py-2 pr-3 tabular-nums">{card.suspended ? "—" : when(card.due)}</td>
      <td className="hidden py-2 pr-3 text-right tabular-nums sm:table-cell">{card.state.reps}</td>
      <td data-tour="deck-pause" className="py-2 text-right">
        {card.suspended ? (
          <Button size="sm" busy={learn.isPending} onClick={() => learn.mutate({ id: card.id })} aria-label={`Resume reviewing ${word}`}>
            Resume
          </Button>
        ) : (
          <Button size="sm" variant="quiet" busy={suspend.isPending} onClick={() => suspend.mutate(card.id)} aria-label={`Pause reviewing ${word}`}>
            Pause
          </Button>
        )}
      </td>
    </tr>
  );
}
