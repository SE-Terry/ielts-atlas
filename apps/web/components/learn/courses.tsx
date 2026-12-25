"use client";
import type { Course as CourseData, Workbook } from "@atlas/contracts";
import { ArrowRight, Pause } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Empty, Failure, LinkButton, PageHeader, SectionTitle, Tag } from "@/components/ui";
import { messageOf } from "@/lib/api";
import { courseFor, coursePath, outline, sessionPath, useCourses, useWorkbookChange } from "@/lib/learn";
import { CourseOutline } from "../resources/textbook";
import { CourseStatus, WorkbookLinks } from "./shared";

function Progress({ session, course }: { session?: Workbook; course: CourseData }) {
  const steps = outline(course).filter((s) => !s.activity.optional);
  const done = steps.filter((s) => session?.completed.includes(s.activity.id)).length;
  return (
    <div className="text-sm text-ink-muted tabular-nums">
      {session ? (
        <>
          <p>
            {session.finished ? "Complete" : session.active ? "In progress" : "Paused"} · {done} of{" "}
            {steps.length} required activities
          </p>
          <progress
            aria-label="Required activities completed"
            className="mt-1 h-2 w-full accent-primary"
            value={done}
            max={steps.length}
          />
        </>
      ) : (
        <p>
          {course.units.length} {course.units.length === 1 ? "unit" : "units"} · {course.minutes} min
        </p>
      )}
    </div>
  );
}

export function CourseShortcut() {
  const state = useCourses().data;
  const session = state?.sessions.find((s) => s.active && !s.finished);
  const course = session && state && courseFor(state, session);
  return (
    <section>
      <SectionTitle>Courses</SectionTitle>
      {course && session ? (
        <div className="space-y-2">
          <h3 className="text-lg font-bold">{course.title}</h3>
          <Milestones course={course} session={session} />
          <Progress session={session} course={course} />
          <LinkButton href={sessionPath(session)}>Continue workbook</LinkButton>
        </div>
      ) : (
        <LinkButton href="/courses">
          Browse courses <ArrowRight aria-hidden className="size-4" />
        </LinkButton>
      )}
    </section>
  );
}

