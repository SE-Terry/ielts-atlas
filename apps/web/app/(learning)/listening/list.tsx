"use client";
import { messageOf } from "@/lib/api";
import { useExercises } from "@/lib/queries";
import { SaveButton, useSaved } from "@/components/bookmark";
import { FiledRow } from "@/components/shelf";
import { Empty, Failure, Notice, PageHeader, RowsSkeleton, Tag } from "@/components/ui";

export function ListeningList() {
  const list = useExercises();
  const saved = useSaved();
  return (
    <>
      <PageHeader
        title="Listening"
        lede="Single recordings with their question pages and answer keys. You can replay and seek freely; the transcript opens after you submit."
      />
      <div className="mb-6">
        <Notice>This import has no complete four-part Listening test, so each exercise is practised on its own.</Notice>
      </div>
      {list.error ? (
        <Failure message={messageOf(list.error)} retry={() => list.refetch()} />
      ) : !list.data ? (
        <RowsSkeleton label="Loading listening exercises" />
      ) : list.data.length === 0 ? (
        <Empty title="No listening exercises in this import" />
      ) : (
        <ul className="divide-y divide-rule rounded-2xl border border-rule bg-surface px-4 shadow-1 sm:px-5">
          {list.data.map((s, i) => (
            <FiledRow
              key={s.id}
              mark={`L${i + 1}`}
              href={`/listening/${s.id}`}
              title={`Listening exercise ${i + 1}`}
              detail={`Question pages ${s.page}–${s.end_page}${s.has_transcript ? " · transcript after submitting" : ""}`}
              state={s.ready ? null : <Tag tone="warn">Reference only</Tag>}
              action={<SaveButton id={s.id} label={`listening exercise ${i + 1}`} compact saved={saved.has(s.id)} />}
            />
          ))}
        </ul>
      )}
    </>
  );
}
