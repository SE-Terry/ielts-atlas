"use client";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, messageOf } from "@/lib/api";
import { geminiBack } from "@/lib/gemini";
import { isOpenAssessment, useAIPreferences, useAssessment, useAssessmentAction } from "@/lib/queries";
import { AssessmentProgress } from "@/components/ai/progress";
import { AssessmentReport, clockOf } from "@/components/ai/report";
import { AskTutor } from "@/components/companion/ask";
import { Button, Empty, Failure, LinkButton, Notice, PageHeader, Skeleton, Tag } from "@/components/ui";
import { STATUS } from "../list";

const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function AssessmentView({ id }: { id: string }) {
  const ok = valid.test(id);
  const a = useAssessment(ok ? id : "00000000-0000-0000-0000-000000000000");
  const action = useAssessmentAction();
  const pause = useAIPreferences().data?.geminiPause;
  const client = useQueryClient();
  const status = a.data?.status;
  useEffect(() => {
    if (status && !isOpenAssessment(status)) void client.invalidateQueries({queryKey:["notifications"]});
  }, [client, status]);
  if (!ok || (a.error instanceof ApiError && a.error.status === 404))
    return <Empty page title="Assessment not found" action={<LinkButton href="/assessments">All assessments</LinkButton>} />;
  if (a.isPending) return <Skeleton className="h-80" />;
  if (a.error || !a.data) return <Failure page message={messageOf(a.error)} retry={() => a.refetch()} />;
  const d = a.data;
  const open = isOpenAssessment(d.status);
  const s = STATUS[d.status] ?? { label: d.status, tone: "plain" as const };
  return (
    <>
      <PageHeader
        back={{ href: "/assessments", label: "Assessments" }}
        title={`${d.area} assessment`}
        lede={
          <span className="flex flex-wrap items-center gap-2">
            <Tag tone={s.tone}>{s.label}</Tag>
            <span>
              Submitted {new Date(d.created).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} ·{" "}
              {d.skill === "speaking"
                ? d.recordingSeconds
                  ? `${clockOf(d.recordingSeconds)} recording · `
                  : ""
                : `${d.words} words · `}
              {d.mode === "dual" ? (d.status === "partially_completed" ? "two AI reviewers requested" : "two independent AI reviewers") : d.mode === "cloud" ? "Google Gemini reviewer" : "local AI reviewer"}
            </span>
          </span>
        }
        actions={
          <>
            {["completed", "completed_with_uncertainty", "partially_completed"].includes(d.status) ? <AskTutor about={{ type: "assessment", id: d.id }} label="Ask about this feedback" /> : null}
            {d.retryable ? (
              <Button busy={action.isPending} onClick={() => action.mutate({ id: d.id, action: "retry" }, { onSuccess: () => a.refetch() })}>
                Retry unfinished reviews
              </Button>
            ) : null}
            {d.cancellable ? (
              <Button variant="quiet" busy={action.isPending} onClick={() => action.mutate({ id: d.id, action: "cancel" }, { onSuccess: () => a.refetch() })}>
                Cancel
              </Button>
            ) : null}
          </>
        }
      />
      {pause && d.retryable && d.runs.some((r) => r.provider === "gemini" && r.status === "skipped") ? (
        <div className="mb-4">
          <Notice>{geminiBack(pause)} Press &ldquo;Retry unfinished reviews&rdquo; after that to add its review.</Notice>
        </div>
      ) : null}
      {action.error ? (
        <p role="alert" className="mb-4 text-sm text-wrong">
          {messageOf(action.error)}
        </p>
      ) : null}
      {open ? (
        <AssessmentProgress assessment={d} />
      ) : d.status === "failed" ? (
        <div className="space-y-6">
          <Notice tone="warn" title="This assessment could not be completed">
            {d.runs.some((r) => r.role.startsWith("review:") && r.status === "completed")
              ? "Not every stage finished, so there is no complete result."
              : "Neither AI review finished."}{" "}
            Your answer is saved{d.retryable ? "; you can retry without resubmitting it" : ""}.
          </Notice>
          <AssessmentProgress assessment={d} />
        </div>
      ) : d.status === "cancelled" ? (
        <Notice>This assessment was cancelled. Reviews completed before cancelling are kept.</Notice>
      ) : (
        <AssessmentReport assessment={d} />
      )}
      <details className="mt-10 rounded-md border border-rule bg-surface">
        <summary className="disclose min-h-11 cursor-pointer px-4 py-2.5 text-sm font-bold">The question and your original answer</summary>
        <div className="border-t border-rule px-4 py-3">
          <p className="whitespace-pre-line text-sm text-ink-muted">{d.question}</p>
          <p className="prose-reading mt-4 whitespace-pre-wrap">{d.response}</p>
        </div>
      </details>
    </>
  );
}
