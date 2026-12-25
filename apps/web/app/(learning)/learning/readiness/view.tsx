"use client";
import type { learning as L } from "@atlas/contracts";
import Link from "next/link";
import { LearningNav, minutes, skillInk, skillName } from "@/components/learning/parts";
import { ShelfMark } from "@/components/shelf";
import { cx, Failure, Notice, PageHeader, RowsSkeleton, SectionTitle } from "@/components/ui";
import { messageOf } from "@/lib/api";
import { useReadiness } from "@/lib/learning";

const evidenceLabel: Record<L.Readiness["skills"][number]["evidence"], string> = {
  none: "No practice yet",
  limited: "Limited evidence",
  some: "Some evidence",
  substantial: "Substantial evidence",
};
const evidenceSteps = ["none", "limited", "some", "substantial"] as const;
const mark: Record<L.ExamSkill, string> = { reading: "R", listening: "L", writing: "W", speaking: "S" };

export function Readiness() {
  const r = useReadiness();
  return (
    <>
      <PageHeader title="Readiness" lede="What you have practised, what you have not, and how much evidence there is for each skill. It does not predict your result." />
      <LearningNav />
      {r.isPending ? <RowsSkeleton label="Loading readiness" /> : r.error ? <Failure message={messageOf(r.error)} retry={() => r.refetch()} /> : <Body r={r.data} />}
    </>
  );
}

function Body({ r }: { r: L.Readiness }) {
  return (
    <div className="flex flex-col gap-12">
      <dl data-tour="ready-figures" className="grid grid-cols-2 gap-x-8 gap-y-6 rounded-2xl border border-rule bg-surface p-5 shadow-1 sm:grid-cols-4 sm:p-6">
        <div>
          <dt className="text-sm text-ink-muted">Exam</dt>
          <dd className="mt-1 text-[2rem] leading-none font-extrabold tracking-tight text-ink tabular-nums">
            {r.daysToExam === null ? (
              <Link href="/learning/settings" className="tap text-base font-bold text-primary-ink underline underline-offset-4">
                Add your date
              </Link>
            ) : (
              <>
                {r.daysToExam}
                <span className="ml-1.5 text-base font-bold text-ink-muted">{r.daysToExam === 1 ? "day" : "days"}</span>
              </>
            )}
          </dd>
          {r.studyMinutesAhead !== null ? <dd className="mt-1 text-[0.8125rem] text-ink-muted">about {minutes(r.studyMinutesAhead)} of study at your pace</dd> : null}
        </div>
        <div>
          <dt className="text-sm text-ink-muted">Study days, last 4 weeks</dt>
          <dd className="mt-1 text-[2rem] leading-none font-extrabold tracking-tight text-ink tabular-nums">
            {r.consistency.studyDays28}
            <span className="ml-1.5 text-base font-bold text-ink-muted">of {r.consistency.plannedDays28} planned</span>
          </dd>
        </div>
        <div>
          <dt className="text-sm text-ink-muted">Vocabulary deck</dt>
          <dd className="mt-1 text-[2rem] leading-none font-extrabold tracking-tight text-ink tabular-nums">{r.vocabulary.cards.toLocaleString()}</dd>
          <dd className="mt-1 text-[0.8125rem] text-ink-muted">
            {r.vocabulary.reviews28} reviews in 4 weeks · {r.vocabulary.due} due
          </dd>
        </div>
        <div>
          <dt className="text-sm text-ink-muted">Official result</dt>
          <dd className="mt-1 text-[2rem] leading-none font-extrabold tracking-tight text-ink tabular-nums">
            {r.official ? (
              r.official.overall.toFixed(1)
            ) : (
              <Link href="/learning/settings" className="tap text-base font-bold text-primary-ink underline underline-offset-4">
                None entered
              </Link>
            )}
          </dd>
          {r.official?.date ? <dd className="mt-1 text-[0.8125rem] text-ink-muted">entered by you · {r.official.date}</dd> : null}
        </div>
      </dl>
      <section aria-labelledby="skills" data-tour="ready-skills">
        <SectionTitle id="skills">By skill</SectionTitle>
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {r.skills.map((s) => {
            const step = evidenceSteps.indexOf(s.evidence);
            return (
              <li key={s.skill} className="rounded-2xl border border-rule bg-surface p-5 shadow-1">
                <div className="flex flex-wrap items-center gap-3">
                  <ShelfMark mark={mark[s.skill]} />
                  <h3 className={cx("text-lg font-extrabold", skillInk[s.skill])}>{skillName[s.skill]}</h3>
                  <span className="ml-auto text-sm text-ink-muted tabular-nums">
                    {s.sessions} {s.sessions === 1 ? "session" : "sessions"}
                  </span>
                </div>
                <div className="mt-3" role="img" aria-label={`Evidence: ${evidenceLabel[s.evidence]}`}>
                  <div aria-hidden className="flex gap-1">
                    {evidenceSteps.slice(1).map((e, i) => (
                      <span key={e} className={cx("h-1.5 flex-1 rounded-full", i < step ? "bg-primary" : "bg-surface-sunk")} />
                    ))}
                  </div>
                  <p aria-hidden className="mt-1.5 text-[0.8125rem] font-bold text-ink">
                    {evidenceLabel[s.evidence]}
                    {s.recent ? <span className="font-normal text-ink-muted"> · last {new Date(s.recent).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span> : null}
                  </p>
                </div>
                {s.typesSeen.length ? (
                  <p className="mt-3 text-sm text-ink">
                    <span className="font-bold">Practised:</span> {s.typesSeen.join(", ")}
                  </p>
                ) : null}
                {s.gaps.length ? (
                  <ul className="mt-2 flex flex-col gap-1 text-sm text-ink-muted">
                    {s.gaps.map((g) => (
                      <li key={g}>{g}</li>
                    ))}
                  </ul>
                ) : null}
                {s.estimate ? (
                  <div className="mt-4 rounded-xl border border-ai-ink/25 bg-ai-tint/60 px-4 py-3 text-sm">
                    <p>
                      <span className="mr-2 text-[0.625rem] font-extrabold tracking-[0.14em] text-ai-ink">AI ESTIMATE</span>
                      <span className="font-extrabold text-ai-ink tabular-nums">{s.estimate.band.toFixed(1)}</span>
                      <span className="text-ink-muted"> · latest, {new Date(s.estimate.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
                    </p>
                    <p className="mt-1.5 text-[0.8125rem] text-ink">{s.estimate.notice}</p>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>
      <div data-tour="ready-notes" className="flex max-w-3xl flex-col gap-3">
        {r.notes.map((n) => (
          <Notice key={n}>{n}</Notice>
        ))}
      </div>
    </div>
  );
}
