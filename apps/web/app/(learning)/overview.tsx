"use client";
import * as c from "@atlas/contracts";
import type { Card, Coverage, Overview as OverviewData, Practice, Preferences } from "@atlas/contracts";
import { useQueries } from "@tanstack/react-query";
import Link from "next/link";
import { api, messageOf } from "@/lib/api";
import { useCoverage, useDue, useExercises, useHistory, useMe, useOverview, useSupplements, useVocabularyProgress } from "@/lib/queries";
import { useSessionTitle } from "@/lib/titles";
import { BookReviews, ResumeReading } from "@/components/textbooks";
import { CourseShortcut } from "@/components/learn/courses";
import { ShelfMark, markFor } from "@/components/shelf";
import { Failure, LinkButton, Skeleton, cx } from "@/components/ui";

const skills = ["writing", "speaking", "reading", "listening"] as const;
const skillHref = { writing: "/writing", speaking: "/speaking", reading: "/reading", listening: "/listening" };
const skillName = { writing: "Writing", speaking: "Speaking", reading: "Reading", listening: "Listening" };
const WEEK = 7 * 86_400_000;

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function daysToExam(p?: Preferences) {
  if (!p?.exam) return null;
  return Math.ceil((Date.parse(`${p.exam}T00:00:00`) - Date.now()) / 86_400_000);
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

export function Overview() {
  const me = useMe();
  const history = useHistory(undefined, 0, 50);
  const vocab = useVocabularyProgress();
  const sessions = history.data ?? [];
  return (
    <>
      <DeskBand
        name={me.data?.name?.split(" ")[0]}
        preferences={me.data?.preferences}
        sessions={sessions}
        loading={history.isPending || vocab.isPending}
        failed={history.error ?? vocab.error}
        retry={() => { history.refetch(); vocab.refetch(); }}
        due={vocab.data?.due ?? 0}
        cards={vocab.data?.cards ?? 0}
      />
      <div className="mx-auto grid w-full max-w-7xl gap-x-10 gap-y-10 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(18rem,1fr)] lg:px-10">
        <Catalogue />
        <aside className="flex flex-col gap-10">
          <DuePanel due={vocab.data?.due ?? 0} cards={vocab.data?.cards ?? 0} loading={vocab.isPending} />
          <CourseShortcut />
          <ResumeReading />
          <BookReviews />
          <Recently sessions={sessions} loading={history.isPending} />
        </aside>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- desk band */

function DeskBand({
  name,
  preferences,
  sessions,
  loading,
  failed,
  retry,
  due,
  cards,
}: {
  name?: string;
  preferences?: Preferences;
  sessions: Practice[];
  loading: boolean;
  failed: unknown;
  retry: () => void;
  due: number;
  cards: number;
}) {
  const days = daysToExam(preferences);
  const thisWeek = sessions.filter((s) => s.status === "completed" && Date.now() - Date.parse(s.started) < WEEK).length;
  const context = [preferences?.module, preferences?.target ? `target band ${preferences.target}` : null].filter(Boolean).join(" · ");
  const facts: { value: string; label: string; href: string }[] = [];
  if (days !== null && days >= 0) facts.push({ value: String(days), label: days === 1 ? "day to exam" : "days to exam", href: "/settings" });
  facts.push({ value: String(due), label: due === 1 ? "word due" : "words due", href: due ? "/vocabulary/review" : "/vocabulary" });
  facts.push({ value: String(thisWeek), label: "completed this week", href: "/history" });
  return (
    <section aria-labelledby="desk-title" className="desk-band bg-shell-raised text-on-shell">
      <div className="mx-auto w-full max-w-7xl px-4 pt-7 pb-6 sm:px-6 lg:px-10 lg:pt-9">
        <h1 id="desk-title" className="font-serif text-2xl font-semibold text-white sm:text-[1.75rem]">
          {name ? `${greeting()}, ${name}` : greeting()}
        </h1>
        <p className="mt-1 text-sm text-on-shell-muted">
          {context || (
            <>
              Add your exam date and target band in{" "}
              <Link href="/settings" className="text-white underline underline-offset-4">
                Settings
              </Link>
              .
            </>
          )}
        </p>
        {loading ? null : (
          <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3">
            {facts.map((f) => (
              <div key={f.label} className="flex flex-col-reverse">
                <dt className="text-xs text-on-shell-muted">{f.label}</dt>
                <dd>
                  <Link href={f.href} className="text-xl font-extrabold tabular-nums text-white underline-offset-4 hover:underline">
                    {f.value}
                  </Link>
                </dd>
              </div>
            ))}
          </dl>
        )}
        <div className="mt-5">
          {loading ? (
            <Skeleton className="h-20 bg-white/10" />
          ) : failed ? (
            <Failure message={messageOf(failed)} retry={retry} />
          ) : (
            <NextUp sessions={sessions} due={due} cards={cards} preferred={preferences?.skills} />
          )}
        </div>
      </div>
    </section>
  );
}

/** The one next action. Open sessions first, then due words, then the least recently practised skill. */
function NextUp({ sessions, due, cards, preferred }: { sessions: Practice[]; due: number; cards: number; preferred?: Preferences["skills"] }) {
  const open = sessions.filter((s) => s.status === "in_progress");
  if (open.length) return <ResumeCard session={open[0]} more={open.length - 1} />;
  if (due > 0)
    return (
      <DeskCard
        mark="V"
        title={`Review ${due} ${due === 1 ? "word" : "words"} due today`}
        detail="Spaced repetition: a few minutes now keeps them from slipping."
        href="/vocabulary/review"
        action="Start review"
      />
    );
  const order = preferred?.length ? [...preferred, ...skills.filter((s) => !preferred.includes(s))] : [...skills];
  const last = new Map<string, number>();
  for (const s of sessions) if (s.status === "completed" && !last.has(s.skill)) last.set(s.skill, Date.parse(s.started));
  const untried = order.filter((s) => !last.has(s));
  const next = untried[0] ?? [...order].sort((a, b) => (last.get(a) ?? 0) - (last.get(b) ?? 0))[0];
  const detail = !sessions.length
    ? "Nothing practised yet. Open the question bank and pick a task that interests you."
    : untried.length
      ? `You have not completed any ${skillName[next].toLowerCase()} practice yet.`
      : `Your least recent skill, last completed ${shortDate(new Date(last.get(next) ?? 0).toISOString())}.`;
  return (
    <DeskCard
      mark={markFor(next)}
      title={`Practise ${skillName[next]}`}
      detail={cards === 0 && sessions.length ? `${detail} You can also start a vocabulary deck.` : detail}
      href={skillHref[next]}
      action="Choose a task"
    />
  );
}

function ResumeCard({ session, more }: { session: Practice; more: number }) {
  const title = useSessionTitle(session);
  return (
    <DeskCard
      mark={markFor(title.data?.mark ?? session.skill)}
      title={title.data ? `Resume: ${title.data.title}` : <Skeleton className="h-5 w-72 max-w-full" />}
      detail={`${title.data?.detail ?? skillName[session.skill]} · started ${shortDate(session.started)}${more > 0 ? ` · ${more} more in progress` : ""}`}
      state="In progress"
      href={`/practice/${session.id}`}
      action="Resume"
    />
  );
}

function DeskCard({
  mark,
  title,
  detail,
  state,
  href,
  action,
}: {
  mark: string;
  title: React.ReactNode;
  detail: string;
  state?: string;
  href: string;
  action: string;
}) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 rounded-lg border border-label-edge/60 bg-desk-card px-4 py-3.5 text-ink shadow-[0_2px_8px_rgb(0_0_0/0.12)] sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]">
      <ShelfMark mark={mark} />
      <div className="min-w-0">
        <p className="font-bold">{title}</p>
        <p className="mt-0.5 text-sm text-ink-muted">{detail}</p>
      </div>
      {state ? <span className="col-start-2 text-sm font-bold text-ochre-ink sm:col-start-auto">{state}</span> : null}
      <LinkButton href={href} variant="primary" className="col-span-2 sm:col-span-1">
        {action}
      </LinkButton>
    </div>
  );
}

