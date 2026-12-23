"use client";
import { ApiError, messageOf } from "@/lib/api";
import { useQuestion, useSamples } from "@/lib/queries";
import { promptHeadline } from "@/lib/titles";
import { SaveButton } from "@/components/bookmark";
import { StartButton } from "@/components/catalog/start";
import { PromptText, TaskPrompt, tidy } from "@/components/practice/writing";
import { SampleLink } from "@/components/practice/review";
import { ShelfMark, markFor } from "@/components/shelf";
import { Empty, Failure, LinkButton, Notice, PageHeader, SectionTitle, Skeleton, Tag } from "@/components/ui";
import Link from "next/link";

export function WritingQuestion({ id }: { id: string }) {
  const q = useQuestion("writing", id);
  const samples = useSamples(id, !!q.data?.samples);
  if (q.isPending)
    return (
      <div role="status" aria-label="Loading question" className="space-y-4">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-64" />
      </div>
    );
  if (q.error)
    return q.error instanceof ApiError && q.error.status === 404 ? (
      <Empty page title="Question not found" action={<LinkButton href="/writing">Back to Writing</LinkButton>}>
        It may have been removed in a newer import.
      </Empty>
    ) : (
      <Failure page message={messageOf(q.error)} retry={() => q.refetch()} />
    );
  const p = q.data;
  const minutes = p.part === 1 ? 20 : 40;
  const words = p.part === 1 ? 150 : 250;
  return (
    <>
      <PageHeader
        back={{ href: "/writing", label: "Writing" }}
        title={promptHeadline(p, 64)}
        lede={
          <span className="flex flex-wrap items-center gap-2">
            <ShelfMark mark={markFor(p.area)} />
            {p.area}
            {p.ready ? null : <Tag tone="warn">Reference only</Tag>}
          </span>
        }
        actions={
          <>
            <SaveButton id={p.id} label="this question" />
            {p.ready ? <StartButton body={{ skill: "writing", selection: [{ id: p.id }] }} testMinutes={/Task 1/.test(p.area) ? 20 : 40} /> : null}
          </>
        }
      />
      {!p.ready ? (
        <div className="mb-6">
          <Notice tone="warn" title="Not offered for practice">
            The text or visual of this task could not be verified from its source, so it is shown for reference only. It
            may be incomplete.
          </Notice>
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(16rem,1.2fr)]">
        <article aria-label="Task">
          <div className="rounded-md border border-rule bg-surface px-5 py-5 sm:px-7">
            {p.cue ? <PromptText text={p.cue} className="mb-4" /> : null}
            <TaskPrompt body={p.body} asset={p.asset} page={p.page} label={p.area} priority />
            <p className="mt-5 border-t border-rule pt-3 text-sm text-ink-muted tabular-nums">
              Suggested time {minutes} minutes · at least {words} words
            </p>
          </div>
        </article>
        <aside className="space-y-8">
          <section aria-labelledby="facts">
            <SectionTitle id="facts">About this question</SectionTitle>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              {p.types.length ? (
                <>
                  <dt className="text-ink-muted">Type</dt>
                  <dd>{p.types.join(", ")}</dd>
                </>
              ) : null}
              {p.themes.length ? (
                <>
                  <dt className="text-ink-muted">Themes</dt>
                  <dd className="flex flex-wrap gap-1">
                    {p.themes.map((t) => (
                      <Link key={t} href={`/writing?theme=${encodeURIComponent(t)}`} className="tap text-primary-ink underline underline-offset-4">
                        {t}
                      </Link>
                    ))}
                  </dd>
                </>
              ) : null}
              {p.visual ? (
                <>
                  <dt className="text-ink-muted">Visual</dt>
                  <dd>{p.visual}</dd>
                </>
              ) : null}
              {p.reported ? (
                <>
                  <dt className="text-ink-muted">Reported</dt>
                  <dd>{tidy(p.reported)}</dd>
                </>
              ) : null}
              <dt className="text-ink-muted">Sources</dt>
              <dd className="tabular-nums">{p.references.length} {p.references.length === 1 ? "record" : "records"}</dd>
            </dl>
          </section>
          <section aria-labelledby="samples">
            <SectionTitle id="samples">Examiner-marked samples</SectionTitle>
            {!p.samples ? (
              <p className="text-sm text-ink-muted">No sample answer is linked to this question.</p>
            ) : samples.isPending ? (
              <Skeleton className="h-20" />
            ) : samples.data?.length ? (
              <>
                <p className="mb-2 text-sm text-ink-muted">Read them after you write your own answer.</p>
                <ul className="space-y-2">
                  {samples.data.map((s) => (
                    <SampleLink key={s.id} script={s} />
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-sm text-ink-muted">The linked samples could not be loaded.</p>
            )}
          </section>
          {p.assessment.length ? (
            <section aria-labelledby="assess">
              <SectionTitle id="assess">How it is assessed</SectionTitle>
              <Link href="/library?tab=assessment" className="tap text-sm text-primary-ink underline underline-offset-4">
                Band descriptors and assessment criteria
              </Link>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
