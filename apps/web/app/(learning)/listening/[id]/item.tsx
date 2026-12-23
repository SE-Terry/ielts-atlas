"use client";
import type { PracticeSection, Section } from "@atlas/contracts";
import { ApiError, messageOf } from "@/lib/api";
import { useExercise, useExercises } from "@/lib/queries";
import { recordingName } from "@/lib/titles";
import { SaveButton } from "@/components/bookmark";
import { Outline } from "@/components/catalog/outline";
import { StartButton } from "@/components/catalog/start";
import { Empty, Failure, LinkButton, Notice, PageHeader, Skeleton } from "@/components/ui";

/** A whole test takes 40 minutes for 40 questions; a single part gets its share, and never less than ten. */
const minutes = (s: PracticeSection) => Math.max(10, s.groups.reduce((n, g) => n + g.items.length, 0));

export function ListeningItem({ id }: { id: string }) {
  const q = useExercise(id);
  const all = useExercises().data ?? [];
  const listed = all.find((x) => x.id === id);
  if (q.isPending) return <Skeleton className="h-64" />;
  if (q.error)
    return q.error instanceof ApiError && q.error.status === 404 ? (
      <Empty page title="Exercise not found" action={<LinkButton href="/listening">Back to Listening</LinkButton>} />
    ) : (
      <Failure page message={messageOf(q.error)} retry={() => q.refetch()} />
    );
  const s = q.data;
  return (
    <>
      <PageHeader
        back={{ href: "/listening", label: "Listening" }}
        title={recordingName(listed ?? s, all.indexOf(listed as Section) + 1)}
        lede={`Questions ${s.groups[0]?.first ?? "?"}–${s.groups.at(-1)?.last ?? "?"}${s.has_transcript ? " · transcript after submitting" : ""}`}
        actions={
          <>
            <SaveButton id={s.id} label="this exercise" />
            {s.ready && s.audio ? <StartButton body={{ skill: "listening", selection: [{ id: s.id }] }} testMinutes={s.source.startsWith("cambridge-") ? undefined : minutes(s)} /> : null}
          </>
        }
      />
      {!s.ready ? (
        <div className="mb-6">
          <Notice tone="warn">Some answer keys for this exercise could not be verified, so it is not offered for practice.</Notice>
        </div>
      ) : null}
      <Outline section={s} />
    </>
  );
}
