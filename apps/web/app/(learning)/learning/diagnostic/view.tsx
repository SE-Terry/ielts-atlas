"use client";
import type { learning as L } from "@atlas/contracts";
import { ArrowRight, Info } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LearningNav, skillInk, skillName } from "@/components/learning/parts";
import { ShelfMark } from "@/components/shelf";
import { Button, cx, Failure, LinkButton, Notice, PageHeader, RowsSkeleton, SectionTitle, Tag } from "@/components/ui";
import { messageOf } from "@/lib/api";
import { useDiagnostics, useStartDiagnostic } from "@/lib/learning";

const mark: Record<L.ExamSkill, string> = { reading: "R", listening: "L", writing: "W", speaking: "S" };

export function Diagnostic() {
  const d = useDiagnostics();
  return (
    <>
      <PageHeader
        title="Placement checks"
        lede="Optional, short and one skill at a time. A check shows which question types or criteria to work on first. It is not a test score and is never turned into a band."
      />
      <LearningNav />
      {d.isPending ? (
        <RowsSkeleton rows={4} label="Loading placement checks" />
      ) : d.error ? (
        <Failure message={messageOf(d.error)} retry={() => d.refetch()} />
      ) : (
        <div className="flex flex-col gap-12">
          <section aria-labelledby="options">
            <h2 id="options" className="sr-only">
              Choose a check
            </h2>
            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {d.data.options.map((o) => (
                <OptionCard key={o.skill} option={o} open={d.data.results.find((r) => r.skill === o.skill && r.status === "in_progress")} />
              ))}
            </ul>
          </section>
          {d.data.results.length ? <Results results={d.data.results} /> : null}
        </div>
      )}
    </>
  );
}

