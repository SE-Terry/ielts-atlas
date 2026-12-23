import type { LearnAttempt } from "@atlas/contracts";
import { CircleCheck, CircleX, NotebookPen } from "lucide-react";
import { Empty, Failure, LinkButton, RowsSkeleton, Tag } from "@/components/ui";
import { messageOf } from "@/lib/api";
import type { useCourses } from "@/lib/learn";

export function CourseStatus({ query }: { query: ReturnType<typeof useCourses> }) {
  if (query.isPending) return <RowsSkeleton label="Loading courses" />;
  if (query.error) return <Failure page message={messageOf(query.error)} retry={() => query.refetch()} />;
  return (
    <Empty
      page
      title="This workbook is unavailable"
      action={<LinkButton href="/courses">Browse courses</LinkButton>}
    />
  );
}

export function WorkbookLinks() {
  return (
    <>
      <LinkButton href="/workbook/review">Review mistakes</LinkButton>
      <LinkButton href="/workbook/history">History &amp; notes</LinkButton>
    </>
  );
}

export function Outcome({ attempt }: { attempt: LearnAttempt }) {
  if (attempt.correct === null)
    return (
      <Tag>
        <NotebookPen aria-hidden className="size-4" />
        Self-review
      </Tag>
    );
  return attempt.correct ? (
    <Tag tone="correct">
      <CircleCheck aria-hidden className="size-4" />
      Correct
    </Tag>
  ) : (
    <Tag tone="wrong">
      <CircleX aria-hidden className="size-4" />
      Incorrect
    </Tag>
  );
}

export function Feedback({ attempt }: { attempt: LearnAttempt }) {
  return (
    <div className="space-y-2 [overflow-wrap:anywhere]">
      <p className="whitespace-pre-wrap">
        <strong>Your answer</strong> · {attempt.response.join(" / ")}
      </p>
      {attempt.answers.length > 0 && (
        <p>
          <strong>{attempt.correct === null ? "Example" : "Answer"}</strong> · {attempt.answers.join(" / ")}
        </p>
      )}
      <p className="whitespace-pre-wrap text-ink-muted">{attempt.explanation}</p>
    </div>
  );
}
