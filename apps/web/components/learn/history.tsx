"use client";
import type { Workbook } from "@atlas/contracts";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Empty, Input, Label, LinkButton, PageHeader, SectionTitle } from "@/components/ui";
import { messageOf } from "@/lib/api";
import { attemptStats, courseFor, outline, sessionPath, useCourses, useWorkbookChange } from "@/lib/learn";
import { scopes } from "./notes";
import { CourseStatus, Feedback, Outcome } from "./shared";

function Open({ session, activity, label }: { session: Workbook; activity: string; label: string }) {
  const change = useWorkbookChange(session.id);
  const router = useRouter();
  return (
    <div>
      <Button
        size="sm"
        disabled={change.isPending}
        busy={change.isPending}
        onClick={() =>
          change.mutate(
            { action: "update", active: true, current: activity },
            { onSuccess: (s) => router.push(sessionPath(s)) },
          )
        }
      >
        {session.active ? label : "Resume course"}
      </Button>
      {change.error && (
        <p role="alert" className="text-wrong">
          {messageOf(change.error)}
        </p>
      )}
    </div>
  );
}

export function WorkbookHistory() {
  return <Log review={false} />;
}
export function WorkbookReview() {
  return <Log review />;
}

function Log({ review }: { review: boolean }) {
  const query = useCourses();
  const [search, setSearch] = useState("");
  const state = query.data;
  if (!state) return <CourseStatus query={query} />;
  const notes = new Map<string, { title: string; session: Workbook; activity: string }>();
  const attempts = state.sessions
    .flatMap((session) => {
      const course = courseFor(state, session);
      if (!course) return [];
      const steps = outline(course);
      for (const step of steps) {
        for (const { scope, label } of scopes(course, step)) {
          if (!notes.has(scope))
            notes.set(scope, { title: `${course.title} · ${label}`, session, activity: step.activity.id });
        }
      }
      return session.attempts.flatMap((attempt, i) => {
        const step = steps.find((s) => s.activity.id === attempt.activity);
        if (
          !step ||
          (review &&
            (!session.due.includes(attempt.activity) ||
              session.attempts.findLastIndex((a) => a.activity === attempt.activity) !== i))
        )
          return [];
        return [{ session, attempt, prompt: step.activity.prompt, title: step.activity.title, course: course.title }];
      });
    })
    .sort((a, b) => Date.parse(b.attempt.created) - Date.parse(a.attempt.created));
  const stats = attemptStats(attempts.map((a) => a.attempt));
  const matches = state.notes.filter(
    (n) =>
      (notes.has(n.scope) || n.scope.startsWith("book:")) &&
      [notes.get(n.scope)?.title, n.body].join(" ").toLowerCase().includes(search.toLowerCase().trim()),
  );
  return (
    <>
      <PageHeader
        back={{ href: "/courses", label: "Courses" }}
        title={review ? "Review mistakes" : "Workbook history"}
        lede={
          review
            ? "Retry activities you missed. A correct answer removes the activity from this list."
            : "Open an attempt to see your answer and feedback."
        }
        actions={
          <LinkButton href={review ? "/workbook/history" : "/workbook/review"}>
            {review ? "History & notes" : "Review mistakes"}
          </LinkButton>
        }
      />
      <div className={review ? "max-w-3xl" : "grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(16rem,1fr)]"}>
        <section data-tour="attempts">
          <SectionTitle aside={attempts.length}>{review ? "To review" : "Attempts"}</SectionTitle>
          {attempts.length === 0 ? (
            <Empty
              icon="info"
              title={review ? "No mistakes to review" : "No attempts yet"}
              action={<LinkButton href="/courses">Browse courses</LinkButton>}
            />
          ) : null}
          {!review && attempts.length > 0 ? (
            <p className="text-sm text-ink-muted">
              {stats.correct} of {stats.graded} graded attempts correct · {stats.self} self-reviews
            </p>
          ) : null}
          <ol className="divide-y divide-rule">
            {attempts.map(({ session, attempt, title, course, prompt }) => (
              <li
                key={session.id + attempt.created + attempt.activity}
                className="flex flex-wrap items-start gap-3 py-4"
              >
                <details className="min-w-0 flex-1 basis-56">
                  <summary className="cursor-pointer marker:text-primary-ink">
                    <strong className="mr-2">{title}</strong>
                    <Outcome attempt={attempt} />
                    <span className="mt-1 block text-sm text-ink-muted">
                      {course} · {new Date(attempt.created).toLocaleString()}
                    </span>
                  </summary>
                  <div className="mt-3">
                    <p className="mb-3 whitespace-pre-wrap font-serif [overflow-wrap:anywhere]">{prompt}</p>
                    <Feedback attempt={attempt} />
                  </div>
                </details>
                <Open session={session} activity={attempt.activity} label={review ? "Retry" : "Open"} />
              </li>
            ))}
          </ol>
        </section>
        {!review && (
          <section data-tour="course-notes">
            <SectionTitle>Private notes</SectionTitle>
            <Label htmlFor="search">Search your notes</Label>
            <Input type="search" id="search" value={search} onChange={(e) => setSearch(e.target.value)} />
            {!matches.length && (
              <p role="status" className="mt-3 text-ink-muted">
                {search ? "No matching notes." : "Add notes as you work through a lesson."}
              </p>
            )}
            <ul className="divide-y divide-rule">
              {matches.map((n) => {
                const item = notes.get(n.scope);
                return (
                  <li className="space-y-2 py-4" key={n.scope}>
                    <h3 className="font-bold">{item?.title ?? n.scope.replace("book:", "Textbook · ").replaceAll("-", " ")}</h3>
                    <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{n.body}</p>
                    {item ? (
                      <Open session={item.session} activity={item.activity} label="Open lesson" />
                    ) : n.scope.startsWith("book:") ? (
                      <LinkButton href={`/textbooks/${n.scope.slice(5)}`}>Open textbook</LinkButton>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
