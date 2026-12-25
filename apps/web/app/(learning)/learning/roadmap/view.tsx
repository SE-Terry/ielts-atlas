"use client";
import type { learning as L } from "@atlas/contracts";
import { Check, Circle, CircleDot } from "lucide-react";
import Link from "next/link";
import { LearningNav, skillInk, skillName } from "@/components/learning/parts";
import { Button, cx, Empty, Failure, LinkButton, PageHeader, RowsSkeleton, SectionTitle, Tag } from "@/components/ui";
import { messageOf } from "@/lib/api";
import { useEvidence, useLearningProfile, usePlan, useSaveLearningProfile } from "@/lib/learning";

export function Roadmap() {
  const plan = usePlan();
  const evidence = useEvidence();
  return (
    <>
      <PageHeader title="Roadmap" lede="The stages your plan moves through, the resource it suggests, and the evidence behind it." />
      <LearningNav />
      {plan.isPending ? (
        <RowsSkeleton label="Loading the roadmap" />
      ) : plan.error ? (
        <Failure message={messageOf(plan.error)} retry={() => plan.refetch()} />
      ) : !plan.data.exists ? (
        <Empty
          title="The roadmap appears once you have a plan"
          action={
            <LinkButton href="/learning/setup" variant="primary">
              Set up my plan
            </LinkButton>
          }
        >
          Your evidence is still collected below from the practice you do.
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-x-10 gap-y-12 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <Stages plan={plan.data} />
          {plan.data.programme ? <ProgrammeChoice programme={plan.data.programme} /> : null}
        </div>
      )}
      <div className="mt-14">
        {evidence.isPending ? <RowsSkeleton label="Loading your evidence" /> : evidence.error ? <Failure message={messageOf(evidence.error)} retry={() => evidence.refetch()} /> : <EvidenceView evidence={evidence.data} />}
      </div>
    </>
  );
}

