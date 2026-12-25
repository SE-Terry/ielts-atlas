"use client";
import Link from "next/link";
import { useState } from "react";
import { said, useCompanion, useExamReview } from "@/lib/companion";
import { usePlan } from "@/lib/learning";
import { Failure, SectionTitle, Skeleton } from "@/components/ui";
import { AskTutor } from "./ask";
import { StepCard } from "./next-step";

const SKILL = { reading: "Reading", listening: "Listening", writing: "Writing", speaking: "Speaking" } as const;

/** What a finished mock says and what to do about it. Known results never wait for AI estimates, and opening this starts no assessment. */
export function MockReview({ exam }: { exam: string }) {
  const { on, exam: sitting } = useCompanion();
  const r = useExamReview(exam, on && !sitting);
  const plan = usePlan();
  const [message, setMessage] = useState("");
  if (!on || sitting) return null;
  if (r.isPending) return <Skeleton className="mt-10 h-48" />;
  if (r.error)
    return (
      <div className="mt-10">
        <Failure message={said(r.error)} retry={() => r.refetch()} />
      </div>
    );
  const d = r.data;
  const weak = [...d.criteria].sort((a, b) => a.band - b.band).slice(0, 3);
  return (
    <section className="mt-10" aria-labelledby="mock-review" data-tour="exam-next">
      <SectionTitle id="mock-review">What to work on after this mock</SectionTitle>
      <p role="status" className={message ? "mb-3 text-sm text-ink-muted" : "sr-only"}>
        {message}
      </p>
      <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-3">
          {d.steps.length ? (
            d.steps.map((s, i) => <StepCard key={s.key} step={s} exam={exam} hasPlan={Boolean(plan.data?.exists && !plan.data.paused)} onMessage={setMessage} compact={i > 0} />)
          ) : (
            <p className="text-sm text-ink-muted">{d.complete ? "Nothing stands out as a weakness in this mock." : "Suggestions appear when there is a result to base them on."}</p>
          )}
        </div>
        <div className="space-y-6 text-sm">
          {d.pending ? <p className="text-ink-muted">{d.pending}</p> : null}
          {d.objective.some((o) => o.weakest) ? (
            <div>
              <h3 className="font-bold text-ink">Question types that cost marks</h3>
              <ul className="mt-1.5 space-y-1.5">
                {d.objective.map((o) =>
                  o.weakest ? (
                    <li key={o.skill} className="text-ink-muted">
                      <span className="font-bold text-ink">{SKILL[o.skill]}:</span> {o.weakest}
                    </li>
                  ) : null,
                )}
              </ul>
            </div>
          ) : null}
          {weak.length ? (
            <div>
              <h3 className="font-bold text-ink">Lowest criteria, as AI estimates</h3>
              <ul className="mt-1.5 divide-y divide-rule">
                {weak.map((c) => (
                  <li key={`${c.skill}${c.name}`} className="flex justify-between gap-4 py-1.5">
                    <span>
                      {SKILL[c.skill]}: {c.name}
                    </span>
                    <span className="font-bold tabular-nums">{c.band.toFixed(1)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {d.disagreements.length ? (
            <div>
              <h3 className="font-bold text-ink">Where the two AI reviewers disagreed</h3>
              <ul className="mt-1.5 space-y-2">
                {d.disagreements.map((x) => (
                  <li key={`${x.label}${x.detail}`} className="text-ink-muted">
                    <Link href={x.href} className="font-bold text-ink underline underline-offset-4">
                      {x.label}
                    </Link>
                    : {x.detail}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <AskTutor about={{ type: "exam", id: exam }} label="Talk this mock through with the tutor" className="max-w-full py-2 text-center whitespace-normal" />
        </div>
      </div>
    </section>
  );
}
