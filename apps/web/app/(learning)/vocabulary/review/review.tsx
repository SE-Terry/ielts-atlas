"use client";
import type { Card } from "@atlas/contracts";
import { useEffect, useRef, useState } from "react";
import { ApiError, messageOf } from "@/lib/api";
import { useDue, useEntry, useEntrySenses, useReview, useSense } from "@/lib/queries";
import { VocabNav } from "@/components/vocab-nav";
import { WordBlock } from "@/components/words/block";
import { OwnMeaning } from "@/components/words/own";
import { Button, Empty, Failure, LinkButton, PageHeader, Skeleton, cx } from "@/components/ui";
import { Sense } from "../[id]/entry";

const grades = [
  { grade: 1, label: "Again", hint: "Forgot it" },
  { grade: 2, label: "Hard", hint: "Recalled with effort" },
  { grade: 3, label: "Good", hint: "Recalled" },
  { grade: 4, label: "Easy", hint: "Instant" },
] as const;

export function Review() {
  const due = useDue();
  // Freeze the queue when the session starts, so grading does not reshuffle it.
  const [queue, setQueue] = useState<Card[] | null>(null);
  const [index, setIndex] = useState(0);
  const [tally, setTally] = useState<number[]>([0, 0, 0, 0]);
  useEffect(() => {
    if (due.data && queue === null) setQueue(due.data);
  }, [due.data, queue]);

  const header = (
    <>
      <PageHeader title="Vocabulary" lede="Recall the meaning, then rate how well you knew it. Words you know well come back later, the others sooner." />
      <VocabNav />
    </>
  );
  if (due.error)
    return (
      <>
        {header}
        <Failure message={messageOf(due.error)} retry={() => due.refetch()} />
      </>
    );
  if (!queue)
    return (
      <>
        {header}
        <Skeleton className="mx-auto h-80 max-w-xl" />
      </>
    );
  const reviewed = tally.reduce((a, b) => a + b, 0);
  if (index >= queue.length)
    return (
      <>
        {header}
        {reviewed === 0 ? (
          <Empty title="Nothing is due" icon="info" action={<LinkButton href="/vocabulary">Find words to add</LinkButton>}>
            Words in your deck come back when they are due. Add new words from the explorer.
          </Empty>
        ) : (
          <section aria-labelledby="done" className="mx-auto max-w-xl rounded-lg border border-rule bg-surface p-6">
            <h2 id="done" className=" text-2xl font-extrabold tracking-tight">
              Review finished
            </h2>
            <p className="mt-1 text-ink-muted tabular-nums">
              {reviewed} {reviewed === 1 ? "word" : "words"} reviewed.
            </p>
            <dl className="mt-4 grid grid-cols-4 gap-2 text-center">
              {grades.map((g, i) => (
                <div key={g.grade} className="rounded-md bg-surface-sunk py-2">
                  <dt className="text-xs text-ink-muted">{g.label}</dt>
                  <dd className="text-xl font-bold tabular-nums">{tally[i]}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  setQueue(null);
                  setIndex(0);
                  setTally([0, 0, 0, 0]);
                  due.refetch();
                }}
              >
                Check for more
              </Button>
              <LinkButton href="/" variant="quiet">
                Back to Overview
              </LinkButton>
            </div>
          </section>
        )}
      </>
    );
  const card = queue[index];
  return (
    <>
      {header}
      <p className="mb-3 text-center text-sm text-ink-muted tabular-nums" aria-live="polite">
        Word {index + 1} of {queue.length}
      </p>
      <Flashcard
        key={card.id}
        card={card}
        onDone={(grade) => {
          if (grade) setTally((t) => t.map((n, i) => (i === grade - 1 ? n + 1 : n)));
          setIndex((i) => i + 1);
        }}
      />
    </>
  );
}

function Flashcard({ card, onDone }: { card: Card; onDone: (grade: number | null) => void }) {
  const { own } = card;
  const entry = useEntry(own ? undefined : card.id);
  const [shown, setShown] = useState(false);
  const review = useReview();
  const reveal = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => reveal.current?.focus(), []);
  useEffect(() => {
    if (shown) first.current?.focus();
  }, [shown]);

  function grade(g: 1 | 2 | 3 | 4) {
    if (review.isPending) return;
    review.mutate(
      { id: card.id, grade: g, expectedReviews: card.state.reps },
      {
        onSuccess: () => onDone(g),
        // Graded elsewhere (another tab or device): skip rather than double-count.
        onError: (e) => {
          if (e instanceof ApiError && (e.status === 409 || e.status === 404)) onDone(null);
        },
      },
    );
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!shown && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        setShown(true);
      } else if (shown && ["1", "2", "3", "4"].includes(e.key)) {
        e.preventDefault();
        grade(Number(e.key) as 1 | 2 | 3 | 4);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  return (
    <section aria-label="Flashcard" data-tour="flashcard" className="mx-auto max-w-xl" data-no-look-up={shown ? undefined : ""}>
      <div className="rounded-lg border border-rule-strong/60 bg-surface shadow-[0_2px_6px_rgb(0_0_0/0.06)]">
        <div className="flex min-h-44 flex-col items-center justify-center gap-1 border-b border-dashed border-rule px-6 py-8 text-center">
          {own ? (
            <>
              <p className="max-w-full text-4xl font-extrabold tracking-tight break-words">{own.word}</p>
              <p className="text-ink-muted">Your own word</p>
            </>
          ) : entry.data ? (
            <>
              <p className=" text-4xl font-extrabold tracking-tight">{entry.data.word}</p>
              <p className="text-ink-muted">
                {[entry.data.part_of_speech, entry.data.guideword?.toLowerCase(), entry.data.level].filter(Boolean).join(" · ")}
              </p>
            </>
          ) : entry.error ? (
            <p className="text-wrong">{messageOf(entry.error)}</p>
          ) : (
            <Skeleton className="h-10 w-40" />
          )}
        </div>
        <div className={cx("px-5 py-5", !shown && "flex justify-center")}>
          {shown && own ? (
            <>
              <OwnMeaning own={own} className="mb-4" />
              <WordBlock query={{ text: own.word }} title={false} />
            </>
          ) : shown ? (
            <>
              <WordBlock query={{ entry: card.id }} className="mb-4" />
              <Answer card={card} />
            </>
          ) : (
            <Button data-tour="flash-reveal" ref={reveal} variant="primary" onClick={() => setShown(true)} className="min-w-48">
              Show meaning
              <kbd className="ml-1 rounded-sm border border-white/40 px-1 text-xs font-normal">Space</kbd>
            </Button>
          )}
        </div>
      </div>
      {shown ? (
        <fieldset className="mt-4">
          <legend className="mb-2 text-sm font-bold">How well did you recall it?</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {grades.map((g, i) => (
              <button
                key={g.grade}
                ref={i === 2 ? first : undefined}
                type="button"
                disabled={review.isPending}
                onClick={() => grade(g.grade)}
                className={cx(
                  "flex min-h-16 flex-col items-center justify-center rounded-md border px-2 py-2 transition-colors duration-150 disabled:opacity-60",
                  g.grade === 1 ? "border-wrong/50 hover:bg-wrong-tint" : "border-rule-strong/60 hover:border-primary hover:bg-primary-tint",
                  "bg-surface",
                )}
              >
                <span className="font-bold">
                  <kbd className="mr-1.5 text-xs font-normal text-ink-muted">{g.grade}</kbd>
                  {g.label}
                </span>
                <span className="text-xs text-ink-muted">{g.hint}</span>
              </button>
            ))}
          </div>
          {review.error && !(review.error instanceof ApiError && review.error.status === 409) ? (
            <p role="alert" className="mt-2 text-sm text-wrong">
              {messageOf(review.error)} Your rating was not saved; try again.
            </p>
          ) : null}
        </fieldset>
      ) : null}
    </section>
  );
}

function Answer({ card }: { card: Card }) {
  const chosen = useSense(card.sense ?? "");
  const senses = useEntrySenses(card.sense ? undefined : card.id);
  if (card.sense) {
    if (chosen.isPending) return <Skeleton className="h-20" />;
    return chosen.data ? <ul><Sense sense={chosen.data} /></ul> : <p className="text-ink-muted">The saved meaning could not be loaded.</p>;
  }
  if (senses.isPending) return <Skeleton className="h-20" />;
  const list = senses.data ?? [];
  const best = list.filter((s) => s.confirmed);
  const show = best.length ? best : list.slice(0, 2);
  return show.length ? (
    <ul className="space-y-3">
      {show.map((s) => (
        <Sense key={s.id} sense={s} />
      ))}
    </ul>
  ) : (
    <p className="text-ink-muted">No dictionary meaning is linked to this word. Rate how well you knew it from your own understanding.</p>
  );
}
