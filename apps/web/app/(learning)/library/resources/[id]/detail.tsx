"use client";
import { useState } from "react";
import { messageOf } from "@/lib/api";
import { useResource } from "@/lib/queries";
import { resourceName } from "@/lib/titles";
import { SaveButton } from "@/components/bookmark";
import { PagesViewer } from "@/components/pages-viewer";
import { Failure, PageHeader, Skeleton, cx } from "@/components/ui";

export function Detail({ id }: { id: string }) {
  const r = useResource(id);
  const [view, setView] = useState<"pages" | "text">("pages");
  if (r.isPending) return <Skeleton className="h-96" />;
  if (r.error) return <Failure message={messageOf(r.error)} retry={() => r.refetch()} />;
  const name = resourceName(r.data.topic);
  return (
    <>
      <PageHeader back={{ href: "/library", label: "Library" }} title={name} lede={r.data.version ?? undefined} actions={<SaveButton id={r.data.id} label={name} />} />
      {r.data.body ? (
        <fieldset className="mb-4 inline-flex rounded-md border border-rule-strong/60 bg-surface p-0.5 text-sm">
        <legend className="sr-only">View</legend>
          {(["pages", "text"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cx("min-h-9 pointer-coarse:min-h-11 rounded-[5px] px-3 font-bold", view === v ? "bg-shell text-on-shell dark:bg-primary dark:text-on-primary" : "text-ink-muted")}
            >
              {v === "pages" ? "Original document" : "Extracted text"}
            </button>
          ))}
        </fieldset>
      ) : null}
      <div className="max-w-4xl">
        {view === "pages" || !r.data.body ? <PagesViewer asset={r.data.asset} label={name} /> : <pre className="source-text">{r.data.body}</pre>}
      </div>
    </>
  );
}
