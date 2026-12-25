"use client";
import { messageOf } from "@/lib/api";
import { useSupplements } from "@/lib/queries";
import { SaveButton } from "@/components/bookmark";
import { PagesViewer } from "@/components/pages-viewer";
import { Empty, Failure, LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { docName } from "../../library";

export function Detail({ id }: { id: string }) {
  const list = useSupplements();
  if (list.isPending) return <Skeleton className="h-96" />;
  if (list.error) return <Failure page message={messageOf(list.error)} retry={() => list.refetch()} />;
  const d = list.data.find((x) => x.id === id);
  if (!d) return <Empty page title="Guide not found" action={<LinkButton href="/library?tab=documents">All guides</LinkButton>} />;
  const name = docName(d.filename);
  return (
    <>
      <PageHeader back={{ href: "/library?tab=documents", label: "Guides" }} title={name} lede={d.category} actions={<SaveButton id={d.id} label={name} />} />
      <div data-tour="library-pages" className="max-w-4xl">
        <PagesViewer asset={d.asset} label={name} />
      </div>
    </>
  );
}
