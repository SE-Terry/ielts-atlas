"use client";
import type { learning as L } from "@atlas/contracts";
import { CalendarPlus, Pause, Play, RefreshCw } from "lucide-react";
import Link from "next/link";
import { AskTutor } from "@/components/companion/ask";
import { NextStep } from "@/components/companion/next-step";
import { useId, useState } from "react";
import {
  ActivityRow,
  dayLabel,
  LearningNav,
  minutes,
  skillFill,
  skillName,
} from "@/components/learning/parts";
import {
  Button,
  Empty,
  Failure,
  LinkButton,
  Notice,
  PageHeader,
  RowsSkeleton,
  SectionTitle,
  Select,
  cx,
} from "@/components/ui";
import { messageOf } from "@/lib/api";
import { useAddActivity, useLearningProfile, usePlan, usePlanRequest } from "@/lib/learning";

export function Today() {
  const plan = usePlan();
  const profile = useLearningProfile();
  const request = usePlanRequest();
  const p = plan.data;
  const stage = p?.stages.find((s) => s.id === p.stage);
  return (
    <>
      <PageHeader
        title="Study plan"
        lede={
          p?.exists && stage ? (
            <>
              <span className="font-bold text-ink">{stage.title}.</span> {stage.summary}
            </>
          ) : (
            "An optional plan for the week, built from your settings and the work you have done. Every page in Atlas stays open without one."
          )
        }
        actions={
          p?.exists ? (
            <>
              <Button
                size="sm"
                variant="quiet"
                busy={request.isPending && request.variables?.paused === undefined}
                onClick={() => request.mutate({})}
              >
                <RefreshCw aria-hidden className="size-4" /> Rebuild upcoming days
              </Button>
              <Button
                size="sm"
                variant="quiet"
                busy={request.isPending && request.variables?.paused !== undefined}
                onClick={() => request.mutate({ paused: !p.paused })}
              >
                {p.paused ? (
                  <Play aria-hidden className="size-4" />
                ) : (
                  <Pause aria-hidden className="size-4" />
                )}
                {p.paused ? "Resume plan" : "Pause plan"}
              </Button>
            </>
          ) : null
        }
      />
      <LearningNav />
      {request.error ? (
        <div className="mb-6">
          <Failure title="The plan could not be changed" message={messageOf(request.error)} />
        </div>
      ) : null}
      {plan.isPending || profile.isPending ? (
        <RowsSkeleton label="Loading your plan" />
      ) : plan.error || profile.error ? (
        <Failure
          message={messageOf(plan.error ?? profile.error)}
          retry={() => {
            plan.refetch();
            profile.refetch();
          }}
        />
      ) : !p?.exists ? (
        <NoPlan profile={profile.data} />
      ) : (
        <PlanBody plan={p} />
      )}
    </>
  );
}

function NoPlan({ profile }: { profile?: L.LearningProfile }) {
  const request = usePlanRequest();
  const started = profile?.onboarding.status === "in_progress";
  return (
    <div className="grid grid-cols-1 max-w-5xl gap-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <Empty
        illustration="passport-desk"
        title={started ? "Finish setting up your plan" : "Plan your study, if you want to"}
        action={
          <div className="flex flex-wrap gap-2">
            <LinkButton href="/learning/setup" variant="primary">
              {started ? "Continue setup" : "Set up my plan"}
            </LinkButton>
            <Button busy={request.isPending} onClick={() => request.mutate({})}>
              Build one from what I have done
            </Button>
          </div>
        }
      >
        A few questions about your goal and your week let Atlas suggest what to study each day and explain
        why. You can skip any question, change your answers later, or pause the plan. Nothing in Atlas is
        locked behind it.
      </Empty>
      <div data-tour="plan-uses" className="text-sm text-ink-muted">
        <h2 className="mb-2 text-base font-bold text-ink">What a plan uses</h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Your target, exam date and available time, if you give them.</li>
          <li>Scores from your own Reading and Listening practice.</li>
          <li>AI feedback you have requested on Writing and Speaking, as estimates only.</li>
          <li>Your vocabulary schedule, which the plan never changes.</li>
        </ul>
        {request.error ? <p className="mt-3 text-wrong">{messageOf(request.error)}</p> : null}
      </div>
    </div>
  );
}