export function Courses() {
  const query = useCourses();
  const state = query.data;
  if (!state) return <CourseStatus query={query} />;
  return (
    <>
      <PageHeader
        title="Courses"
        lede="Choose a level and work through the lessons at your own pace."
        actions={<><WorkbookLinks /><LinkButton href="/learning/roadmap">Study plan</LinkButton></>}
      />
      <SectionTitle>Course catalogue</SectionTitle>
      {!state.courses.length ? (
        <Empty icon="info" title="No courses available" />
      ) : (
        <ul className="divide-y divide-rule border-b border-rule">
          {state.courses.map((course) => {
            const session = state.sessions.find((s) => courseFor(state, s) === course);
            return (
              <li key={coursePath(course)} data-tour="course-row">
                <Link
                  className="group grid grid-cols-1 items-center gap-3 rounded-md px-2 py-5 hover:bg-surface sm:grid-cols-[1fr_13rem_auto] sm:gap-6"
                  href={coursePath(course)}
                >
                  <div>
                    <h2 className="flex flex-wrap items-center gap-3">
                      <span className="text-lg font-extrabold tracking-tight group-hover:text-primary-ink">
                        {course.title}
                      </span>
                      <Tag tone="accent">{course.level}</Tag>
                    </h2>
                    <p className="mt-2 max-w-prose text-ink-muted">{course.description}</p>
                    <p className="mt-2 text-sm">
                      Suggested band {course.band} · {course.skills.join(" · ")}
                    </p>
                  </div>
                  <Progress session={session} course={course} />
                  <ArrowRight aria-hidden className="hidden size-5 text-primary-ink sm:block" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export function Course({ id }: { id: string }) {
  const version = useSearchParams().get("version");
  const query = useCourses();
  const router = useRouter();
  const course = query.data?.courses.find((c) => c.id === id && (!version || c.version === Number(version)));
  const session = query.data?.sessions.find((s) => s.course === id && s.version === course?.version);
  const change = useWorkbookChange(session?.id);
  if (!course) return <CourseStatus query={query} />;
  const open = (current?: string) => {
    if (session?.active && !current) return router.push(sessionPath(session));
    change.mutate(
      session
        ? { action: "update", active: true, current }
        : { action: "enroll", course: id, version: course.version },
      {
        onSuccess: (s) => router.push(sessionPath(s)),
      },
    );
  };
  return (
    <>
      <PageHeader
        back={{ href: "/courses", label: "Courses" }}
        title={course.title}
        lede={course.description}
        actions={
          <>
            {session?.active && !session.finished ? (
              <Button
                disabled={change.isPending}
                onClick={() => change.mutate({ action: "update", active: false })}
              >
                <Pause aria-hidden className="size-4" />
                Pause course
              </Button>
            ) : null}
            <Button variant="primary" disabled={change.isPending} onClick={() => open()}>
              {!session
                ? "Start course"
                : session.finished
                  ? "Open workbook"
                  : session.active
                    ? "Continue workbook"
                    : "Resume course"}
              <ArrowRight aria-hidden className="size-4" />
            </Button>
          </>
        }
      />
      {change.error ? <Failure title="Could not update course" message={messageOf(change.error)} /> : null}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-7">
          <CourseOutline units={course.units.map(unit=>({id:unit.id,title:unit.title,lessons:unit.lessons.map(lesson=>{
                  const required = lesson.activities.filter((a) => !a.optional);
                  const done =
                    required.length > 0 && required.every((a) => session?.completed.includes(a.id));
                  const current = lesson.activities.find((a) => session?.current === a.id);
                  const target =
                    current ??
                    lesson.activities.find((a) => !session?.completed.includes(a.id)) ??
                    lesson.activities[0];
                  return {id:lesson.id,title:lesson.title, status:done?"completed":current?"in_progress":"not_started",skill:target?.practice, busy:change.isPending,open:session?.active && target ? ()=>open(target.id):undefined}
          })}))}/>
        </div>
        <aside data-tour="course-about" className="space-y-4 rounded-md border border-rule bg-surface p-5">
          <div>
            <h2 className="font-bold">
              {course.series} · {course.level}
            </h2>
            <p>
              Suggested band {course.band} · {course.minutes} min
            </p>
          </div>
          {session && <Progress course={course} session={session} />}
          <div>
            <h3 className="font-bold">What you’ll learn</h3>
            <ul className="mt-2 list-disc space-y-2 pl-5">
              {course.objectives.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
          </div>
          {course.prerequisites.length > 0 && (
            <p>
              <strong>Before you start</strong> · {course.prerequisites.join(", ")}
            </p>
          )}
          <p className="text-sm text-ink-muted">
            {course.source} · Version {course.version}
          </p>
          <LinkButton href="/assessments">Assessments</LinkButton>
        </aside>
      </div>
    </>
  );
}

function Milestones({ course, session }: { course: CourseData; session: Workbook }) {
  const steps = outline(course);
  const current = steps.find((s) => s.activity.id === session.current);
  const next = steps.find((s) => !s.activity.optional && !session.completed.includes(s.activity.id));
  const complete = (lesson: CourseData["units"][number]["lessons"][number]) =>
    lesson.activities.every((a) => a.optional || session.completed.includes(a.id));
  const graded = session.attempts.filter((a) => a.correct !== null);
  return (
    <div className="space-y-1 text-sm">
      <p>
        {course.units.filter((u) => u.lessons.every(complete)).length} of {course.units.length} units complete
        · {course.units.flatMap((u) => u.lessons).filter(complete).length} lessons complete
      </p>
      {current && (
        <p>
          Unit {current.unitNumber} · {current.unit.title}
        </p>
      )}
      {next && <p>Next unfinished lesson · {next.lesson.title}</p>}
      {graded.length > 0 && (
        <p>
          {graded.filter((a) => a.correct).length} of {graded.length} graded attempts correct
        </p>
      )}
      {session.due.length > 0 && (
        <Link className="tap font-bold text-primary-ink underline" href="/workbook/review">
          Review mistakes ({session.due.length})
        </Link>
      )}
    </div>
  );
}

export function CourseProgress() {
  const state = useCourses().data;
  if (!state?.sessions.length) return null;
  return (
    <section className="mb-6">
      <SectionTitle>Course progress</SectionTitle>
      <ul className="divide-y divide-rule">
        {state.sessions.map((session) => {
          const course = courseFor(state, session);
          return (
            course && (
              <li key={session.id} className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-2">
                <div>
                  <Link
                    className="inline-flex min-h-11 items-center text-lg font-bold text-primary-ink underline"
                    href={coursePath(course)}
                  >
                    {course.title}
                  </Link>
                  <Progress session={session} course={course} />
                </div>
                <Milestones course={course} session={session} />
              </li>
            )
          );
        })}
      </ul>
    </section>
  );
}
