"use client";
import { ApiError, messageOf } from "@/lib/api";
import { useQuestion } from "@/lib/queries";
import { promptHeadline } from "@/lib/titles";
import { SaveButton } from "@/components/bookmark";
import { StartButton } from "@/components/catalog/start";
import { cleanQuestion } from "@/components/practice/speaking";
import { PromptText, tidy } from "@/components/practice/writing";
import { ShelfMark, markFor } from "@/components/shelf";
import { Empty, Failure, LinkButton, Notice, PageHeader, SectionTitle, Skeleton, Tag } from "@/components/ui";

export function SpeakingPrompt({ id }: { id: string }) {
  const q = useQuestion("speaking", id);
  if (q.isPending)
    return (
      <div role="status" aria-label="Loading prompt" className="space-y-4">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-64" />
      </div>
    );
  if (q.error)
    return q.error instanceof ApiError && q.error.status === 404 ? (
      <Empty page title="Prompt not found" action={<LinkButton href="/speaking">Back to Speaking</LinkButton>} />
    ) : (
      <Failure page message={messageOf(q.error)} retry={() => q.refetch()} />
    );
  const p = q.data;
  const part2 = !!p.cue;
  return (
    <>
      <PageHeader
        back={{ href: "/speaking", label: "Speaking" }}
        title={p.topic || promptHeadline(p, 90)}
        lede={
          <span className="flex flex-wrap items-center gap-2">
            <ShelfMark mark={markFor(p.area)} />
            {p.area}
            {p.ready ? null : <Tag tone="warn">Reference only</Tag>}
          </span>
        }
        actions={
          <>
            <SaveButton id={p.id} label="this prompt" />
            {p.ready ? (
              <StartButton body={{ skill: "speaking", selection: [{ id: p.id }] }} label={part2 ? "Practise this cue card" : "Practise all questions"} />
            ) : null}
          </>
        }
      />
      {!p.ready ? (
        <div className="mb-6">
          <Notice tone="warn">This prompt could not be verified from its source and is shown for reference only.</Notice>
        </div>
      ) : null}
      {part2 ? (
        <section aria-label="Cue card" className="max-w-2xl rounded-2xl border border-speaking-ink/40 bg-surface-raised p-6 shadow-2">
          <PromptText text={p.cue ?? ""} className="text-lg" />
          <p className="mt-4 border-t border-rule pt-3 text-sm text-ink-muted">One minute to prepare, then speak for up to two minutes.</p>
        </section>
      ) : p.questions.length ? (
        <section aria-labelledby="qs">
          <SectionTitle id="qs" aside={`${p.questions.length} questions`}>
            Questions
          </SectionTitle>
          <ol className="divide-y divide-rule rounded-2xl border border-rule bg-surface px-4 shadow-1 sm:px-5">
            {p.questions.map((question, index) => (
              <li key={question} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-speaking-ink/50 text-speaking-ink text-sm font-bold tabular-nums dark:border-rule-strong">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 font-serif text-[1.0625rem]">{cleanQuestion(question)}</span>
                {p.ready ? (
                  <StartButton body={{ skill: "speaking", selection: [{ id: p.id, index }] }} label="Practise this one" variant="secondary" />
                ) : null}
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <div className="max-w-2xl whitespace-pre-line font-serif text-lg">{tidy(p.body)}</div>
      )}
    </>
  );
}
