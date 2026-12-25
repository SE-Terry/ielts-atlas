"use client";
import type { Course, LearnNote, Workbook as Session } from "@atlas/contracts";
import { ArrowLeft, ArrowRight, CircleCheck, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AskTutor } from "@/components/companion/ask";
import { Button, cx, Empty, Failure, Label, LinkButton, Notice, PageHeader, Select } from "@/components/ui";
import { messageOf, qs } from "@/lib/api";
import { courseFor, coursePath, draftKey, outline, useCourses, useWorkbookChange } from "@/lib/learn";
import { backup } from "@/lib/practice";
import { Exercise } from "./exercise";
import { Notes } from "./notes";
import { RelatedPractice } from "./practice";
import { CourseStatus, WorkbookLinks } from "./shared";

export function Workbook({ id }: { id: string }) {
  const query = useCourses();
  const session = query.data?.sessions.find((s) => s.id === id);
  const course = query.data && session && courseFor(query.data, session);
  if (!session || !course || !query.data) return <CourseStatus query={query} />;
  if (!session.active)
    return (
      <Empty
        title="Course paused"
        action={<LinkButton href={coursePath(course)}>Return to course</LinkButton>}
      />
    );
  return <Workspace session={session} course={course} notes={query.data.notes} />;
}

function Workspace({ course, session, notes }: { course: Course; session: Session; notes: LearnNote[] }) {
  const steps = outline(course);
  const index = steps.findIndex((s) => s.activity.id === session.current);
  const step = steps[index];
  const { unit, lesson, activity } = step;
  const change = useWorkbookChange(session.id);
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const busy = change.isPending || submitting;
  const start = useRef<HTMLDivElement>(null);
  const go = (current?: string) => {
    const key = draftKey(session, activity.id);
    const pending = backup.read<string[]>(key);
    const draft = pending ? { activity: activity.id, response: pending.value } : {};

    change.mutate(
      { action: "update", current, active: current ? undefined : false, ...draft },
      {
        onSuccess: () => {
          if (pending && backup.read(key)?.at === pending.at) backup.clear(key);
          if (!current) {
            router.push(coursePath(course));
            return;
          }
          requestAnimationFrame(() => {
            start.current?.focus();
            start.current?.scrollIntoView({ block: "start" });
          });
        },
      },
    );
  };
  const remaining = steps.find((s) => !s.activity.optional && !session.completed.includes(s.activity.id));
  const next = steps[index + 1] ?? (remaining !== step ? remaining : null);
  return (
    <>
      <div tabIndex={-1} ref={start} className="scroll-mt-20">
        <PageHeader
          title={lesson.title}
          back={{ href: coursePath(course), label: course.title }}
          lede={`Unit ${step.unitNumber} · ${unit.title} · Activity ${index + 1} of ${steps.length}`}
          actions={
            <Button onClick={() => go()} disabled={busy}>
              Pause course
            </Button>
          }
        />
      </div>
      {change.error && <Failure title="Could not update workbook" message={messageOf(change.error)} />}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[14rem_minmax(0,1fr)_16rem]">
        <nav data-tour="lesson-list" className="min-w-0" aria-label="Workbook activities">
          <div className="lg:hidden">
            <Label htmlFor="jump">Go to activity</Label>
            <Select id="jump" disabled={busy} value={activity.id} onChange={(e) => go(e.target.value)}>
              {steps.map(({ activity: a }, i) => (
                <option key={a.id} value={a.id}>
                  {i + 1}. {a.title}
                  {session.completed.includes(a.id) ? " · Done" : ""}
                </option>
              ))}
            </Select>
          </div>
          <div className="hidden space-y-4 lg:block">
            {course.units.map((u, i) => (
              <section key={u.id}>
                <h2 className="border-b border-rule pb-2 font-bold">
                  Unit {i + 1} · {u.title}
                </h2>
                {u.lessons.map((l, j) => (
                  <div key={l.id}>
                    <h3 className="mt-3 mb-1 text-sm font-bold">
                      {i + 1}.{j + 1} · {l.title}
                    </h3>
                    {l.activities.map((a) => (
                      <button
                        className={cx(
                          "flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-surface-sunk",
                          a.id === activity.id && "bg-primary-tint font-bold text-primary-ink",
                        )}
                        type="button"
                        key={a.id}
                        aria-current={a.id === activity.id ? "step" : undefined}
                        onClick={() => go(a.id)}
                        disabled={busy || a === activity}
                      >
                        {a.title}
                        {session.due.includes(a.id) ? (
                          <RotateCcw aria-label="Needs review" className="size-4 shrink-0" />
                        ) : session.completed.includes(a.id) ? (
                          <CircleCheck aria-label="Complete" className="size-4 shrink-0" />
                        ) : null}
                      </button>
                    ))}
                  </div>
                ))}
              </section>
            ))}
          </div>
        </nav>
        <div className="min-w-0 space-y-4">
          {activity.optional && <Notice>Optional activity</Notice>}
          <div data-tour="lesson-exercise"><Exercise onSubmitting={setSubmitting} key={activity.id} session={session} activity={activity} /></div>
          <div data-tour="lesson-next" className="flex flex-wrap justify-between gap-2">
            <Button disabled={!index || busy} onClick={() => go(steps[index - 1].activity.id)}>
              <ArrowLeft aria-hidden className="size-4" />
              Previous
            </Button>
            {next ? (
              <Button
                disabled={busy}
                variant={session.completed.includes(activity.id) ? "primary" : "secondary"}
                onClick={() => go(next.activity.id)}
              >
                {index === steps.length - 1 ? "Go to unfinished activity" : "Next activity"}
                <ArrowRight aria-hidden className="size-4" />
              </Button>
            ) : (
              <LinkButton href={coursePath(course)}>Course overview</LinkButton>
            )}
          </div>
          {session.finished && (
            <Notice title="Course complete">
              You’ve finished all required activities. Revisit a lesson or review your attempts.
            </Notice>
          )}
        </div>
        <aside className="min-w-0 space-y-6 lg:col-start-2 xl:col-start-3">
          <Notes key={activity.id} course={course} step={step} notes={notes} />
          {activity.word ? (
            <section className="space-y-2">
              <h2 className="font-bold">Vocabulary</h2>
              <LinkButton size="sm" href={`/vocabulary${qs({ q: activity.word })}`}>
                Look up “{activity.word}”
              </LinkButton>
              <p className="text-sm text-ink-muted">Open a word to add it to your review deck.</p>
            </section>
          ) : null}
          <AskTutor key={`ask-${activity.id}`} about={{ type: "workbook", id: session.id, activity: activity.id }} label="Ask about this activity" size="sm" />
          {activity.practice && <RelatedPractice key={activity.id} activity={activity} session={session} />}
          <div className="flex flex-wrap gap-2 border-t border-rule pt-4">
            <WorkbookLinks />
          </div>
        </aside>
      </div>
    </>
  );
}
