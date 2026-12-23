"use client";
import { BookReviews, ResumeReading, useShelf } from "@/components/textbooks";
import { NextStep } from "@/components/companion/next-step";
import { CourseShortcut } from "@/components/learn/courses";
import * as c from "@atlas/contracts";
import type { AssessmentSummary, Card, Coverage, Overview as OverviewData, Practice, Preferences, SkillProgress } from "@atlas/contracts";
import { useQueries } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { learning as L } from "@atlas/contracts";
import { api, messageOf } from "@/lib/api";
import { useActivityAction, useLearningProfile, usePlan } from "@/lib/learning";
import {
  isOpenAssessment,
  useAssessments,
  useCoverage,
  useDue,
  useExercises,
  useHistory,
  useMe,
  useOverview,
  useSkillProgress,
  useSupplements,
  useVocabularyProgress,
} from "@/lib/queries";
import { useSessionTitle } from "@/lib/titles";
import { ShelfMark, inkClass, inkFor, markFor } from "@/components/shelf";
import { Failure, LinkButton, Skeleton, cx } from "@/components/ui";

const skills = ["writing", "speaking", "reading", "listening"] as const;
type Skill = (typeof skills)[number];
type Ink = keyof typeof inkClass;
const skillHref: Record<Skill, string> = { writing: "/writing", speaking: "/speaking", reading: "/reading", listening: "/listening" };
const skillName: Record<Skill, string> = { writing: "Writing", speaking: "Speaking", reading: "Reading", listening: "Listening" };
const inkText: Record<Ink, string> = {
  writing: "text-writing-ink",
  speaking: "text-speaking-ink",
  reading: "text-reading-ink",
  listening: "text-listening-ink",
  vocabulary: "text-vocabulary-ink",
  textbook: "text-textbook-ink",
  ai: "text-ai-ink",
};
const inkFill: Record<Ink, string> = {
  writing: "bg-writing",
  speaking: "bg-speaking",
  reading: "bg-reading",
  listening: "bg-listening",
  vocabulary: "bg-vocabulary",
  textbook: "bg-textbook",
  ai: "bg-ai",
};
const WEEK = 7 * 86_400_000;

function daysToExam(p?: Preferences) {
  if (!p?.exam) return null;
  return Math.ceil((Date.parse(`${p.exam}T00:00:00`) - Date.now()) / 86_400_000);
}
const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
const longDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const stampDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }).toUpperCase();

/** A decorative machine-readable line built only from the learner's own name and settings. */
function mrz(name: string, p?: Preferences) {
  const clean = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/gi, "D")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "<");
  const parts = ["P<ATLAS", clean(name)];
  if (p?.module) parts.push(clean(p.module));
  if (p?.target) parts.push(String(p.target).replace(".", "<"));
  return `${parts.join("<<")}${"<".repeat(44)}`.slice(0, 44);
}