/* ---------------------------------------------------------------- catalogue */

function Catalogue() {
  const coverage = useCoverage();
  const overview = useOverview();
  return (
    <section aria-labelledby="catalogue">
      <h2 id="catalogue" className="mb-3 flex items-baseline justify-between gap-3 border-b-[1.5px] border-shell pb-2 text-sm font-extrabold text-shell dark:border-rule-strong dark:text-ink">
        Catalogue
        {overview.data ? (
          <span className="font-normal text-ink-muted tabular-nums">
            {overview.data.individual_questions.toLocaleString()} individual questions
          </span>
        ) : null}
      </h2>
      {coverage.error || overview.error ? (
        <Failure message={messageOf(coverage.error ?? overview.error)} retry={() => { coverage.refetch(); overview.refetch(); }} />
      ) : !coverage.data || !overview.data ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {Array.from({ length: 9 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholders
            <Skeleton key={i} className="h-[6.5rem]" />
          ))}
        </div>
      ) : (
        <Drawers coverage={coverage.data} overview={overview.data} />
      )}
      <p className="mt-3 text-xs text-ink-muted">
        Counts come from the current import. The bar shows how much of each drawer is ready to practise; the rest is
        reference only.
      </p>
    </section>
  );
}

type DrawerData = { href: string; label: string; count: number; unit: string; ready?: number; total?: number };

