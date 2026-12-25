"use client";
import type { learning as L } from "@atlas/contracts";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  MoreHorizontal,
  RotateCcw,
  Shuffle,
  SkipForward,
  Timer,
  Undo2,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useId, useState } from "react";
import { ShelfMark } from "@/components/shelf";
import { Button, cx, showCurrent, Tag } from "@/components/ui";
import { messageOf } from "@/lib/api";
import { useActivityAction } from "@/lib/learning";

export const skillName: Record<L.LearningSkill, string> = {
  reading: "Reading",
  listening: "Listening",
  writing: "Writing",
  speaking: "Speaking",
  language: "Vocabulary and grammar",
};
export const skillInk: Record<L.LearningSkill, string> = {
  reading: "text-reading-ink",
  listening: "text-listening-ink",
  writing: "text-writing-ink",
  speaking: "text-speaking-ink",
  language: "text-vocabulary-ink",
};
export const skillFill: Record<L.LearningSkill, string> = {
  reading: "bg-reading",
  listening: "bg-listening",
  writing: "bg-writing",
  speaking: "bg-speaking",
  language: "bg-vocabulary",
};

const kindMark: Record<L.ActivityKind, string> = {
  vocabulary_review: "V",
  resume_practice: "",
  course_lesson: "CRS",
  course_start: "CRS",
  workbook_review: "WB",
  textbook_study: "TB",
  reading_practice: "R",
  listening_practice: "L",
  writing_practice: "W",
  speaking_practice: "S",
  feedback_review: "AI",
  diagnostic: "",
  mock_exam: "EX",
};
const skillMark: Record<L.LearningSkill, string> = {
  reading: "R",
  listening: "L",
  writing: "W",
  speaking: "S",
  language: "V",
};
export function markOf(a: Pick<L.PlannedActivity, "kind" | "skill">) {
  return kindMark[a.kind] || (a.skill ? skillMark[a.skill] : "");
}

/** Kinds the learner marks done themselves; everything else completes from the real record. */
const manual = new Set<L.ActivityKind>([
  "textbook_study",
  "feedback_review",
  "diagnostic",
  "vocabulary_review",
]);
const startLabel: Partial<Record<L.ActivityKind, string>> = {
  resume_practice: "Resume",
  vocabulary_review: "Review",
  course_lesson: "Open lesson",
  course_start: "View course",
  workbook_review: "Review mistakes",
  textbook_study: "Open book",
  feedback_review: "Read feedback",
  diagnostic: "Choose a check",
  mock_exam: "Open exams",
};