export function Overview() {
  const me = useMe();
  const history = useHistory(undefined, 0, 50);
  const vocab = useVocabularyProgress();
  const progress = useSkillProgress();
  const recent = useAssessments().data?.find(a=>["completed","completed_with_uncertainty","partially_completed"].includes(a.status));
  const sessions = history.data ?? [];
  const due = vocab.data?.due ?? 0;
  const cards = vocab.data?.cards ?? 0;
  return (
    <>
      <section aria-labelledby="passport-name" className="cover relative overflow-hidden">
        <div className="mx-auto w-full max-w-[90rem] px-3 pt-5 pb-8 sm:px-6 lg:px-10 lg:pt-9 lg:pb-12">
          <div className="rise grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-[1.375rem] shadow-3 ring-1 ring-white/[0.07] lg:grid-cols-2">
            <DataPage
              name={me.data?.name}
              preferences={me.data?.preferences}
              sessions={sessions}
              loading={me.isPending || history.isPending || vocab.isPending}
              due={due}
              cards={cards}
            />
            <EntryPage
              sessions={sessions}
              loading={history.isPending || vocab.isPending}
              failed={history.error ?? vocab.error}
              retry={() => {
                history.refetch();
                vocab.refetch();
              }}
              due={due}
              cards={cards}
              preferred={me.data?.preferences?.skills}
            />
          </div>
        </div>
      </section>
      <div className="guilloche">
        <div className="mx-auto w-full max-w-[90rem] px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
          <Stamps sessions={sessions} progress={progress.data} due={due} cards={cards} />
          <div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-12 lg:grid-cols-[minmax(0,1.55fr)_minmax(19rem,1fr)]">
            <QuestionBank />
            <aside className="flex flex-col gap-12">
              <NextStep evidenceOnly />
              <TodayPlan />
              <CourseShortcut /><ResumeReading /><BookReviews />
              <DuePanel due={due} cards={cards} loading={vocab.isPending} />
              {recent && <Link className="flex items-center gap-3 py-2 font-bold hover:underline" href={"/assessments/"+recent.id}><ShelfMark mark="AI" />Latest {recent.skill} feedback{recent.status==="partially_completed"?" (partial)":""}</Link>}
              <Recently sessions={sessions} loading={history.isPending} />
            </aside>
          </div>
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------- data page */

function Field({ label, children, href }: { label: string; children: React.ReactNode; href?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[0.6875rem] font-bold tracking-[0.14em] text-on-cover-muted uppercase">{label}</dt>
      <dd className="mt-1 text-lg font-bold text-on-cover sm:text-xl">
        {href ? (
          <Link href={href} className="underline-offset-4 hover:underline">
            {children}
          </Link>
        ) : (
          children
        )}
      </dd>
    </div>
  );
}

function Sub({ children }: { children: React.ReactNode }) {
  return <span className="ml-1.5 text-[0.8125rem] font-medium text-on-cover-muted">{children}</span>;
}

function DataPage({
  name,
  preferences: p,
  sessions,
  loading,
  due,
  cards,
}: {
  name?: string;
  preferences?: Preferences;
  sessions: Practice[];
  loading: boolean;
  due: number;
  cards: number;
}) {
  const days = daysToExam(p);
  const week = sessions.filter((s) => s.status === "completed" && Date.now() - Date.parse(s.started) < WEEK);
  const weekSkills = [...new Set(week.map((s) => s.skill))];
  return (
    <div className="relative flex min-h-[19rem] flex-col bg-[linear-gradient(160deg,var(--color-passport-data-start),var(--color-passport-data-end))] p-6 sm:p-8 lg:p-10">
      <div aria-hidden className="absolute inset-0 bg-[repeating-radial-gradient(circle_at_20%_120%,rgb(47_207_156/0.08)_0_1px,transparent_1px_9px)]" />
      <div className="relative flex flex-1 flex-col">
        <h1 id="passport-name" className="text-[2rem] leading-[1.1] font-extrabold tracking-[-0.03em] text-on-cover sm:text-[2.5rem] lg:text-[2.75rem]">
          {name ?? <span className="inline-block h-10 w-64 max-w-full animate-pulse rounded-md bg-white/10" />}
        </h1>
        {p?.module || loading ? <p className="mt-1.5 text-sm text-on-cover-muted">{p?.module ? `${p.module} module` : "\u00a0"}</p> : null}
        {loading ? (
          <Skeleton className="mt-6 h-48 bg-white/10 sm:mt-7 sm:h-40" />
        ) : (
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 sm:mt-7">
            <Field label="Target" href={p?.target ? undefined : "/settings"}>
              {p?.target ? `Band ${p.target.toFixed(1)}` : <span className="text-base text-on-cover-muted">Set a target</span>}
            </Field>
            <Field label="Exam date" href={p?.exam ? undefined : "/settings"}>
              {p?.exam ? (
                <>
                  {longDate(p.exam)}
                  {days !== null && days >= 0 ? <Sub><span className="whitespace-nowrap">{days === 0 ? "today" : `${days} ${days === 1 ? "day" : "days"}`}</span></Sub> : <Sub>passed</Sub>}
                </>
              ) : (
                <span className="text-base text-on-cover-muted">Add your date</span>
              )}
            </Field>
            <Field label="This week" href="/history">
              <span className="whitespace-nowrap">
                {week.length} {week.length === 1 ? "session" : "sessions"}
              </span>
              {weekSkills.length ? <span className="mt-0.5 block text-[0.8125rem] font-medium text-on-cover-muted">{weekSkills.join(", ")}</span> : null}
            </Field>
            <Field label="Words due" href={due ? "/vocabulary/review" : "/vocabulary"}>
              {due}
              <Sub>{cards ? `of ${cards.toLocaleString()} in your deck` : "no deck yet"}</Sub>
            </Field>
          </dl>
        )}
        <p aria-hidden className="mt-auto truncate pt-8 font-mono text-[0.8125rem] tracking-[0.18em] text-passport-machine">
          {name ? mrz(name, p) : "\u00a0"}
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ entry page */

function EntryPage(props: {
  sessions: Practice[];
  loading: boolean;
  failed: unknown;
  retry: () => void;
  due: number;
  cards: number;
  preferred?: Preferences["skills"];
}) {
  const open = useAssessments(true);
  const reviewing = (open.data ?? []).filter((a) => isOpenAssessment(a.status));
  const plan = usePlan();
  const planned = plan.data?.exists && !plan.data.paused ? plan.data.next : null;
  return (
    <div className="relative flex min-h-[19rem] flex-col border-t border-dashed border-white/15 bg-[linear-gradient(200deg,var(--color-passport-entry-start),var(--color-passport-entry-end))] p-6 sm:p-8 lg:border-t-0 lg:border-l lg:p-10">
      <div aria-hidden className="absolute inset-0 bg-[repeating-radial-gradient(circle_at_90%_-20%,rgb(129_140_248/0.07)_0_1px,transparent_1px_9px)]" />
      <div className="relative flex flex-1 flex-col">
        <h2 className="sr-only">Next entry</h2>
        <div className="flex-1">
          {props.loading || plan.isPending ? (
            <Skeleton className="h-64 bg-white/10" />
          ) : props.failed ? (
            <Failure message={messageOf(props.failed)} retry={props.retry} />
          ) : planned ? (
            <PlanVisa activity={planned} />
          ) : (
            <NextUp sessions={props.sessions} due={props.due} cards={props.cards} preferred={props.preferred} />
          )}
        </div>
        {reviewing.length ? <ReviewStamp assessments={reviewing} /> : null}
      </div>
    </div>
  );
}

/** Pending AI feedback, shown as an inked stamp that stays until the result is ready. */
function ReviewStamp({ assessments }: { assessments: AssessmentSummary[] }) {
  const first = assessments[0];
  return (
    <Link
      href={assessments.length === 1 ? `/assessments/${first.id}` : "/assessments"}
      className="group mt-5 flex items-center gap-4 self-start rounded-xl pr-3"
    >
      <span
        aria-hidden
        className="grid size-[4.5rem] shrink-0 -rotate-12 place-items-center rounded-full border-[3px] border-double border-passport-review/80 text-center text-[0.5625rem] leading-tight font-extrabold tracking-[0.1em] text-passport-review"
      >
        FEEDBACK
        <br />
        IN REVIEW
      </span>
      <span className="text-sm text-on-cover-muted group-hover:text-on-cover">
        <strong className="block text-on-cover">
          {assessments.length === 1 ? "AI feedback in progress" : `${assessments.length} AI assessments in progress`}
        </strong>
        {first.area} · requested {shortDate(first.created)}
      </span>
    </Link>
  );
}

/** The one next action. Open sessions first, then due words, then the least recently practised skill. */
function NextUp({ sessions, due, cards, preferred }: { sessions: Practice[]; due: number; cards: number; preferred?: Preferences["skills"] }) {
  const open = sessions.filter((s) => s.status === "in_progress");
  if (open.length) return <ResumeVisa session={open[0]} more={open.length - 1} />;
  if (due > 0)
    return (
      <Visa
        ink="vocabulary"
        kicker="Vocabulary · spaced review"
        title={`Review ${due} ${due === 1 ? "word" : "words"} due today`}
        detail="A few minutes now keeps them from slipping."
        href="/vocabulary/review"
        action="Start review"
      />
    );
  const order = preferred?.length ? [...preferred, ...skills.filter((s) => !preferred.includes(s))] : [...skills];
  const last = new Map<string, number>();
  for (const s of sessions) if (s.status === "completed" && !last.has(s.skill)) last.set(s.skill, Date.parse(s.started));
  const untried = order.filter((s) => !last.has(s));
  const next = (untried[0] ?? [...order].sort((a, b) => (last.get(a) ?? 0) - (last.get(b) ?? 0))[0]) as Skill;
  const detail = !sessions.length
    ? "Nothing practised yet. Open the question bank and pick a task that interests you."
    : untried.length
      ? `You have not completed any ${skillName[next].toLowerCase()} practice yet.`
      : `Your least recent skill, last completed ${shortDate(new Date(last.get(next) ?? 0).toISOString())}.`;
  return (
    <Visa
      ink={next}
      kicker={`${skillName[next]} · suggested`}
      title={`Practise ${skillName[next]}`}
      detail={cards === 0 && sessions.length ? `${detail} You can also start a vocabulary deck.` : detail}
      href={skillHref[next]}
      action="Choose a task"
    />
  );
}

function ResumeVisa({ session, more }: { session: Practice; more: number }) {
  const title = useSessionTitle(session);
  const skill = session.skill as Skill;
  return (
    <Visa
      ink={skill}
      kicker={`${skillName[skill]} · in progress`}
      title={title.data ? title.data.title : <Skeleton className="h-6 w-72 max-w-full bg-white/10" />}
      detail={`Started ${shortDate(session.started)}${session.seconds ? " · test conditions" : ""}${more > 0 ? ` · ${more} more in progress` : ""}`}
      href={`/practice/${session.id}`}
      action="Resume"
    />
  );
}

/* The visa sits on the cover in both themes, so it uses the cover-side inks directly. */
const visaInk = {
  writing: { box: "from-passport-writing/18 to-passport-writing/[0.04] ring-passport-writing/40", kicker: "text-passport-writing-label" },
  speaking: { box: "from-passport-speaking/18 to-passport-speaking/[0.04] ring-passport-speaking/40", kicker: "text-passport-speaking-label" },
  reading: { box: "from-passport-reading/18 to-passport-reading/[0.04] ring-passport-reading/40", kicker: "text-passport-reading-label" },
  listening: { box: "from-passport-listening/18 to-passport-listening/[0.04] ring-passport-listening/40", kicker: "text-passport-listening-label" },
  vocabulary: { box: "from-passport-vocabulary/18 to-passport-vocabulary/[0.04] ring-passport-vocabulary/40", kicker: "text-passport-vocabulary-label" },
  textbook: { box: "from-passport-textbook/18 to-passport-textbook/[0.04] ring-passport-textbook/40", kicker: "text-passport-textbook-label" },
} as const;
const entryButton =
  "mt-5 inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-xl bg-foil px-5 font-extrabold text-cover shadow-[0_0_28px_rgb(47_207_156/0.4)] transition-[background-color,box-shadow] duration-200 hover:bg-passport-hover hover:shadow-[0_0_36px_rgb(47_207_156/0.55)] disabled:opacity-70";

const planInk = (a: L.PlannedActivity): keyof typeof visaInk =>
  a.kind === "course_lesson" || a.kind === "course_start" || a.kind === "textbook_study" || a.kind === "workbook_review"
    ? "textbook"
    : a.skill === "language" || a.kind === "vocabulary_review"
      ? "vocabulary"
      : a.skill && a.skill in visaInk
        ? (a.skill as keyof typeof visaInk)
        : "reading";
const planKicker: Partial<Record<L.ActivityKind, string>> = {
  vocabulary_review: "Vocabulary",
  resume_practice: "In progress",
  course_lesson: "Course lesson",
  course_start: "Course",
  workbook_review: "Workbook",
  textbook_study: "Textbook",
  feedback_review: "Feedback",
  diagnostic: "Placement check",
  mock_exam: "Mock exam",
};

/** Today's next planned activity, with its reason. Starting it goes straight to the work. */
function PlanVisa({ activity: a }: { activity: L.PlannedActivity }) {
  const start = useActivityAction();
  const router = useRouter();
  const ink = planInk(a);
  const skill = a.skill && a.skill !== "language" ? skillName[a.skill as Skill] : null;
  return (
    <Visa
      ink={ink}
      kicker={`Today's plan · ${planKicker[a.kind] ?? skill ?? "Study"}`}
      title={a.title}
      detail={`${a.minutes} min · ${a.reason.text}`}
      action={a.status === "in_progress" ? "Continue" : "Start"}
      busy={start.isPending}
      error={start.error ? messageOf(start.error) : undefined}
      onAction={() => start.mutate({ id: a.id, action: "start" }, { onSuccess: (r) => router.push(r.href ?? a.href ?? "/learning") })}
      more={{ href: "/learning", label: "See today's plan" }}
    />
  );
}

function Visa({
  ink,
  kicker,
  title,
  detail,
  href,
  action,
  onAction,
  busy,
  error,
  more,
}: {
  ink: keyof typeof visaInk;
  kicker: string;
  title: React.ReactNode;
  detail: string;
  href?: string;
  action: string;
  onAction?: () => void;
  busy?: boolean;
  error?: string;
  more?: { href: string; label: string };
}) {
  const v = visaInk[ink];
  return (
    <div className={cx("rounded-2xl bg-gradient-to-br p-5 ring-1 ring-inset sm:p-6", v.box)}>
      <div className="line-clamp-3 text-xl leading-snug font-bold text-on-cover sm:text-[1.375rem]">{title}</div>
      <p className="mt-2 line-clamp-3 text-sm text-on-cover-muted">
        <span className={cx("font-bold", v.kicker)}>{kicker}</span> · {detail}
      </p>
      <div className="flex flex-wrap items-center gap-x-5">
        {onAction ? (
          <button type="button" onClick={onAction} disabled={busy} aria-busy={busy || undefined} className={entryButton}>
            {action}
            <ArrowRight aria-hidden className="size-4" />
          </button>
        ) : (
          <Link href={href ?? "/"} className={entryButton}>
            {action}
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        )}
        {more ? (
          <Link href={more.href} className="mt-5 inline-flex min-h-11 items-center text-sm font-bold text-on-cover underline-offset-4 hover:underline">
            {more.label}
          </Link>
        ) : null}
      </div>
      {error ? <p role="alert" className="mt-3 text-sm text-passport-speaking-label">{error}</p> : null}
    </div>
  );
}

/* ---------------------------------------------------------------- stamps */

type StampData = { key: string; ink: Ink; code: string; label: string; href: string; count?: number; unit: string; done: number; last?: string };

function Stamps({ sessions, progress, due, cards }: { sessions: Practice[]; progress?: SkillProgress; due: number; cards: number }) {
  const coverage = useCoverage();
  const overview = useOverview();
  const exercises = useExercises();
  const ready = (pattern: RegExp) =>
    (coverage.data ?? []).filter((r) => r.unit === "canonical prompts" && pattern.test(r.area)).reduce((n, r) => n + r.ready, 0);
  const lastDone = (skill: Skill) => sessions.find((s) => s.skill === skill && s.status === "completed")?.started;
  const done = (skill: Skill) => progress?.find((p) => p.skill === skill)?.completed ?? 0;
  const counted = Boolean(coverage.data && overview.data);
  const list: StampData[] = [
    { key: "writing", ink: "writing", code: "WRITE", label: "Writing", href: "/writing", count: counted ? ready(/Writing Task/) : undefined, unit: "Task 1 and Task 2 prompts ready", done: done("writing"), last: lastDone("writing") },
    { key: "speaking", ink: "speaking", code: "SPEAK", label: "Speaking", href: "/speaking", count: counted ? ready(/Speaking Part/) : undefined, unit: "Part 1, 2 and 3 questions ready", done: done("speaking"), last: lastDone("speaking") },
    { key: "reading", ink: "reading", code: "READ", label: "Reading", href: "/reading", count: overview.data?.complete_reading, unit: "complete papers, plus single passages", done: done("reading"), last: lastDone("reading") },
    { key: "listening", ink: "listening", code: "LISTEN", label: "Listening", href: "/listening", count: exercises.data?.length, unit: "exercises with audio", done: done("listening"), last: lastDone("listening") },
  ];
  return (
    <section aria-labelledby="stamps-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="stamps-title" className="text-xl font-extrabold tracking-tight text-ink">
          Visa pages
        </h2>
        <p className="text-sm text-ink-muted">A skill is stamped once you complete practice in it.</p>
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        {list.map((s, i) => (
          <li key={s.key} className="rise" style={{ "--i": i + 2 } as React.CSSProperties}>
            <StampCard s={s} />
          </li>
        ))}
        <li className="rise col-span-2 lg:col-span-1" style={{ "--i": 6 } as React.CSSProperties}>
          <StampCard
            vocabulary
            s={{
              key: "vocabulary",
              ink: "vocabulary",
              code: "WORDS",
              label: "Vocabulary",
              href: due ? "/vocabulary/review" : "/vocabulary",
              count: due,
              unit: cards ? `due today of ${cards.toLocaleString()} in your deck` : "due · start a deck from the explorer",
              done: 0,
            }}
          />
        </li>
      </ul>
    </section>
  );
}

function StampCard({ s, vocabulary }: { s: StampData; vocabulary?: boolean }) {
  const stamped = vocabulary ? (s.count ?? 0) > 0 : s.done > 0 || Boolean(s.last);
  return (
    <Link
      href={s.href}
      className="group relative flex h-full min-h-[11.5rem] flex-col rounded-2xl border border-dashed border-rule-strong/50 bg-paper/60 p-4 transition-[transform,border-color,background-color] duration-200 hover:-translate-y-0.5 hover:border-solid hover:border-rule-strong hover:bg-surface sm:p-5"
    >
      <span
        aria-hidden
        className={cx(
          "grid size-16 place-items-center rounded-full border-4 text-center text-[0.625rem] sm:size-[4.5rem] sm:text-[0.6875rem] leading-tight font-extrabold tracking-[0.08em] transition-transform duration-300",
          stamped ? cx(inkClass[s.ink], "stamp-in border-double -rotate-[10deg] bg-transparent group-hover:-rotate-[5deg]") : "border-2 border-dashed border-rule-strong text-ink-faint",
        )}
      >
        <span>
          {s.code}
          {!vocabulary && s.last ? <span className="mt-0.5 block text-[0.5625rem] tracking-[0.06em]">{stampDate(s.last)}</span> : null}
        </span>
      </span>
      <span className="absolute top-4 right-3 text-[1.375rem] sm:text-[1.625rem] leading-none font-extrabold tracking-tight text-ink tabular-nums sm:top-5 sm:right-5">
        {s.count === undefined ? <span className="inline-block h-7 w-12 animate-pulse rounded-md bg-surface-sunk" /> : s.count.toLocaleString()}
      </span>
      <span className="mt-4 text-base font-bold text-ink group-hover:text-primary-ink">{s.label}</span>
      <span className="mt-0.5 text-[0.8125rem] leading-snug text-ink-muted">{s.unit}</span>
      {!vocabulary ? (
        <span className={cx("mt-auto pt-3 text-xs font-bold", s.done ? inkText[s.ink] : "text-ink-faint")}>
          {s.done ? `${s.done} completed` : s.last ? "Completed" : "No entries yet"}
        </span>
      ) : null}
    </Link>
  );
}

/* ---------------------------------------------------------- question bank */

function SectionTitle({ id, children, aside }: { id: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 id={id} className="text-xl font-extrabold tracking-tight text-ink">
        {children}
      </h2>
      {aside ? <span className="text-sm text-ink-muted">{aside}</span> : null}
    </div>
  );
}

function QuestionBank() {
  const coverage = useCoverage();
  const overview = useOverview();
  return (
    <section aria-labelledby="bank">
      <SectionTitle id="bank" aside={overview.data ? `${overview.data.individual_questions.toLocaleString()} individual questions` : undefined}>
        Question bank
      </SectionTitle>
      {coverage.error || overview.error ? (
        <Failure
          message={messageOf(coverage.error ?? overview.error)}
          retry={() => {
            coverage.refetch();
            overview.refetch();
          }}
        />
      ) : !coverage.data || !overview.data ? (
        <Skeleton className="h-80 rounded-2xl" />
      ) : (
        <BankRows coverage={coverage.data} overview={overview.data} />
      )}
      <p className="mt-3 text-xs text-ink-muted">
        Counts come from the current import. The bar shows how much of each set is ready to practise; the rest is reference only.
      </p>
    </section>
  );
}

type Row = { href: string; label: string; mark: string; count: number; unit: string; ready?: number; total?: number };

function BankRows({ coverage, overview }: { coverage: Coverage; overview: OverviewData }) {
  const exercises = useExercises();
  const guides = useSupplements();
  const prompts = (area: string) => coverage.find((r) => r.area === area && r.unit === "canonical prompts");
  const positions = (word: string) => coverage.filter((r) => r.unit === "answer positions" && r.area.includes(word)).reduce((n, r) => n + r.total, 0);
  const e = overview.entities;
  const list: Row[] = [];
  for (const [area, label, mark, q] of [
    ["Academic Writing Task 1", "Academic Writing 1", "AW1", "module=Academic&task=1"],
    ["Academic Writing Task 2", "Academic Writing 2", "AW2", "module=Academic&task=2"],
    ["General Training Writing Task 1", "General Writing 1", "GW1", "module=General+Training&task=1"],
    ["General Training Writing Task 2", "General Writing 2", "GW2", "module=General+Training&task=2"],
  ] as const) {
    const r = prompts(area);
    if (r) list.push({ href: `/writing?${q}`, label, mark, count: r.ready, unit: `ready of ${r.total.toLocaleString()}`, ready: r.ready, total: r.total });
  }
  const sp = ["Speaking Part 1", "Speaking Part 2", "Speaking Part 3"].map(prompts);
  const spReady = sp.reduce((n, r) => n + (r?.ready ?? 0), 0);
  const spTotal = sp.reduce((n, r) => n + (r?.total ?? 0), 0);
  if (spTotal) list.push({ href: "/speaking", label: "Speaking 1 · 2 · 3", mark: "S", count: spReady, unit: `ready of ${spTotal.toLocaleString()}`, ready: spReady, total: spTotal });
  list.push({ href: "/reading", label: "Reading", mark: "R", count: overview.complete_reading, unit: `full papers · ${positions("Reading")} questions` });
  list.push({ href: "/listening", label: "Listening", mark: "L", count: exercises.data?.length ?? 0, unit: `exercises · ${positions("Listening")} questions` });
  list.push({ href: "/vocabulary", label: "Vocabulary", mark: "V", count: e.vocabulary ?? 0, unit: "entries" });
  const shelf = useShelf();
  if(shelf.data) list.push({href:"/textbooks",label:"Textbooks",mark:"TB",count:shelf.data.filter(b=>b.id!=="field-guide").length,unit:"titles"});
  list.push({ href: "/library", label: "Library", mark: "LIB", count: (e.assessment ?? 0) + (e.scripts ?? 0) + (e.phrases ?? 0) + (guides.data?.length ?? 0), unit: "resources" });
  return (
    <ul className="overflow-hidden rounded-2xl border border-rule bg-surface shadow-1">
      {list.map((d) => (
        <li key={d.label} className="border-b border-rule last:border-b-0">
          <Link
            href={d.href}
            className="group grid grid-cols-[auto_minmax(0,1fr)_minmax(min-content,auto)] items-center gap-x-3 px-4 py-3.5 transition-colors duration-150 hover:bg-surface-hover sm:px-5"
          >
            <ShelfMark mark={d.mark} />
            <span className="min-w-0">
              <span className="block font-bold text-ink group-hover:text-primary-ink">{d.label}</span>
              {d.total ? (
                <span role="img" aria-label={`${Math.round(((d.ready ?? 0) / d.total) * 100)}% ready`} className="mt-1.5 block h-1.5 max-w-64 overflow-hidden rounded-full bg-surface-sunk">
                  <span className={cx("block h-full rounded-full", inkFill[inkFor(d.mark)])} style={{ width: `${((d.ready ?? 0) / d.total) * 100}%` }} />
                </span>
              ) : null}
            </span>
            <span className="text-right">
              <span className="block text-lg leading-tight font-extrabold text-ink tabular-nums">{d.count.toLocaleString()}</span>
              <span className="ml-auto block max-w-36 text-xs text-ink-muted sm:max-w-none">{d.unit}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------ side panels */

/** Today's plan at a glance, or a quiet invitation for learners who have not decided. */
function TodayPlan() {
  const plan = usePlan();
  const profile = useLearningProfile();
  if (plan.isPending || profile.isPending || plan.error) return null;
  const p = plan.data;
  if (!p?.exists) {
    if (profile.data?.onboarding.status === "skipped" || profile.data?.onboarding.status === "completed") return null;
    return (
      <section aria-labelledby="plan-invite">
        <SectionTitle id="plan-invite">Study plan</SectionTitle>
        <p className="text-sm text-ink-muted">Optional: answer a few questions and Atlas suggests what to study each day, with the reason for each suggestion.</p>
        <LinkButton href="/learning/setup" variant="secondary" className="mt-4">
          {profile.data?.onboarding.status === "in_progress" ? "Continue setup" : "Set up a plan"}
        </LinkButton>
      </section>
    );
  }
  const today = p.days.find((d) => d.date === p.today);
  const list = (today?.activities ?? []).filter((a) => a.required);
  const done = list.filter((a) => a.status === "completed").length;
  return (
    <section aria-labelledby="plan-today">
      <SectionTitle id="plan-today" aside={<Link href="/learning" className="tap font-semibold text-primary-ink underline underline-offset-4">Study plan</Link>}>
        Today's plan
      </SectionTitle>
      {p.paused ? (
        <p className="text-sm text-ink-muted">Your plan is paused. Nothing is scheduled until you resume it.</p>
      ) : !today?.study || !list.length ? (
        <p className="text-sm text-ink-muted">{today?.study ? "Nothing required today." : "A rest day. Nothing is required."}</p>
      ) : (
        <>
          <p className="mb-3 text-sm text-ink-muted tabular-nums">
            {done} of {list.length} done · about {today.planned} of {today.budget} minutes
          </p>
          <ul className="overflow-hidden rounded-2xl border border-rule bg-surface shadow-1">
            {list.slice(0, 5).map((a) => (
              <li key={a.id} className="flex items-center gap-3 border-b border-rule px-4 py-2.5 text-sm last:border-b-0">
                <span aria-hidden className={cx("size-2 shrink-0 rounded-full", a.status === "completed" ? "bg-correct" : a.status === "in_progress" ? "bg-primary" : "border border-rule-strong")} />
                <span className={cx("min-w-0 flex-1 truncate", a.status === "completed" ? "text-ink-muted line-through" : "font-bold text-ink")}>{a.title}</span>
                <span className="text-xs text-ink-muted tabular-nums">{a.status === "completed" ? "done" : `${a.minutes} min`}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function DuePanel({ due, cards, loading }: { due: number; cards: number; loading: boolean }) {
  const list = useDue();
  const first = (list.data ?? []).slice(0, 6);
  const words = useQueries({
    queries: first.map((card: Card) => ({
      queryKey: ["entry", card.id],
      queryFn: () => api<c.VocabularyDetail>(`vocabulary/${card.id}`, { schema: c.vocabularyDetail }),
      staleTime: 10 * 60_000,
    })),
  });
  return (
    <section aria-labelledby="due">
      <SectionTitle id="due" aside={cards ? `${cards.toLocaleString()} in your deck` : undefined}>
        Due for review
      </SectionTitle>
      {loading ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : (
        <div className="rounded-2xl border border-rule bg-surface p-5 shadow-1">
          <p className="text-[2rem] leading-none font-extrabold tracking-tight text-ink tabular-nums">
            {due} <span className="text-base font-bold text-ink-muted">{due === 1 ? "word" : "words"}</span>
          </p>
          {due > 0 ? (
            <>
              <ul aria-label="Some of the words due" className="mt-4 mb-5 flex flex-wrap gap-1.5">
                {words.map((w, i) =>
                  w.data ? (
                    <li key={first[i].id} className="rounded-md bg-vocabulary-tint px-2 py-0.5 text-sm font-semibold text-vocabulary-ink">
                      {w.data.word}
                    </li>
                  ) : null,
                )}
                {due > first.length ? <li className="px-1 py-0.5 text-sm text-ink-muted tabular-nums">and {due - first.length} more</li> : null}
              </ul>
              <LinkButton href="/vocabulary/review" variant="secondary">
                Start review
              </LinkButton>
            </>
          ) : (
            <>
              <p className="mt-2 mb-5 text-sm text-ink-muted">
                {cards ? "Nothing due right now. Words come back on their schedule." : "Add words from the Vocabulary explorer to build a review deck."}
              </p>
              <LinkButton href="/vocabulary" variant="secondary">
                {cards ? "Find more words" : "Find words"}
              </LinkButton>
            </>
          )}
        </div>
      )}
    </section>
  );
}

const statusLabel = { in_progress: "In progress", completed: "Completed", abandoned: "Withdrawn" } as const;

function Recently({ sessions, loading }: { sessions: Practice[]; loading: boolean }) {
  const recent = sessions.slice(0, 4);
  return (
    <section aria-labelledby="recent">
      <SectionTitle
        id="recent"
        aside={
          <Link href="/history" className="tap font-semibold text-primary-ink underline underline-offset-4">
            History
          </Link>
        }
      >
        Recent entries
      </SectionTitle>
      {loading ? (
        <Skeleton className="h-36 rounded-2xl" />
      ) : recent.length === 0 ? (
        <p className="text-sm text-ink-muted">Your practice sessions will be listed here, newest first.</p>
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-rule bg-surface shadow-1">
          {recent.map((s) => (
            <RecentRow key={s.id} session={s} />
          ))}
        </ul>
      )}
    </section>
  );
}

function RecentRow({ session }: { session: Practice }) {
  const title = useSessionTitle(session);
  return (
    <li className="border-b border-rule last:border-b-0">
      <Link
        href={`/practice/${session.id}`}
        className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-sm transition-colors duration-150 hover:bg-surface-hover"
      >
        <ShelfMark mark={markFor(title.data?.mark ?? session.skill)} />
        <span className="min-w-0">
          <span className={cx("line-clamp-2 font-bold group-hover:text-primary-ink", session.status === "abandoned" && "text-ink-muted line-through")}>
            {title.data?.title ?? skillName[session.skill as Skill]}
          </span>
          <span className="block text-xs text-ink-muted">{statusLabel[session.status]}</span>
        </span>
        <span className="text-xs text-ink-muted tabular-nums">{shortDate(session.started)}</span>
      </Link>
    </li>
  );
}
