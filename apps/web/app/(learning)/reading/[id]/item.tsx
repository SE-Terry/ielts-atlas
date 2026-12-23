"use client";
import * as c from "@atlas/contracts";
import { useQuery } from "@tanstack/react-query";
import { ApiError, api, messageOf } from "@/lib/api";
import { inOrder } from "@/lib/practice";
import { paperName } from "@/lib/titles";
import { SaveButton } from "@/components/bookmark";
import { Outline } from "@/components/catalog/outline";
import { StartButton } from "@/components/catalog/start";
import { Empty, Failure, LinkButton, Notice, PageHeader, Skeleton } from "@/components/ui";

/** A reading id names either a full paper or one passage. */
export function ReadingItem({ id }: { id: string }) {
  const item = useQuery({
    queryKey: ["reading-item", id],
    retry: false,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const papers = await api<c.Paper[]>("reading/tests?limit=100", { schema: c.paper.array() });
      if (papers.some((p) => p.id === id))
        return { kind: "paper" as const, paper: await api<c.PaperDetail>(`reading/tests/${id}`, { schema: c.paperDetail }) };
      return { kind: "passage" as const, section: await api<c.PracticeSection>(`reading/passages/${id}`, { schema: c.sectionDetail }) };
    },
  });
  if (item.isPending) return <Skeleton className="h-64" />;
  if (item.error)
    return item.error instanceof ApiError && item.error.status === 404 ? (
      <Empty page title="Reading material not found" action={<LinkButton href="/reading">Back to Reading</LinkButton>} />
    ) : (
      <Failure page message={messageOf(item.error)} retry={() => item.refetch()} />
    );
  if (item.data.kind === "paper") {
    const p = item.data.paper;
    const positions = p.sections.reduce((n, s) => n + s.groups.reduce((m, g) => m + g.items.length, 0), 0);
    return (
      <>
        <PageHeader
          back={{ href: "/reading", label: "Reading" }}
          title={paperName(p)}
          lede={`${p.sections.length} passages · ${positions} questions · 60 minutes suggested`}
          actions={
            <>
              <SaveButton id={p.id} label="this paper" />
              {p.complete ? <StartButton body={{ skill: "reading", selection: [{ id: p.id }] }} label="Start full paper" testMinutes={60} /> : null}
            </>
          }
        />
        {!p.complete ? <Notice tone="warn">This paper is incomplete in the source and is not offered as a full test.</Notice> : null}
        <div className="space-y-8">
          {inOrder(p.sections).map((s, i) => (
            <Outline key={s.id} section={s} title={`Passage ${i + 1}`} start={s.ready ? <StartButton body={{ skill: "reading", selection: [{ id: s.id }] }} label="Practise this passage" variant="secondary" /> : null} />
          ))}
        </div>
      </>
    );
  }
  const s = item.data.section;
  return (
    <>
      <PageHeader
        back={{ href: "/reading", label: "Reading" }}
        title={`${s.area} passage`}
        lede={`Questions ${s.groups[0]?.first ?? "?"}–${s.groups.at(-1)?.last ?? "?"} · 20 minutes suggested`}
        actions={
          <>
            <SaveButton id={s.id} label="this passage" />
            {s.ready ? <StartButton body={{ skill: "reading", selection: [{ id: s.id }] }} testMinutes={20} /> : null}
          </>
        }
      />
      {!s.ready ? (
        <div className="mb-6">
          <Notice tone="warn">Some answer keys for this passage could not be verified, so it is not offered for practice.</Notice>
        </div>
      ) : null}
      <Outline section={s} />
    </>
  );
}