export const dayLabel = (date: string, today: string) => {
  if (date === today) return "Today";
  const d = new Date(`${date}T00:00:00`);
  const t = new Date(`${today}T00:00:00`);
  const diff = Math.round((d.getTime() - t.getTime()) / 86_400_000);
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Earlier";
  return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
};
export const shortDay = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
export const minutes = (n: number) =>
  n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ""}` : `${n} min`;

/** The neutral mark for things that span skills (diagnostic). */
function NeutralMark({ text }: { text: string }) {
  return (
    <span
      aria-hidden
      className="inline-flex h-7 min-w-12 items-center justify-center rounded-md border-[1.5px] border-dashed border-primary-ink/55 px-1.5 text-xs font-extrabold tracking-[0.04em] text-primary-ink"
    >
      {text}
    </span>
  );
}

/** One planned activity. `next` marks the single activity the plan suggests doing now. */
export function ActivityRow({
  activity: a,
  today,
  next,
}: {
  activity: L.PlannedActivity;
  today: string;
  next?: boolean;
}) {
  const action = useActivityAction();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState(false);
  const id = useId();
  const mark = markOf(a);
  const done = a.status === "completed";
  const closed = ["completed", "skipped", "withdrawn", "replaced", "deferred"].includes(a.status);
  const practice = a.kind.endsWith("_practice") && a.kind !== "resume_practice";
  const go = () =>
    action.mutate(
      { id: a.id, action: "start" },
      {
        onSuccess: (r) => {
          const href = r.href ?? a.href;
          if (href) router.push(href);
        },
      },
    );
  const primary =
    a.status === "in_progress" && a.practiceId
      ? "Continue"
      : practice
        ? a.ref.timed
          ? "Start timed"
          : "Start"
        : (startLabel[a.kind] ?? "Open");
  return (
    <li data-tour="activity" className={cx("@container border-b border-rule last:border-b-0", closed && "bg-surface-sunk/40")}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-2 px-4 py-3.5 @xl:grid-cols-[auto_minmax(0,1fr)_auto] @xl:px-5">
        {mark ? <ShelfMark mark={mark} className="mt-0.5" /> : <NeutralMark text="CHK" />}
        <div className="min-w-0">
          <p
            className={cx(
              "font-bold text-ink",
              done && "text-ink-muted line-through decoration-1",
              a.status === "withdrawn" && "text-ink-muted",
            )}
          >
            {a.title}
          </p>
          {a.detail ? <p className="mt-0.5 text-[0.8125rem] text-ink-muted">{a.detail}</p> : null}
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-ink-muted">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock aria-hidden className="size-3.5" />
              {minutes(a.minutes)}
            </span>
            {a.ref.timed ? (
              <span className="inline-flex items-center gap-1">
                <Timer aria-hidden className="size-3.5" /> Test timing
              </span>
            ) : null}
            {a.mode === "ai_optional" ? <span className="text-ai-ink">AI feedback optional</span> : null}
          </p>
          <div className="mt-1.5">
            <button
              type="button"
              aria-expanded={why}
              aria-controls={`${id}-why`}
              onClick={() => setWhy(!why)}
              className="inline-flex min-h-8 items-center gap-1 text-[0.8125rem] font-bold text-primary-ink underline-offset-4 hover:underline pointer-coarse:min-h-11"
            >
              Why this?
              <ChevronDown
                aria-hidden
                className={cx("size-3.5 transition-transform duration-150", why && "rotate-180")}
              />
            </button>
            <div id={`${id}-why`} hidden={!why} className="mt-1 max-w-prose text-sm text-ink">
              <p>{a.reason.text}</p>
              {a.evidence.length ? (
                <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[0.8125rem]">
                  {a.evidence.map((e) => (
                    <li key={`${e.kind}:${e.id}:${e.label}`}>
                      {e.href ? (
                        <Link href={e.href} className="text-primary-ink underline underline-offset-4">
                          {e.label}
                        </Link>
                      ) : (
                        <span className="text-ink-muted">{e.label}</span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
        </div>
        <div className="col-span-2 flex flex-wrap items-center gap-2 @xl:col-span-1 @xl:justify-end">
          <State a={a} />
          {!closed ? (
            <>
              <Button
                size="sm"
                variant={next ? "primary" : "secondary"}
                busy={action.isPending && action.variables?.action === "start"}
                onClick={go}
              >
                {primary}
                <ArrowRight aria-hidden className="size-4" />
              </Button>
              <Button
                size="sm"
                variant="quiet"
                aria-expanded={open}
                aria-controls={`${id}-more`}
                onClick={() => setOpen(!open)}
                aria-label={`More options for ${a.title}`}
              >
                <MoreHorizontal aria-hidden className="size-4" />
              </Button>
            </>
          ) : a.status === "skipped" ? (
            <Button
              size="sm"
              variant="quiet"
              busy={action.isPending}
              onClick={() => action.mutate({ id: a.id, action: "restore" })}
            >
              <Undo2 aria-hidden className="size-4" /> Restore
            </Button>
          ) : null}
        </div>
      </div>
      {!closed ? (
        <div
          id={`${id}-more`}
          hidden={!open}
          className="flex flex-wrap gap-2 border-t border-dashed border-rule px-4 py-3 @xl:pl-[5.5rem]"
        >
          {manual.has(a.kind) ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={action.isPending}
              onClick={() => action.mutate({ id: a.id, action: "complete" })}
            >
              <Check aria-hidden className="size-4" /> Mark done
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="quiet"
            disabled={action.isPending}
            onClick={() => action.mutate({ id: a.id, action: "defer" })}
          >
            <RotateCcw aria-hidden className="size-4" /> Move to next study day
          </Button>
          {a.status === "planned" && a.kind !== "resume_practice" ? (
            <Button
              size="sm"
              variant="quiet"
              disabled={action.isPending}
              onClick={() => action.mutate({ id: a.id, action: "replace" })}
            >
              <Shuffle aria-hidden className="size-4" /> Suggest another
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="quiet"
            disabled={action.isPending}
            onClick={() => action.mutate({ id: a.id, action: "skip" })}
          >
            <SkipForward aria-hidden className="size-4" /> Skip
          </Button>
          {a.day > today || a.status === "planned" ? <Reschedule a={a} today={today} /> : null}
        </div>
      ) : null}
      {action.error ? (
        <p role="alert" className="px-4 pb-3 text-sm text-wrong sm:pl-[5.5rem]">
          {messageOf(action.error)}
        </p>
      ) : null}
    </li>
  );
}

function Reschedule({ a, today }: { a: L.PlannedActivity; today: string }) {
  const action = useActivityAction();
  const id = useId();
  const max = new Date(`${today}T00:00:00`);
  max.setDate(max.getDate() + 60);
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const day = new FormData(e.currentTarget).get("day");
        if (typeof day === "string" && day) action.mutate({ id: a.id, action: "reschedule", day });
      }}
    >
      <label htmlFor={id} className="text-sm font-bold text-ink">
        Move to
      </label>
      <input
        id={id}
        name="day"
        type="date"
        min={today}
        max={max.toLocaleDateString("en-CA")}
        defaultValue={a.day}
        className="min-h-9 rounded-lg border border-rule-strong bg-surface-raised px-2 text-sm text-ink pointer-coarse:min-h-11"
      />
      <Button size="sm" type="submit" variant="quiet" busy={action.isPending}>
        Move
      </Button>
    </form>
  );
}

function State({ a }: { a: L.PlannedActivity }) {
  switch (a.status) {
    case "completed":
      return (
        <Tag tone="correct">
          <Check aria-hidden className="size-3.5" /> Done
        </Tag>
      );
    case "in_progress":
      return <Tag tone="ready">In progress</Tag>;
    case "skipped":
      return <Tag>Skipped</Tag>;
    case "withdrawn":
      return <Tag tone="warn">No longer available</Tag>;
    default:
      return a.origin === "learner" ? (
        <Tag>Added by you</Tag>
      ) : a.origin === "moved" ? (
        <Tag>Moved</Tag>
      ) : !a.required ? (
        <Tag>Optional</Tag>
      ) : null;
  }
}

const tabs = [
  { href: "/learning", label: "Today and this week" },
  { href: "/learning/roadmap", label: "Roadmap" },
  { href: "/learning/diagnostic", label: "Placement checks" },
  { href: "/learning/review", label: "Weekly review" },
  { href: "/learning/readiness", label: "Readiness" },
  { href: "/learning/settings", label: "Plan settings" },
];
export function LearningNav() {
  const path = usePathname();
  return (
    <nav aria-label="Study plan" data-tour="plan-nav" ref={showCurrent} className="scroll-fade-x -mx-3 mb-6 px-3 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1 border-b border-rule">
        {tabs.map((t) => {
          const active = t.href === "/learning" ? path === "/learning" : path.startsWith(t.href);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-bold transition-colors duration-150",
                  active
                    ? "border-primary text-primary-ink"
                    : "border-transparent text-ink-muted hover:border-rule-strong hover:text-ink",
                )}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
