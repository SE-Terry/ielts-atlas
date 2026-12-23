"use client";
import { useMemo } from "react";
import { ApiError, messageOf } from "@/lib/api";
import { useExam } from "@/lib/exams";
import { Lobby } from "@/components/exams/lobby";
import { ObjectiveExam } from "@/components/exams/objective";
import { Results } from "@/components/exams/results";
import { SpeakingExam } from "@/components/exams/speaking";
import { WritingExam } from "@/components/exams/writing";
import { Empty, Failure, LinkButton, Skeleton } from "@/components/ui";

const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function ExamView({ id }: { id: string }) {
  const ok = valid.test(id);
  const exam = useExam(ok ? id : "invalid");
  const active = exam.data?.active;
  // The server says how long is left; count from there, so a wrong clock on this device does not matter.
  const clock = useMemo(() => {
    const seconds = active?.seconds ?? null;
    const gone = seconds !== null && active?.remaining != null ? seconds - active.remaining : active ? Math.max(0, (exam.dataUpdatedAt - Date.parse(active.started)) / 1000) : 0;
    return { started: new Date(exam.dataUpdatedAt - gone * 1000).toISOString(), seconds };
  }, [active, exam.dataUpdatedAt]);

  if (!ok || (exam.error instanceof ApiError && (exam.error.status === 404 || exam.error.status === 400)))
    return (
      <main className="mx-auto max-w-xl px-6 py-16">
        <h1 className="text-2xl font-extrabold tracking-tight">Exam not found</h1>
        <p className="mt-2 text-ink-muted">It may belong to another account, or the link is incomplete.</p>
        <LinkButton href="/exams" className="mt-6">
          Open Exams
        </LinkButton>
      </main>
    );
  if (exam.data) {
    const e = exam.data;
    if (e.active) {
      const props = { exam: e, active: e.active, clock, refresh: () => void exam.refetch() };
      if (e.active.skill === "writing") return <WritingExam key={e.active.practice} {...props} />;
      if (e.active.skill === "speaking") return <SpeakingExam key={e.active.practice} {...props} />;
      return <ObjectiveExam key={e.active.practice} {...props} />;
    }
    if (e.results) return <Results exam={e} results={e.results} />;
    if (e.status === "cancelled")
      return (
        <main className="mx-auto max-w-xl px-6 py-16">
          <Empty page title="This exam was cancelled" action={<LinkButton href="/exams">Open Exams</LinkButton>}>
            It was cancelled before any section was started.
          </Empty>
        </main>
      );
    return <Lobby exam={e} />;
  }
  if (exam.error)
    return (
      <main className="mx-auto max-w-xl px-6 py-16">
        <Failure page message={messageOf(exam.error)} retry={() => exam.refetch()} offline={exam.error instanceof ApiError && exam.error.offline} />
      </main>
    );
  return (
    <main role="status" aria-label="Loading exam" className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <Skeleton className="h-10 w-72" />
      <Skeleton className="h-64" />
    </main>
  );
}
