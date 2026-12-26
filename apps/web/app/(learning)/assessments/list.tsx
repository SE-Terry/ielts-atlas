"use client";
import { messageOf } from "@/lib/api";
import { useFeedback } from "@/lib/exams";
import { isOpenAssessment } from "@/lib/queries";
import type { AssessmentSummary } from "@atlas/contracts";
import { shorten } from "@/lib/titles";
import { FiledRow, markFor } from "@/components/shelf";
import { Empty, Failure, LinkButton, PageHeader, RowsSkeleton, Tag } from "@/components/ui";

const STATUS: Record<string, { label: string; tone: "plain" | "ready" | "warn" | "accent" | "wrong" }> = {
  queued: { label: "Queued", tone: "plain" },
  preparing: { label: "Preparing", tone: "plain" },
  evaluating: { label: "Being reviewed", tone: "accent" },
  reconciling: { label: "Cross-reviewing", tone: "accent" },
  finalizing: { label: "Consolidating", tone: "accent" },
  retry_scheduled: { label: "Retrying", tone: "warn" },
  completed: { label: "Ready", tone: "ready" },
  completed_with_uncertainty: { label: "Ready, with disagreements", tone: "ready" },
  partially_completed: { label: "One reviewer only", tone: "warn" },
  failed: { label: "Could not finish", tone: "wrong" },
  cancelled: { label: "Cancelled", tone: "plain" },
};

/** A Writing report without a band was never put together: its reviews are there, each on its own. */
export const statusOf = (a: Pick<AssessmentSummary, "status" | "skill" | "estimatedTaskBand">) =>
  a.status === "partially_completed" && a.skill === "writing" && a.estimatedTaskBand === null
    ? { label: "Reviews not combined", tone: "warn" as const }
    : (STATUS[a.status] ?? { label: a.status, tone: "plain" as const });

export function AssessmentList() {
  const list = useFeedback();
  return (
    <>
      <PageHeader
        title="Assessments"
        lede="AI feedback on your Writing and Speaking: estimated bands, corrections and next steps. Estimates are for practice, not official scores."
      />
      {list.isPending ? (
        <RowsSkeleton label="Loading assessments" />
      ) : list.error ? (
        <Failure message={messageOf(list.error)} retry={() => list.refetch()} />
      ) : list.data.sent.length + list.data.waiting.length === 0 ? (
        <Empty title="No assessments yet" action={<LinkButton href="/writing">Practise Writing</LinkButton>}>
          Submit a Writing or Speaking practice, then choose “Get AI feedback” on its review page.
        </Empty>
      ) : (
        <ul className="divide-y divide-rule rounded-2xl border border-rule bg-surface px-4 shadow-1 sm:px-5">
          {list.data.waiting.map((w) => (
            <FiledRow
              key={w.session + w.area}
              mark={markFor(w.area)}
              href={`/exams/${w.exam}`}
              title={shorten((w.question ?? w.title).split("\n")[0], 110)}
              detail={`${w.area} · ${w.title} · sent automatically`}
              state={<Tag>Waiting to be sent</Tag>}
            />
          ))}
          {list.data.sent.map((a) => {
            const s = statusOf(a);
            return (
              <FiledRow
                key={a.id}
                mark={markFor(a.area)}
                href={`/assessments/${a.id}`}
                title={shorten(a.question.split("\n")[0], 110)}
                detail={`${a.area} · ${new Date(a.created).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} · ${a.mode === "dual" ? "two AI reviewers" : "local AI reviewer"}`}
                state={
                  <span className="flex flex-wrap items-center justify-end gap-2">
                    {a.estimatedTaskBand !== null ? <span className=" text-lg font-extrabold tracking-tight tabular-nums">{a.estimatedTaskBand.toFixed(1)}</span> : null}
                    <Tag tone={s.tone}>{isOpenAssessment(a.status) ? `${s.label}…` : s.label}</Tag>
                  </span>
                }
              />
            );
          })}
        </ul>
      )}
    </>
  );
}