function Drawers({ coverage, overview }: { coverage: Coverage; overview: OverviewData }) {
  const exercises = useExercises();
  const guides = useSupplements();
  const prompts = (area: string) => coverage.find((r) => r.area === area && r.unit === "canonical prompts");
  const positions = (word: string) =>
    coverage.filter((r) => r.unit === "answer positions" && r.area.includes(word)).reduce((n, r) => n + r.total, 0);
  const e = overview.entities;
  const list: DrawerData[] = [];
  for (const [area, label, q] of [
    ["Academic Writing Task 1", "Academic Writing 1", "module=Academic&task=1"],
    ["Academic Writing Task 2", "Academic Writing 2", "module=Academic&task=2"],
    ["General Training Writing Task 1", "General Writing 1", "module=General+Training&task=1"],
    ["General Training Writing Task 2", "General Writing 2", "module=General+Training&task=2"],
  ] as const) {
    const r = prompts(area);
    if (r) list.push({ href: `/writing?${q}`, label, count: r.ready, unit: `ready of ${r.total.toLocaleString()}`, ready: r.ready, total: r.total });
  }
  const sp = ["Speaking Part 1", "Speaking Part 2", "Speaking Part 3"].map(prompts);
  const spReady = sp.reduce((n, r) => n + (r?.ready ?? 0), 0);
  const spTotal = sp.reduce((n, r) => n + (r?.total ?? 0), 0);
  if (spTotal) list.push({ href: "/speaking", label: "Speaking 1 · 2 · 3", count: spReady, unit: `ready of ${spTotal.toLocaleString()}`, ready: spReady, total: spTotal });
  list.push({ href: "/reading", label: "Reading", count: overview.complete_reading, unit: `full papers · ${positions("Reading")} positions` });
  list.push({ href: "/listening", label: "Listening", count: exercises.data?.length ?? 0, unit: `exercises · ${positions("Listening")} positions` });
  list.push({ href: "/vocabulary", label: "Vocabulary", count: e.vocabulary ?? 0, unit: "entries" });
  list.push({ href: "/library", label: "Library", count: (e.assessment ?? 0) + (e.scripts ?? 0) + (e.phrases ?? 0) + (guides.data?.length ?? 0), unit: "resources" });
  return (
    <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
      {list.map((d) => (
        <li key={d.label}>
          <Link
            href={d.href}
            className="group flex h-full flex-col rounded-md border border-rule bg-drawer p-3 transition-colors duration-150 hover:border-label-edge"
          >
            <span className="rounded-sm border-[1.5px] border-label-edge bg-surface px-2 py-1 text-[0.8125rem] font-bold text-shell group-hover:text-primary-ink dark:text-ink">
              {d.label}
            </span>
            <span className="mt-2.5 text-[1.375rem] font-extrabold leading-tight tabular-nums text-shell dark:text-ink">
              {d.count.toLocaleString()}
              <span className="ml-1.5 text-xs font-normal text-ink-muted">{d.unit}</span>
            </span>
            {d.total ? (
              <span
                role="img"
                aria-label={`${Math.round(((d.ready ?? 0) / d.total) * 100)}% ready`}
                className="mt-2 block h-[5px] overflow-hidden rounded-full bg-rule"
              >
                <span className="block h-full rounded-full bg-primary" style={{ width: `${((d.ready ?? 0) / d.total) * 100}%` }} />
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* ---------------------------------------------------------------- side panels */

function PanelTitle({ id, children, aside }: { id: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <h2 id={id} className="mb-3 flex items-baseline justify-between gap-3 border-b-[1.5px] border-shell pb-2 text-sm font-extrabold text-shell dark:border-rule-strong dark:text-ink">
      {children}
      {aside ? <span className="font-normal text-ink-muted">{aside}</span> : null}
    </h2>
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
      <PanelTitle id="due" aside={cards ? `${cards.toLocaleString()} in your deck` : undefined}>
        Due for review
      </PanelTitle>
      {loading ? (
        <Skeleton className="h-36" />
      ) : (
        <div className="rounded-lg border border-rule bg-surface p-4">
          <p className="text-[1.75rem] font-extrabold leading-tight tabular-nums text-shell dark:text-ink">
            {due} {due === 1 ? "word" : "words"}
          </p>
          {due > 0 ? (
            <>
              <ul aria-label="Some of the words due" className="mt-3 mb-4 flex flex-wrap gap-1.5">
                {words.map((w, i) =>
                  w.data ? (
                    <li key={first[i].id} className="rounded-sm bg-ochre-tint px-2 py-0.5 text-sm">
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
            <p className="mt-1 mb-4 text-sm text-ink-muted">
              {cards ? "Nothing due right now. Words come back on their schedule." : "Add words from the Vocabulary explorer to build a review deck."}
            </p>
          )}
          {due === 0 ? (
            <LinkButton href="/vocabulary" variant="secondary">
              {cards ? "Find more words" : "Find words"}
            </LinkButton>
          ) : null}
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
      <PanelTitle id="recent" aside={<Link href="/history" className="text-primary-ink underline underline-offset-4">History</Link>}>
        Recently
      </PanelTitle>
      {loading ? (
        <Skeleton className="h-32" />
      ) : recent.length === 0 ? (
        <p className="text-sm text-ink-muted">Your practice sessions will be listed here, newest first.</p>
      ) : (
        <ul>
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
      <Link href={`/practice/${session.id}`} className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2.5 text-sm">
        <ShelfMark mark={markFor(title.data?.mark ?? session.skill)} />
        <span className="min-w-0">
          <span className={cx("line-clamp-2 font-bold group-hover:text-primary-ink", session.status === "abandoned" && "text-ink-muted line-through")}>
            {title.data?.title ?? skillName[session.skill]}
          </span>
          <span className="block text-xs text-ink-muted">{statusLabel[session.status]}</span>
        </span>
        <span className="text-xs text-ink-muted tabular-nums">{shortDate(session.started)}</span>
      </Link>
    </li>
  );
}
