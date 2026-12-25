"use client";
import type { learning as L } from "@atlas/contracts";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { LearningNav, skillInk, skillName } from "@/components/learning/parts";
import { Button, Empty, Failure, PageHeader, RowsSkeleton, SectionTitle } from "@/components/ui";
import { messageOf } from "@/lib/api";
import { useWeeklyReview } from "@/lib/learning";

const shift = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const range = (a: string, b: string) =>
  `${new Date(`${a}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" })} – ${new Date(`${b}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;

export function Review() {
  const [start, setStart] = useState<string | undefined>();
  const r = useWeeklyReview(start);
  const current = !start;
  return (
    <>
      <PageHeader title="Weekly review" lede="What you did this week, taken from your own records. Missed days are not counted against you." />
      <LearningNav />
      {r.data ? (
        <div data-tour="week-switch" className="mb-6 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="quiet" onClick={() => setStart(shift(r.data.start, -7))}>
            <ChevronLeft aria-hidden className="size-4" /> Previous week
          </Button>
          <p aria-live="polite" className="min-w-48 text-center text-sm font-bold text-ink tabular-nums">
            {range(r.data.start, r.data.end)}
          </p>
          <Button size="sm" variant="quiet" disabled={current} onClick={() => setStart(shift(r.data.start, 7))}>
            Next week <ChevronRight aria-hidden className="size-4" />
          </Button>
        </div>
      ) : null}
      {r.isPending ? <RowsSkeleton label="Loading the week" /> : r.error ? <Failure message={messageOf(r.error)} retry={() => r.refetch()} /> : <Week w={r.data} />}
    </>
  );
}

function Figure({ value, label, sub }: { value: string | number; label: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="mt-1 text-[2rem] leading-none font-extrabold tracking-tight text-ink tabular-nums">{value}</dd>
      {sub ? <dd className="mt-1 text-[0.8125rem] text-ink-muted">{sub}</dd> : null}
    </div>
  );
}

function Week({ w }: { w: L.WeeklyReview }) {
  const empty = !w.sessions.length && !w.vocabulary.reviews && !w.workbook.attempts;
  return (
    <div className="flex flex-col gap-12">
      <section aria-labelledby="summary" data-tour="week-summary" className="max-w-3xl">
        <h2 id="summary" className="sr-only">
          Summary
        </h2>
        <div className="flex flex-col gap-1.5 text-base text-ink">
          {w.summary.map((s) => (
            <p key={s}>{s}</p>
          ))}
        </div>
      </section>
      {empty ? (
        <Empty title="Nothing recorded for this week" icon="info" illustration="book-stack">
          When you practise, review words or work through a lesson, it appears here.
        </Empty>
      ) : (
        <>
          <dl data-tour="week-figures" className="grid grid-cols-2 gap-x-8 gap-y-6 rounded-2xl border border-rule bg-surface p-5 shadow-1 sm:grid-cols-4 sm:p-6">
            <Figure value={w.days} label="Days with study" />
            <Figure value={w.planned.total ? `${w.planned.completed}/${w.planned.total}` : "–"} label="Planned activities done" sub={w.planned.skipped ? `${w.planned.skipped} skipped by choice` : undefined} />
            <Figure value={w.vocabulary.reviews} label="Vocabulary reviews" sub={w.vocabulary.reviews ? `${w.vocabulary.recalled} recalled · ${w.vocabulary.added} new` : undefined} />
            <Figure value={w.workbook.attempts} label="Workbook exercises" sub={w.workbook.attempts ? `${w.workbook.correct} correct · ${w.workbook.lessons} lessons` : undefined} />
          </dl>
          <div className="grid grid-cols-1 gap-x-10 gap-y-12 lg:grid-cols-2">
            <section aria-labelledby="practice">
              <SectionTitle id="practice">Practice</SectionTitle>
              {w.sessions.length ? (
                <ul className="overflow-hidden rounded-2xl border border-rule bg-surface shadow-1">
                  {w.sessions.map((s) => (
                    <li key={s.skill} className="flex items-baseline justify-between gap-3 border-b border-rule px-4 py-3 last:border-b-0">
                      <span className={`font-bold ${skillInk[s.skill]}`}>{skillName[s.skill]}</span>
                      <span className="text-sm text-ink-muted tabular-nums">
                        {s.completed} {s.completed === 1 ? "session" : "sessions"}
                        {s.total ? ` · ${s.correct} of ${s.total} answers correct` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-muted">No practice sessions completed this week.</p>
              )}
              {w.assessments.length ? (
                <div className="mt-6">
                  <h3 className="mb-2 text-sm font-bold text-ink">AI feedback this week</h3>
                  <ul className="flex flex-col gap-2 text-sm">
                    {w.assessments.map((a) => (
                      <li key={a.id} className="flex flex-wrap items-center justify-between gap-2">
                        <Link href={`/assessments/${a.id}`} className="tap font-bold text-primary-ink underline underline-offset-4">
                          {a.skill[0].toUpperCase() + a.skill.slice(1)} · {new Date(a.at).toLocaleDateString(undefined, { weekday: "short", day: "numeric" })}
                        </Link>
                        {a.estimate !== null ? (
                          <span className="text-ai-ink tabular-nums">
                            <span className="mr-1.5 text-[0.625rem] font-extrabold tracking-[0.14em]">AI ESTIMATE</span>
                            {a.estimate.toFixed(1)}
                          </span>
                        ) : (
                          <span className="text-ink-muted">{a.status.replaceAll("_", " ")}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
            <section aria-labelledby="patterns" data-tour="week-patterns">
              <SectionTitle id="patterns">What stood out</SectionTitle>
              {w.mistakes.length || w.strengths.length ? (
                <div className="flex flex-col gap-6">
                  {w.mistakes.length ? (
                    <div>
                      <h3 className="mb-2 text-sm font-bold text-ink">To work on</h3>
                      <ul className="flex flex-col gap-1.5 text-sm">
                        {w.mistakes.map((m) => (
                          <li key={m.label}>
                            <span className="font-bold text-ink">{m.label}</span> <span className="text-ink-muted">· {m.detail}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {w.strengths.length ? (
                    <div>
                      <h3 className="mb-2 text-sm font-bold text-ink">Going well</h3>
                      <ul className="flex flex-col gap-1.5 text-sm">
                        {w.strengths.map((m) => (
                          <li key={m.label}>
                            <span className="font-bold text-ink">{m.label}</span> <span className="text-ink-muted">· {m.detail}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="text-sm text-ink-muted">Not enough answers this week to point to anything specific. That needs at least a few answers of the same type.</p>
              )}
            </section>
          </div>
        </>
      )}
      {w.focus.length ? (
        <section aria-labelledby="next" className="max-w-3xl">
          <SectionTitle id="next">Focus for next week</SectionTitle>
          <ul className="flex flex-col gap-2 text-sm">
            {w.focus.map((f) => (
              <li key={f.skill}>
                <span className={`font-bold ${skillInk[f.skill]}`}>{skillName[f.skill]}</span> <span className="text-ink">· {f.text}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
