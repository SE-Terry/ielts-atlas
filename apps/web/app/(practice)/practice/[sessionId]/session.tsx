"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ApiError, messageOf } from "@/lib/api";
import { useSession } from "@/lib/queries";
import { ObjectiveWorkspace } from "@/components/practice/objective";
import { SessionReview } from "@/components/practice/review";
import { SpeakingWorkspace } from "@/components/practice/speaking";
import { WritingWorkspace } from "@/components/practice/writing";
import { Failure, LinkButton, Skeleton } from "@/components/ui";
import { LookUp } from "@/components/words/look-up";

const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function SessionView({ id }: { id: string }) {
  const ok = valid.test(id);
  const session = useSession(ok ? id : "invalid");
  // Exam sections are taken and reviewed as part of their exam.
  const router = useRouter();
  const exam = session.data?.exam;
  useEffect(() => {
    if (exam) router.replace(`/exams/${exam}`);
  }, [exam, router]);
  if (!ok || (session.error instanceof ApiError && (session.error.status === 404 || session.error.status === 400)))
    return (
      <main className="mx-auto max-w-xl px-6 py-16">
        <h1 className=" text-2xl font-extrabold tracking-tight">Practice session not found</h1>
        <p className="mt-2 text-ink-muted">It may belong to another account, or the link is incomplete.</p>
        <LinkButton href="/history" className="mt-6">
          Open your history
        </LinkButton>
      </main>
    );
  if (session.isPending || exam)
    return (
      <div role="status" aria-label="Loading practice" className="min-h-dvh">
        <div className="h-14 border-b border-rule bg-surface" />
        <div className="mx-auto grid grid-cols-1 max-w-[1600px] gap-8 p-6 lg:grid-cols-2">
          <Skeleton className="h-[60vh]" />
          <Skeleton className="h-[60vh]" />
        </div>
      </div>
    );
  if (session.error || !session.data)
    return (
      <main className="mx-auto max-w-xl px-6 py-16">
        <Failure message={messageOf(session.error)} retry={() => session.refetch()} offline={session.error instanceof ApiError && session.error.offline} />
        <Link href="/" className="mt-6 inline-block text-primary-ink underline">
          Back to Overview
        </Link>
      </main>
    );
  const s = session.data;
  const expired = s.seconds !== null && Date.now() > Date.parse(s.started) + s.seconds * 1000;
  if (s.status !== "in_progress" || expired)
    return (
      <LookUp practice>
        <SessionReview session={s} expired={expired && s.status === "in_progress"} />
      </LookUp>
    );
  const Workspace = s.skill === "writing" ? WritingWorkspace : s.skill === "speaking" ? SpeakingWorkspace : ObjectiveWorkspace;
  // Under test conditions, and in a diagnostic test, there is no word look-up. When in doubt, there is none.
  if (s.seconds !== null || s.diagnostic !== false) return <Workspace session={s} />;
  return (
    <LookUp practice>
      <Workspace session={s} />
    </LookUp>
  );
}