function PlanBody({ plan }: { plan: L.LearningPlan }) {
  const today = plan.days.find((d) => d.date === plan.today);
  const earlier = plan.days.find((d) => d.date < plan.today);
  const later = plan.days.filter((d) => d.date > plan.today);
  const request = usePlanRequest();
  return (
    <div className="@container">
      <div className="grid gap-x-10 gap-y-12 @4xl:grid-cols-[minmax(0,1.6fr)_minmax(18rem,1fr)]">
        <div className="min-w-0">
          {plan.paused ? (
            <div className="mb-8">
              <Notice title="Your plan is paused">
                Nothing new is scheduled while it is paused, and nothing counts against you. Your history is
                kept.{" "}
                <button
                  type="button"
                  className="font-bold text-primary-ink underline underline-offset-4"
                  onClick={() => request.mutate({ paused: false })}
                >
                  Resume from today
                </button>
              </Notice>
            </div>
          ) : null}
          {today ? <Day day={today} today={plan.today} heading="Today" lead next={plan.next?.id} /> : null}
          {earlier?.activities.length ? (
            <section aria-labelledby="earlier" className="mt-10">
              <SectionTitle id="earlier" aside="Move or skip them; nothing is overdue">
                Unfinished from earlier
              </SectionTitle>
              <ul className="overflow-hidden rounded-2xl border border-rule bg-surface shadow-1">
                {earlier.activities.map((a) => (
                  <ActivityRow key={a.id} activity={a} today={plan.today} />
                ))}
              </ul>
            </section>
          ) : null}
          <section aria-labelledby="week" data-tour="plan-week" className="mt-12">
            <h2 id="week" className="mb-4 text-xl font-extrabold tracking-tight text-ink">
              The rest of the week
            </h2>
            <div className="flex flex-col gap-8">
              {later.map((d) => (
                <Day key={d.date} day={d} today={plan.today} />
              ))}
            </div>
          </section>
        </div>
        <aside className="flex flex-col gap-10">
          {plan.constraints.length ? (
            <section aria-labelledby="limits">
              <h2 id="limits" className="sr-only">
                Limits of this plan
              </h2>
              <div className="flex flex-col gap-3">
                {plan.constraints.map((c) => (
                  <Notice key={c} tone="warn">
                    {c}
                  </Notice>
                ))}
              </div>
            </section>
          ) : null}
          <NextStep />
          <AskTutor about={{ type: "plan", id: "current" }} label="Talk about my plan" />
          <Focus plan={plan} />
          {plan.programme ? (
            <section aria-labelledby="programme">
              <SectionTitle
                id="programme"
                aside={
                  <Link
                    href="/learning/roadmap"
                    className="font-semibold text-primary-ink underline underline-offset-4"
                  >
                    Roadmap
                  </Link>
                }
              >
                Suggested resource
              </SectionTitle>
              <p className="font-bold text-ink">{plan.programme.primary.title}</p>
              <p className="mt-1 text-sm text-ink-muted">{plan.programme.primary.reasons[0]}</p>
              <p className="mt-2 text-[0.8125rem] text-ink-muted">{plan.programme.basisText}</p>
            </section>
          ) : null}
          <AddActivity plan={plan} />
          <Changes plan={plan} />
        </aside>
      </div>
    </div>
  );
}

