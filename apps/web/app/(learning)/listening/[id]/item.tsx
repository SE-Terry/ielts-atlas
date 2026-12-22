"use client";
import { ApiError, messageOf } from "@/lib/api";
import { useExercise } from "@/lib/queries";
import { SaveButton } from "@/components/bookmark";
import { Outline } from "@/components/catalog/outline";
import { StartButton } from "@/components/catalog/start";
import { Empty, Failure, LinkButton, Notice, PageHeader, Skeleton } from "@/components/ui";

export function ListeningItem({ id }: { id: string }) {
  const q = useExercise(id);
  if (q.isPending) return <Skeleton className="h-64" />;
  if (q.error)
    return q.error instanceof ApiError && q.error.status === 404 ? (
      <Empty title="Exercise not found" action={<LinkButton href="/listening">Back to Listening</LinkButton>} />
    ) : (
      <Failure message={messageOf(q.error)} retry={() => q.refetch()} />
    );
  const s = q.data;
  return (
    <>
      <PageHeader
        back={{ href: "/listening", label: "Listening" }}
        title={s.source==="cambridge-19"?`Cambridge 19 · Test 1 · Part ${s.id.slice(-1)}`:s.source==="cambridge-21"?`Cambridge 21 · Listening ${s.id.slice(-1)}`:"Listening exercise"}
        lede={`Questions ${s.groups[0]?.first ?? "?"}–${s.groups.at(-1)?.last ?? "?"}${s.has_transcript ? " · transcript after submitting" : ""}`}
        actions={
          <>
            <SaveButton id={s.id} label="this exercise" />
            {s.ready && s.audio ? <StartButton body={{ skill: "listening", selection: [{ id: s.id }] }} testMinutes={s.source.startsWith("cambridge-")?undefined:40} /> : null}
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