function OptionCard({ option: o, open }: { option: L.DiagnosticOption; open?: L.DiagnosticResult }) {
  const start = useStartDiagnostic();
  const router = useRouter();
  const begin = (reuse?: string) =>
    start.mutate({ skill: o.skill, reuse }, { onSuccess: (r) => (reuse ? undefined : router.push(`/practice/${r.practiceId}`)) });
  return (
    <li data-tour="check-card" className="flex flex-col rounded-2xl border border-rule bg-surface p-5 shadow-1">
      <div className="flex items-center gap-3">
        <ShelfMark mark={mark[o.skill]} />
        <h3 className={cx("text-lg font-extrabold", skillInk[o.skill])}>{skillName[o.skill]}</h3>
        {o.available && o.minutes ? <span className="ml-auto text-sm text-ink-muted tabular-nums">about {o.minutes} min</span> : null}
      </div>
      <p className="mt-3 text-sm text-ink">{o.why}</p>
      {o.item ? (
        <p className="mt-2 text-[0.8125rem] text-ink-muted">
          {o.item.title}
          {o.item.detail ? ` · ${o.item.detail}` : ""}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {open ? (
          <LinkButton href={`/practice/${open.practiceId}`} variant="primary" size="sm">
            Continue check <ArrowRight aria-hidden className="size-4" />
          </LinkButton>
        ) : o.available ? (
          <Button variant="primary" size="sm" busy={start.isPending && !start.variables?.reuse} onClick={() => begin()}>
            Start check <ArrowRight aria-hidden className="size-4" />
          </Button>
        ) : null}
      </div>
      {o.reusable.length && !open ? (
        <details className="mt-4 border-t border-dashed border-rule pt-3">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-bold text-primary-ink">Count recent work instead</summary>
          <ul className="mt-2 flex flex-col gap-2">
            {o.reusable.map((r) => (
              <li key={r.practiceId} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="min-w-0">
                  <span className="font-bold text-ink">{r.title}</span>
                  <span className="block text-[0.8125rem] text-ink-muted">Completed {new Date(r.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
                </span>
                <Button size="sm" variant="quiet" busy={start.isPending && start.variables?.reuse === r.practiceId} onClick={() => begin(r.practiceId)}>
                  Use this
                </Button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {start.error ? <p className="mt-3 text-sm text-wrong">{messageOf(start.error)}</p> : null}
    </li>
  );
}

function Results({ results }: { results: L.DiagnosticResult[] }) {
  return (
    <section aria-labelledby="results" data-tour="check-results">
      <SectionTitle id="results">Your checks</SectionTitle>
      <ul className="flex flex-col gap-4">
        {results.map((r) => (
          <li key={r.id} className="rounded-2xl border border-rule bg-surface p-5 shadow-1">
            <div className="flex flex-wrap items-center gap-3">
              <ShelfMark mark={mark[r.skill]} />
              <div className="min-w-0 flex-1">
                <p className="font-bold text-ink">{r.title}</p>
                <p className="text-[0.8125rem] text-ink-muted">
                  {skillName[r.skill]} · {r.reused ? "earlier work you chose to count" : "placement check"} · {new Date(r.started).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                </p>
              </div>
              <Tag tone={r.status === "completed" ? "correct" : r.status === "abandoned" ? "plain" : "ready"}>
                {r.status === "completed" ? "Completed" : r.status === "abandoned" ? "Withdrawn" : "In progress"}
              </Tag>
            </div>
            {r.scored ? (
              <div className="mt-4">
                <p className="text-sm text-ink">
                  <span className="text-xl font-extrabold tabular-nums">{r.scored.correct}</span>
                  <span className="text-ink-muted tabular-nums"> of {r.scored.total} correct</span>
                </p>
                <table className="mt-3 w-full max-w-xl text-sm">
                  <caption className="sr-only">Correct answers by question type</caption>
                  <thead>
                    <tr className="border-b border-rule text-left text-[0.8125rem] text-ink-muted">
                      <th scope="col" className="py-1.5 font-semibold">
                        Question type
                      </th>
                      <th scope="col" className="py-1.5 text-right font-semibold">
                        Correct
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.scored.byType.map((t) => (
                      <tr key={t.type} className="border-b border-rule/60 last:border-b-0">
                        <th scope="row" className="py-1.5 text-left font-normal text-ink">
                          {t.type}
                        </th>
                        <td className="py-1.5 text-right tabular-nums">
                          {t.correct} of {t.total}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {r.assessment?.criteria.length ? (
              <div className="mt-4 rounded-xl border border-ai-ink/25 bg-ai-tint/60 p-4">
                <p className="text-[0.625rem] font-extrabold tracking-[0.14em] text-ai-ink">AI ESTIMATE</p>
                <ul className="mt-2 grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
                  {r.assessment.criteria.map((c) => (
                    <li key={c.name} className="flex justify-between gap-3">
                      <span className="text-ink">{c.name}</span>
                      <span className="font-bold text-ai-ink tabular-nums">{c.band === null ? "not assessed" : c.band.toFixed(1)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[0.8125rem] text-ink">{r.assessment.notice}</p>
                <Link href={`/assessments/${r.assessment.id}`} className="mt-2 inline-flex min-h-11 items-center text-sm font-bold text-primary-ink underline underline-offset-4">
                  Read the full feedback
                </Link>
              </div>
            ) : null}
            {r.findings.length ? (
              <ul className="mt-4 flex flex-col gap-1 text-sm text-ink">
                {r.findings.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            ) : null}
            {r.status === "in_progress" ? (
              <LinkButton href={`/practice/${r.practiceId}`} size="sm" className="mt-4">
                Continue
              </LinkButton>
            ) : null}
            <details className="mt-4">
              <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-[0.8125rem] font-bold text-ink-muted">
                <Info aria-hidden className="size-4" /> What this check cannot tell you
              </summary>
              <ul className="mt-1 flex list-disc flex-col gap-1 pl-5 text-[0.8125rem] text-ink-muted">
                {r.limitations.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
      <div className="mt-6 max-w-3xl">
        <Notice>Your plan uses completed checks as evidence alongside ordinary practice. Taking more checks is never required.</Notice>
      </div>
    </section>
  );
}