function Day({
  day,
  today,
  heading,
  lead,
  next,
}: {
  day: L.DayPlan;
  today: string;
  heading?: string;
  lead?: boolean;
  next?: string;
}) {
  const id = useId();
  const required = day.activities.filter((a) => a.required);
  const optional = day.activities.filter((a) => !a.required);
  const done = required.filter((a) => a.status === "completed").length;
  const label = heading ?? dayLabel(day.date, today);
  const date = new Date(`${day.date}T00:00:00`).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return (
    <section aria-labelledby={id} data-tour={lead ? "plan-day" : undefined}>
      <div
        className={cx(
          "mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1",
          lead ? "" : "border-b border-rule pb-2",
        )}
      >
        <h2 id={id} className={cx("font-extrabold tracking-tight text-ink", lead ? "text-xl" : "text-base")}>
          {label}
          {lead ? <span className="ml-2 text-sm font-semibold text-ink-muted">{date}</span> : null}
        </h2>
        <p className="text-sm text-ink-muted tabular-nums">
          {day.study
            ? required.length
              ? `${done} of ${required.length} done · about ${minutes(day.planned)} of your ${minutes(day.budget)}`
              : "Nothing required"
            : "Rest day · nothing required"}
        </p>
      </div>
      {required.length ? (
        <ul className="overflow-hidden rounded-2xl border border-rule bg-surface shadow-1">
          {required.map((a) => (
            <ActivityRow key={a.id} activity={a} today={today} next={a.id === next} />
          ))}
        </ul>
      ) : day.study ? (
        <p className="text-sm text-ink-muted">
          Nothing is scheduled. You can add something from the panel beside the plan.
        </p>
      ) : null}
      {optional.length ? (
        <details className="group mt-3" open={lead && !required.length}>
          <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-sm font-bold text-primary-ink">
            {optional.length === 1 ? "1 optional extra" : `${optional.length} optional extras`} if you have
            time
          </summary>
          <ul className="mt-2 overflow-hidden rounded-2xl border border-dashed border-rule-strong/60 bg-surface/60">
            {optional.map((a) => (
              <ActivityRow key={a.id} activity={a} today={today} next={a.id === next} />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

function Focus({ plan }: { plan: L.LearningPlan }) {
  const top = plan.priorities.slice(0, 4);
  const max = Math.max(...top.map((p) => p.weight), 1);
  return (
    <section aria-labelledby="focus" data-tour="plan-focus">
      <SectionTitle id="focus">What the plan leans on</SectionTitle>
      <ul className="flex flex-col gap-4">
        {top.map((p) => (
          <li key={p.skill}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-bold text-ink">{skillName[p.skill]}</span>
            </div>
            <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-surface-sunk">
              <span
                className={cx("block h-full rounded-full", skillFill[p.skill])}
                style={{ width: `${Math.max(8, (p.weight / max) * 100)}%` }}
              />
            </span>
            <p className="mt-1.5 text-sm text-ink-muted">{p.reason.text}</p>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[0.8125rem] text-ink-muted">
        Bars show how strongly each skill is weighted in this week's plan. They are not scores.
      </p>
    </section>
  );
}

const addable: { kind: L.PlannedActivity["kind"]; label: string }[] = [
  { kind: "reading_practice", label: "Reading practice" },
  { kind: "listening_practice", label: "Listening practice" },
  { kind: "writing_practice", label: "Writing practice" },
  { kind: "speaking_practice", label: "Speaking practice" },
  { kind: "vocabulary_review", label: "Vocabulary review" },
  { kind: "course_lesson", label: "Next course lesson" },
  { kind: "textbook_study", label: "Textbook study" },
];
function AddActivity({ plan }: { plan: L.LearningPlan }) {
  const add = useAddActivity();
  const id = useId();
  const [done, setDone] = useState<string | null>(null);
  const days = plan.days.filter((d) => d.date >= plan.today);
  return (
    <section aria-labelledby={`${id}-t`} data-tour="plan-add">
      <SectionTitle id={`${id}-t`}>Add something</SectionTitle>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const kind = f.get("kind") as L.PlannedActivity["kind"];
          const day = String(f.get("day"));
          setDone(null);
          add.mutate(
            { kind, day },
            { onSuccess: () => setDone(`Added to ${dayLabel(day, plan.today).toLowerCase()}.`) },
          );
        }}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <div>
            <label htmlFor={`${id}-k`} className="mb-1 block text-sm font-bold text-ink">
              Activity
            </label>
            <Select id={`${id}-k`} name="kind" defaultValue="reading_practice">
              {addable.map((a) => (
                <option key={a.kind} value={a.kind}>
                  {a.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor={`${id}-d`} className="mb-1 block text-sm font-bold text-ink">
              Day
            </label>
            <Select id={`${id}-d`} name="day" defaultValue={plan.today}>
              {days.map((d) => (
                <option key={d.date} value={d.date}>
                  {dayLabel(d.date, plan.today)}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <Button type="submit" busy={add.isPending} className="self-start">
          <CalendarPlus aria-hidden className="size-4" /> Add to plan
        </Button>
        <p aria-live="polite" className={cx("text-sm", add.error ? "text-wrong" : "text-ink-muted")}>
          {add.error ? messageOf(add.error) : done}
        </p>
      </form>
    </section>
  );
}

const triggerLabel: Record<string, string> = {
  created: "Plan created",
  profile: "You changed your settings",
  evidence: "New results",
  learner: "You rebuilt the plan",
  paused: "Paused",
  resumed: "Resumed",
  resource: "A resource changed",
};
function Changes({ plan }: { plan: L.LearningPlan }) {
  // Consecutive revisions that say the same thing (repeated manual rebuilds) are shown once, with a count.
  const grouped: { r: L.LearningPlan["revisions"][number]; times: number }[] = [];
  for (const r of plan.revisions) {
    const last = grouped.at(-1);
    if (last && last.r.trigger === r.trigger && last.r.summary.join("\n") === r.summary.join("\n")) last.times += 1;
    else grouped.push({ r, times: 1 });
  }
  const list = grouped.slice(0, 4);
  if (!list.length) return null;
  return (
    <section aria-labelledby="changes">
      <SectionTitle id="changes" aside={`Version ${plan.version}`}>
        What changed
      </SectionTitle>
      <ol className="flex flex-col gap-4">
        {list.map(({ r, times }) => (
          <li key={r.version} className="text-sm">
            <p className="font-bold text-ink">
              {triggerLabel[r.trigger] ?? "Updated"}{" "}
              <span className="font-normal text-ink-muted tabular-nums">
                · {new Date(r.created).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                {times > 1 ? ` · ${times} times` : ""}
              </span>
            </p>
            <ul className="mt-1 flex flex-col gap-1 text-ink-muted">
              {r.summary.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}
