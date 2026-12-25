"use client";
import { useState } from "react";
import { messageOf } from "@/lib/api";
import { useResource } from "@/lib/queries";
import { resourceName } from "@/lib/titles";
import { SaveButton } from "@/components/bookmark";
import { PagesViewer } from "@/components/pages-viewer";
import { Failure, PageHeader, Segmented, Skeleton } from "@/components/ui";

export function Detail({ id }: { id: string }) {
  const r = useResource(id);
  const [view, setView] = useState<"pages" | "text">("pages");
  if (r.isPending) return <Skeleton className="h-96" />;
  if (r.error) return <Failure page message={messageOf(r.error)} retry={() => r.refetch()} />;
  const name = resourceName(r.data.topic);
  return (
    <>
      <PageHeader back={{ href: "/library", label: "Library" }} title={name} lede={r.data.version ?? undefined} actions={<SaveButton id={r.data.id} label={name} />} />
      {r.data.body ? (
        <div data-tour="library-view" className="mb-4">
          <Segmented name="view" legend="View" hideLegend value={view} options={[["pages", "Original document"], ["text", "Extracted text"]]} onChange={setView} />
        </div>
      ) : null}
      <div data-tour="library-pages" className="max-w-4xl">
        {view === "pages" || !r.data.body ? <PagesViewer asset={r.data.asset} label={name} /> : <pre className="source-text">{r.data.body}</pre>}
      </div>
    </>
  );
}
