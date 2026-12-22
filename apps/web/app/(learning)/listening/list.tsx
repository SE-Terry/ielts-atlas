"use client";
import { useState } from "react";
import { FormatFilter,formats } from "@/components/catalog/formats";
import { messageOf } from "@/lib/api";
import { useExercises } from "@/lib/queries";
import { SaveButton, useSaved } from "@/components/bookmark";
import { FiledRow } from "@/components/shelf";
import { Empty, Failure, Notice, PageHeader, RowsSkeleton, Tag } from "@/components/ui";

export function ListeningList() {
  const list = useExercises();
  const [format,setFormat]=useState("");
  const shown=(list.data??[]).filter(s=> !format || formats(s).includes(format));
  const saved = useSaved();
  return (
    <>
      <PageHeader
        title="Listening"
        lede="Practise with question pages and a recording. You can replay and seek freely; the transcript opens after you submit."
      />
      <div className="mb-6">
        {!list.data?.some(s=>s.positions===40) && list.data && <Notice>This import has no complete four-part Listening test, so each exercise is practised on its own.</Notice>}
        <FormatFilter sections={list.data??[]} value={format} set={setFormat}/>
      </div>
      {list.error ? (
        <Failure message={messageOf(list.error)} retry={() => list.refetch()} />
      ) : !list.data ? (
        <RowsSkeleton label="Loading listening exercises" />
      ) : !shown.length ? (
        <Empty title="No recordings match these filters" />
      ) : (
        <ul className="divide-y divide-rule rounded-2xl border border-rule bg-surface px-4 shadow-1 sm:px-5">
          {shown.map((s, i) => (
            <FiledRow
              key={s.id}
              mark={s.positions===40?"40":`L${i + 1}`}
              href={`/listening/${s.id}`}
              title={s.source==="cambridge-19"?`Cambridge 19 · Test 1 · Part ${s.id.slice(-1)}`:s.source==="cambridge-21"?`Cambridge 21 · Listening ${s.id.slice(-1)} · All four parts`:`Listening exercise ${(list.data??[]).indexOf(s)+1}`}
              detail={`${s.positions} answers · ${formats(s).join(" · ")} · Question pages ${s.page}–${s.end_page}${s.has_transcript ? " · transcript after submitting" : ""}`}
              state={s.ready ? null : <Tag tone="warn">Reference only</Tag>}
              action={<SaveButton id={s.id} label={`listening exercise ${i + 1}`} compact saved={saved.has(s.id)} />}
            />
          ))}
        </ul>
      )}
    </>
  );
}