function Stages({ plan }: { plan: L.LearningPlan }) {
  return (
    <section aria-labelledby="stages" data-tour="stages">
      <SectionTitle id="stages">Stages</SectionTitle>
      <ol className="relative flex flex-col">
        {plan.stages.map((s, i) => {
          const current = s.status === "current";
          const Icon = s.status === "earlier" ? Check : current ? CircleDot : Circle;
          return (
            <li key={s.id} className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4 pb-7 last:pb-0">
              {i < plan.stages.length - 1 ? <span aria-hidden className="absolute top-8 bottom-0 left-4 w-px -translate-x-1/2 bg-rule-strong/60" /> : null}
              <span
                className={cx(
                  "relative z-[1] grid size-8 place-items-center rounded-full border-2",
                  current ? "border-primary bg-primary text-on-primary" : s.status === "earlier" ? "border-primary/60 bg-primary-tint text-primary-ink" : "border-rule-strong bg-paper text-ink-faint",
                )}
              >
                <Icon aria-hidden className="size-4" />
              </span>
              <div className={cx("min-w-0", current && "rounded-2xl border border-primary/40 bg-surface p-4 shadow-1")}>
                <p className="flex flex-wrap items-center gap-2">
                  <span className={cx("font-extrabold", current ? "text-lg text-ink" : "text-ink")}>{s.title}</span>
                  {current ? <Tag tone="ready">You are here</Tag> : <span className="sr-only">{s.status === "earlier" ? "(earlier stage)" : "(ahead)"}</span>}
                </p>
                <p className="mt-1 text-sm text-ink-muted">{s.summary}</p>
                {current && s.why ? <p className="mt-2 text-sm text-ink">{s.why}</p> : null}
                {current && s.milestones.length ? (
                  <ul className="mt-3 flex flex-col gap-1.5 text-sm">
                    {s.milestones.map((m) => (
                      <li key={m.label} className="flex items-start gap-2">
                        {m.done ? <Check aria-label="done" className="mt-0.5 size-4 shrink-0 text-correct" /> : <Circle aria-label="not yet" className="mt-0.5 size-4 shrink-0 text-ink-faint" />}
                        <span>
                          <span className={cx(m.done ? "text-ink" : "text-ink")}>{m.label}</span>
                          {m.detail ? <span className="block text-[0.8125rem] text-ink-muted">{m.detail}</span> : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-5 text-[0.8125rem] text-ink-muted">Stages follow your evidence and your exam date. They can move back as well as forward, and none of them predicts a score.</p>
    </section>
  );
}

function ProgrammeChoice({ programme }: { programme: L.Programme }) {
  const profile = useLearningProfile();
  const save = useSaveLearningProfile();
  const chosen = profile.data?.startingResource;
  const options = [programme.primary, ...programme.alternatives];
  return (
    <section aria-labelledby="programme" data-tour="programme">
      <SectionTitle id="programme">Starting resource</SectionTitle>
      <p className="mb-4 text-sm text-ink-muted">{programme.basisText}</p>
      <ul className="flex flex-col gap-3">
        {options.map((o, i) => (
          <li key={`${o.kind}:${o.id}`} className={cx("rounded-2xl border bg-surface p-4", i === 0 ? "border-primary/40 shadow-1" : "border-rule")}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-ink">{o.title}</p>
                <p className="text-[0.8125rem] text-ink-muted">
                  {o.series}
                  {o.level ? ` · ${o.level}` : ""}
                  {o.statedRange ? ` · ${o.kind === "book" ? "publisher's stated level" : "stated level"}: ${o.statedRange.replace(/^Written for /, "")}` : ""}
                </p>
              </div>
              {i === 0 ? <Tag tone="ready">{programme.basis === "learner_choice" ? "Your choice" : "Suggested"}</Tag> : !o.available ? <Tag tone="warn">Not available here yet</Tag> : null}
            </div>
            <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm text-ink">
              {o.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            {o.caveats.length ? (
              <ul className="mt-2 flex flex-col gap-1 text-[0.8125rem] text-ink-muted">
                {o.caveats.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            ) : null}
            <p className="mt-2 text-[0.8125rem] text-ink-muted">{o.availability}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {o.kind === "book" && o.id && o.available ? (
                <LinkButton size="sm" href={`/textbooks/${o.id}`}>
                  Open book
                </LinkButton>
              ) : o.kind === "course" && o.id ? (
                <LinkButton size="sm" href={`/courses/${o.id}`}>
                  View course
                </LinkButton>
              ) : null}
              {o.id && o.available && chosen !== o.id && !(i === 0 && programme.basis !== "learner_choice" && !chosen) ? (
                <Button size="sm" variant="quiet" busy={save.isPending && save.variables?.startingResource === o.id} onClick={() => save.mutate({ startingResource: o.id })}>
                  Start here instead
                </Button>
              ) : null}
              {chosen && i === 0 ? (
                <Button size="sm" variant="quiet" busy={save.isPending && save.variables?.startingResource === null} onClick={() => save.mutate({ startingResource: null })}>
                  Let Atlas suggest again
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {save.error ? <p className="mt-3 text-sm text-wrong">{messageOf(save.error)}</p> : null}
      <p className="mt-4 text-[0.8125rem] text-ink-muted">
        A suggestion, not a requirement. Every book, course and practice set stays open in{" "}
        <Link href="/textbooks" className="font-bold text-primary-ink underline underline-offset-4">
          Textbooks
        </Link>{" "}
        and{" "}
        <Link href="/courses" className="font-bold text-primary-ink underline underline-offset-4">
          Courses
        </Link>
        .
      </p>
    </section>
  );
}

const stateLabel: Record<L.Competency["state"], { text: string; tone: "plain" | "ready" | "warn" | "correct" }> = {
  insufficient: { text: "Not enough evidence yet", tone: "plain" },
  developing: { text: "Developing", tone: "ready" },
  needs_work: { text: "Needs work", tone: "warn" },
  strength: { text: "Strength", tone: "correct" },
};
const confidenceLabel: Record<L.Competency["confidence"], string> = { none: "", low: "low confidence", moderate: "moderate confidence", high: "high confidence" };

function Measure({ m }: { m: L.Competency["measure"] }) {
  if (!m) return null;
  if (m.kind === "accuracy") return <span className="tabular-nums">{m.correct} of {m.total} correct on first attempts</span>;
  if (m.kind === "recall") return <span className="tabular-nums">{m.recalled} of {m.reviews} reviews recalled</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="rounded-full border border-ai-ink/40 bg-ai-tint px-1.5 text-[0.625rem] font-extrabold tracking-[0.14em] text-ai-ink">AI ESTIMATE</span>
      <span className="tabular-nums text-ai-ink">
        median {m.median.toFixed(1)} from {m.reports} {m.reports === 1 ? "report" : "reports"}
      </span>
    </span>
  );
}

export function EvidenceView({ evidence }: { evidence: L.Evidence }) {
  const groups = (["reading", "listening", "writing", "speaking", "language"] as const).map((skill) => ({ skill, list: evidence.competencies.filter((c) => c.skill === skill) }));
  return (
    <section aria-labelledby="evidence" data-tour="evidence">
      <SectionTitle id="evidence" aside="Updated from your own records each time you open this page">
        Your evidence
      </SectionTitle>
      <p className="mb-6 max-w-3xl text-sm text-ink-muted">
        Each area says what it is based on. One wrong answer or one report is never treated as a weakness: an area needs several first attempts or several
        reports before the plan acts on it. Exercise scores and AI estimates are kept apart because they are not comparable.
      </p>
      <div className="grid grid-cols-1 gap-x-10 gap-y-10 lg:grid-cols-2">
        {groups.map(({ skill, list }) => (
          <div key={skill}>
            <h3 className={cx("mb-3 text-base font-extrabold", skillInk[skill])}>{skillName[skill]}</h3>
            <ul className="overflow-hidden rounded-2xl border border-rule bg-surface shadow-1">
              {list.map((c) => (
                <li key={c.id} className="border-b border-rule px-4 py-3 last:border-b-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-ink">{c.name}</span>
                    <span className="flex items-center gap-2">
                      {c.trend ? <span className="text-[0.8125rem] text-ink-muted">{c.trend}</span> : null}
                      <Tag tone={stateLabel[c.state].tone}>{stateLabel[c.state].text}</Tag>
                    </span>
                  </div>
                  <p className="mt-1 text-[0.8125rem] text-ink-muted">
                    <Measure m={c.measure} />
                    {c.measure && c.confidence !== "none" ? ` · ${confidenceLabel[c.confidence]}` : null}
                  </p>
                  <p className="mt-1 text-sm text-ink">{c.note}</p>
                  {c.refs.length ? (
                    <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[0.8125rem]">
                      {c.refs.slice(0, 4).map((r) =>
                        r.href ? (
                          <li key={`${r.kind}${r.id}`}>
                            <Link href={r.href} className="text-primary-ink underline underline-offset-4">
                              {r.label}
                            </Link>
                          </li>
                        ) : null,
                      )}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {evidence.patterns.length ? (
        <div className="mt-10">
          <h3 className="mb-3 text-base font-extrabold text-ink">Recurring patterns</h3>
          <ul className="flex flex-col gap-2 text-sm">
            {evidence.patterns.map((p) => (
              <li key={p.id} className="rounded-xl border border-rule bg-surface px-4 py-3">
                <span className="font-bold text-ink">{p.label}</span>
                <span className="text-ink-muted">
                  {" "}
                  · {p.occurrences} times across {p.sources} {p.skill === "writing" || p.skill === "speaking" ? "reports" : "sessions"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
