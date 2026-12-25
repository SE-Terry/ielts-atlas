"use client";
import Link from "next/link";
import { messageOf } from "@/lib/api";
import { useScript } from "@/lib/queries";
import { PagesViewer } from "@/components/pages-viewer";
import { Failure, Notice, PageHeader, SectionTitle, Skeleton, Tag } from "@/components/ui";

export function Detail({ id }: { id: string }) {
  const s = useScript(id);
  if (s.isPending) return <Skeleton className="h-96" />;
  if (s.error) return <Failure page message={messageOf(s.error)} retry={() => s.refetch()} />;
  const d = s.data;
  const criteria = Object.entries(d.criteria_scores ?? {});
  return (
    <>
      <PageHeader
        back={{ href: "/library?tab=samples", label: "Sample scripts" }}
        title="Sample script"
        lede={
          <span className="flex flex-wrap items-center gap-2">
            {d.score != null ? <Tag tone="accent">Examiner band {d.score}</Tag> : <Tag>Unbanded</Tag>}
            {d.words ? <span className="tabular-nums">{d.words} words</span> : null}
            {d.question_id ? (
              <Link href={`/writing/${d.question_id}`} className="tap text-primary-ink underline underline-offset-4">
                Open the question
              </Link>
            ) : null}
          </span>
        }
      />
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(16rem,2fr)]">
        <section aria-labelledby="answer" data-tour="script-answer">
          <SectionTitle id="answer">Candidate answer</SectionTitle>
          {d.answer ? (
            <div className="whitespace-pre-wrap rounded-md border border-rule bg-surface px-5 py-4 font-serif text-[1.0625rem] leading-relaxed">{d.answer}</div>
          ) : (
            <Notice>The answer is only available as the original page images.</Notice>
          )}
        </section>
        <aside className="space-y-8">
          {criteria.length ? (
            <section aria-labelledby="criteria">
              <SectionTitle id="criteria">Band by criterion</SectionTitle>
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
                {criteria.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt>{k}</dt>
                    <dd className="text-right font-bold tabular-nums">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}
          {d.comments ? (
            <section aria-labelledby="comments" data-tour="script-comments">
              <SectionTitle id="comments">Examiner comments</SectionTitle>
              <p className="whitespace-pre-line text-sm leading-relaxed">{d.comments}</p>
            </section>
          ) : null}
        </aside>
      </div>
      <section aria-labelledby="original" data-tour="script-pages" className="mt-10 max-w-4xl">
        <SectionTitle id="original">Original pages</SectionTitle>
        <PagesViewer asset={d.asset} from={d.page} to={d.end_page} label="Sample script" />
      </section>
    </>
  );
}
