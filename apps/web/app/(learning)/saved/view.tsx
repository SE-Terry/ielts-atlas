"use client";
import type { Bookmark } from "@atlas/contracts";
import { messageOf } from "@/lib/api";
import { useBookmarks } from "@/lib/queries";
import { useBookmarkTitle } from "@/lib/titles";
import { useUrlState } from "@/lib/url";
import { SaveButton } from "@/components/bookmark";
import { FiledRow, markFor } from "@/components/shelf";
import { Empty, Failure, LinkButton, PageHeader, RowsSkeleton, Select, Skeleton } from "@/components/ui";

const kinds: Record<string, string> = {
  writing: "Writing questions",
  speaking: "Speaking prompts",
  topic: "Speaking topics",
  papers: "Reading papers",
  reading: "Reading passages",
  listening: "Listening exercises",
  vocabulary: "Words",
  assessment: "Assessment resources",
  supplement: "Guides",
  phrases: "Phrases",
};

export function Saved() {
  const { values, set } = useUrlState(["kind"] as const);
  const all = useBookmarks();
  const list = (all.data ?? []).filter((b) => b.active && (!values.kind || b.kind === values.kind));
  const present = [...new Set((all.data ?? []).filter((b) => b.active).map((b) => b.kind))];
  return (
    <>
      <PageHeader
        title="Saved"
        lede="Questions, materials and words you saved for later."
        actions={
          present.length > 1 ? (
            <div className="w-56">
              <label htmlFor="kind" className="sr-only">
                Show
              </label>
              <Select id="kind" value={values.kind} onChange={(e) => set({ kind: e.target.value })}>
                <option value="">Everything</option>
                {present.map((k) => (
                  <option key={k} value={k}>
                    {kinds[k] ?? k}
                  </option>
                ))}
              </Select>
            </div>
          ) : null
        }
      />
      {all.isPending ? (
        <RowsSkeleton label="Loading saved items" />
      ) : all.error ? (
        <Failure message={messageOf(all.error)} retry={() => all.refetch()} />
      ) : list.length === 0 ? (
        <Empty title="Nothing saved yet" action={<LinkButton href="/writing">Browse Writing</LinkButton>}>
          Use the Save button on any question, passage, resource or word to keep it here.
        </Empty>
      ) : (
        <ul className="divide-y divide-rule rounded-2xl border border-rule bg-surface px-4 shadow-1 sm:px-5">
          {list.map((b) => (
            <SavedRow key={b.id} bookmark={b} />
          ))}
        </ul>
      )}
    </>
  );
}

function SavedRow({ bookmark }: { bookmark: Bookmark }) {
  const t = useBookmarkTitle(bookmark.id, bookmark.kind);
  return (
    <FiledRow
      mark={markFor(t.data?.mark ?? bookmark.kind)}
      href={t.data?.href}
      title={t.data?.title ?? (t.isError ? "No longer in the catalogue" : <Skeleton className="h-5 w-64" />)}
      detail={`${t.data?.detail ?? kinds[bookmark.kind] ?? bookmark.kind} · saved ${new Date(bookmark.created).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`}
      action={<SaveButton id={bookmark.id} label={t.data?.title ?? "this item"} compact saved />}
    />
  );
}
