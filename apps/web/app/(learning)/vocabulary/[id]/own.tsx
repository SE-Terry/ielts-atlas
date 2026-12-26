"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { messageOf } from "@/lib/api";
import { useChangeWord, useDeck, useDeleteWord, useLearn, useSuspend } from "@/lib/queries";
import { VocabNav } from "@/components/vocab-nav";
import { WordBlock } from "@/components/words/block";
import { OwnMeaning, OwnWordForm } from "@/components/words/own";
import { Button, Empty, Failure, LinkButton, PageHeader, Skeleton } from "@/components/ui";

/** The page of a word the learner added. The word itself is in their deck; nobody else has it. */
export function OwnEntry({ id }: { id: string }) {
  const deck = useDeck();
  const learn = useLearn();
  const suspend = useSuspend();
  const change = useChangeWord();
  const remove = useDeleteWord();
  const router = useRouter();
  const [now, setNow] = useState<"reads" | "edits" | "deletes">("reads");
  if (deck.isPending)
    return (
      <div role="status" aria-label="Loading word" className="space-y-4">
        <Skeleton className="h-10 w-1/3" />
        <Skeleton className="h-48" />
      </div>
    );
  if (deck.error) return <Failure page message={messageOf(deck.error)} retry={() => deck.refetch()} />;
  const card = deck.data.find((c) => c.id === id);
  const own = card?.own;
  if (!card || !own) return remove.isSuccess ? null : <Empty page title="Word not found" action={<LinkButton href="/vocabulary/deck">Back to your deck</LinkButton>} />;
  const { reps } = card.state;
  const error = learn.error ?? suspend.error ?? remove.error;
  return (
    <>
      <PageHeader
        back={{ href: "/vocabulary/deck", label: "Your deck" }}
        title={<span className="min-w-0 break-words">{own.word}</span>}
        lede="A word you added. Only you can see it."
        actions={
          <>
            <Button onClick={() => setNow("edits")} disabled={now === "edits"}>
              Edit
            </Button>
            {card.suspended ? (
              <Button variant="primary" busy={learn.isPending} onClick={() => learn.mutate({ id })}>
                Return to review deck
              </Button>
            ) : (
              <Button busy={suspend.isPending} onClick={() => suspend.mutate(id)}>
                Remove from review
              </Button>
            )}
            <Button variant="danger" onClick={() => setNow("deletes")} disabled={now === "deletes"}>
              Delete
            </Button>
          </>
        }
      />
      <VocabNav />
      {error ? (
        <p role="alert" className="mb-4 text-sm text-wrong">
          {messageOf(error)}
        </p>
      ) : null}
      {now === "deletes" ? (
        <section aria-label="Delete this word" className="mb-6 max-w-3xl rounded-lg border border-wrong/60 bg-wrong-tint px-4 py-4">
          <p className="font-bold break-words">Delete “{own.word}”?</p>
          <p className="mt-1 text-sm">
            {reps ? `Your ${reps === 1 ? "review" : `${reps} reviews`} of it will be deleted too. ` : ""}You cannot take this back.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="danger" busy={remove.isPending} onClick={() => remove.mutate(id, { onSuccess: () => router.push("/vocabulary/deck") })}>
              Delete word
            </Button>
            <Button autoFocus onClick={() => setNow("reads")}>
              Keep it
            </Button>
          </div>
        </section>
      ) : null}
      {now === "edits" ? (
        <section aria-label="Change this word" className="mb-6 max-w-xl rounded-lg border border-rule bg-surface px-4 py-4">
          <OwnWordForm
            start={own}
            save={{ run: (word) => change.mutate({ id, ...word }, { onSuccess: () => setNow("reads") }), busy: change.isPending, error: change.error }}
            onCancel={() => {
              change.reset();
              setNow("reads");
            }}
          />
        </section>
      ) : (
        <OwnMeaning own={own} className="mb-6 max-w-3xl" />
      )}
      <WordBlock key={own.word} query={{ text: own.word }} title={false} className="mb-6 max-w-3xl" />
      <p className="text-sm text-ink-muted tabular-nums">
        {card.suspended ? "Paused" : `Next review ${new Date(card.due).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`} · reviewed {reps} {reps === 1 ? "time" : "times"}
      </p>
    </>
  );
}
