"use client";
import type { AssessmentLink, ComponentResult, ExamDetail, ExamResults } from "@atlas/contracts/exams";
import { Check, X as Cross } from "lucide-react";
import Link from "next/link";
import { controlFor, formatDuration, inOrder } from "@/lib/practice";
import { useAIPreferences } from "@/lib/queries";
import { examMessage, useExamAction } from "@/lib/exams";
import { AudioPlayer } from "@/components/practice/audio";
import { flatten, Passage, readableKey } from "@/components/practice/objective";
import { TaskPrompt } from "@/components/practice/writing";
import { MockReview } from "@/components/companion/mock-review";
import { useCompanion } from "@/lib/companion";
import { ShelfMark } from "@/components/shelf";
import { Button, LinkButton, Notice, PageHeader, SectionTitle, Tag, cx, WideTable } from "@/components/ui";
import { bandText, capacityNotes, MARK, PROVENANCE, SKILL, TIMING } from "./shared";

export function Results({ exam, results }: { exam: ExamDetail; results: ExamResults }) {
  const when = exam.finished ? new Date(exam.finished).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : null;
  const four = exam.kind === "full";
  const companion = useCompanion();
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader
        back={{ href: "/exams", label: "Exams" }}
        title={exam.title}
        lede={`Academic · ${TIMING[exam.timing]}${when ? ` · finished ${when}` : ""}`}
        actions={<LinkButton href="/exams">Take another</LinkButton>}
      />
      <section aria-labelledby="outcome" data-tour="outcome" className="rounded-2xl border border-rule bg-surface-raised px-5 py-5 shadow-1 sm:px-6">
        <h2 id="outcome" className="text-xl font-extrabold tracking-tight text-ink">
          {results.overall ? `Estimated overall band ${bandText(results.overall)}` : results.overallState === "pending" ? "Overall estimate on its way" : four ? "No overall estimate" : exam.tier === "exam" ? "Your section results" : "Your practice results"}
        </h2>
        <p className="mt-1 max-w-prose text-ink-muted" role="status">
          {results.overallNote}
        </p>
        <ul className="mt-5 divide-y divide-rule border-t border-rule">
          {results.components.map((x) => (
            <Line key={x.position} result={x} />
          ))}
        </ul>
        <p className="mt-4 max-w-prose text-sm text-ink-muted">
          {exam.tier === "exam"
            ? "These are IELTS Atlas estimates, not official IELTS results. Real test versions are scored with their own tables and by certified examiners."
            : "Practice sets are scored but never given a band."}
        </p>
      </section>
      {results.assess.total > 0 ? <Assess exam={exam} assess={results.assess} /> : null}
      {companion.on ? <MockReview exam={exam.id} /> : null}
      {!companion.on && results.recommendations.length ? (
        <section className="mt-10" aria-labelledby="next" data-tour="exam-next">
          <SectionTitle id="next">What to work on next</SectionTitle>
          <ul className="divide-y divide-rule">
            {results.recommendations.map((r) => (
              <li key={`${r.href}${r.text}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <ShelfMark mark={MARK[r.skill]} />
                <span className="min-w-0 flex-1 basis-64 text-ink">{r.text}</span>
                <LinkButton size="sm" href={r.href}>
                  Practise
                </LinkButton>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {results.components.map((x) => (x.status === "skipped" ? null : <Section key={x.position} result={x} />))}
    </main>
  );
}

function Line({ result: x }: { result: ComponentResult }) {
  const time = x.seconds !== null ? `${formatDuration(x.seconds)}${x.allowed ? ` of ${formatDuration(x.allowed)}` : ""}` : null;
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 py-3.5">
      <ShelfMark mark={MARK[x.skill]} />
      <div className="min-w-0">
        <p className="font-bold text-ink">
          <a href={`#section-${x.position}`} className="underline-offset-4 hover:underline">
            {SKILL[x.skill]}
          </a>
        </p>
        <p className="max-w-prose text-sm text-ink-muted">
          {x.objective ? `${x.objective.raw} of ${x.objective.maximum} correct. ` : ""}
          {x.bandNote}
          {time ? <span className="tabular-nums"> Time used: {time}.</span> : null}
        </p>
      </div>
      <p className="text-right text-lg font-extrabold tabular-nums text-ink">{x.band ? bandText(x.band) : <span className="text-sm font-normal text-ink-muted">{x.productive?.items.some((i) => i.state === "running" || i.state === "waiting") ? "Pending" : "No band"}</span>}</p>
    </li>
  );
}

function Assess({ exam, assess }: { exam: ExamDetail; assess: ExamResults["assess"] }) {
  const action = useExamAction(exam.id);
  const prefs = useAIPreferences();
  const open = assess.running + assess.waiting;
  const p = prefs.data;
  const speaking = exam.components.some((x) => x.skill === "speaking");
  const whole = exam.kind === "full";
  const to = { writing: 0, speaking: 0 };
  for (const r of exam.results?.components ?? []) if (r.skill === "writing" || r.skill === "speaking") to[r.skill] += r.productive?.items.filter((i) => i.state === "none").length ?? 0;
  const room = capacityNotes(assess.capacity, to);
  return (
    <section className="mt-6 rounded-2xl border border-rule bg-surface-raised px-5 py-5 shadow-1 sm:px-6" aria-labelledby="assess" data-tour="exam-assess">
      <h2 id="assess" className="text-lg font-extrabold tracking-tight text-ink">
        {assess.requested ? (open ? "AI estimates are being prepared" : "AI estimates") : "Get AI estimates for Writing and Speaking"}
      </h2>
      <p role="status" className="mt-1 max-w-prose text-ink-muted">
        {assess.requested ? (
          <>
            {open && whole ? "Your mock is submitted. Writing and Speaking assessments are being processed. " : ""}
            <strong className="text-ink">
              {assess.done} of {assess.total}
            </strong>{" "}
            ready{assess.running ? `, ${assess.running} being assessed` : ""}
            {assess.waiting ? `, ${assess.waiting} waiting to be sent` : ""}.
            {open && assess.minutes ? ` Estimated ${whole ? "full assessment" : "remaining"} time: ${assess.minutes[0]}–${assess.minutes[1]} minutes. Evaluation may take longer when the assessment queue is busy. You can safely leave this page and return later.` : ""}
          </>
        ) : (
          <>
            {assess.total} {assess.total === 1 ? "answer" : "answers"} can be assessed
            {assess.minutes ? `, about ${assess.minutes[0]}–${assess.minutes[1]} minutes in all` : ""}. They are sent a few at a time and run in the background.
          </>
        )}
      </p>
      {assess.note ? <p className="mt-2 max-w-prose text-sm text-ink-muted">{assess.note}</p> : null}
      {!assess.requested && assess.available && p ? (
        <>
          <p className="mt-3 max-w-prose text-sm text-ink-muted">
            {p.cloudConsent && p.mode !== "local" && p.providers.gemini
              ? "Following your settings, Writing answers are sent to Google Gemini as well as the local model."
              : "Following your settings, Writing answers are assessed by the local model on this server only."}
            {speaking
              ? p.audioConsent && p.speaking.cloudAudio
                ? " Your recordings are also sent to Google Gemini, which listens to them."
                : " Your recordings stay on this server. Nobody listens to them, so pronunciation is not assessed and Speaking gets no band."
              : ""}{" "}
            <Link href="/settings#ai" className="text-primary-ink underline underline-offset-4">
              Change in Settings
            </Link>
          </p>
          {room.lines.map((n) => (
            <p key={n} className={cx("mt-2 max-w-prose text-sm", room.short ? "text-ink" : "text-ink-muted")}>
              {n}
            </p>
          ))}
          <Button variant="primary" className="mt-4" busy={action.isPending} disabled={action.isPending} onClick={() => action.mutate({ path: "assess", body: room.short ? { partly: true } : {} })}>
            {room.short ? (assess.capacity.remaining ? `Assess ${assess.capacity.remaining} now, the rest later` : "Assess them when my allowance allows") : `Assess ${assess.total === 1 ? "my answer" : `all ${assess.total} answers`}`}
          </Button>
        </>
      ) : null}
      {action.error ? (
        <p role="alert" className="mt-3 text-sm text-wrong">
          {examMessage(action.error)}
        </p>
      ) : null}
    </section>
  );
}

const LINK: Record<AssessmentLink["state"], string> = {
  none: "Not assessed yet", nothing: "No answer to assess", short: "Too short to assess", waiting: "Waiting to be sent", running: "Being assessed", done: "Assessed", partial: "Partly assessed", failed: "Could not be assessed",
};

function Section({ result: x }: { result: ComponentResult }) {
  return (
    <section id={`section-${x.position}`} data-tour="exam-section" className="mt-12 scroll-mt-6" aria-labelledby={`title-${x.position}`}>
      <SectionTitle id={`title-${x.position}`} aside={PROVENANCE[x.provenance]}>
        {SKILL[x.skill]}
      </SectionTitle>
      {x.withheld ? (
        <div className="mb-4">
          <Notice tone="warn" title="Material withdrawn">Part of this material was corrected or withdrawn after your exam. Your score is kept; the text and answers are no longer shown.</Notice>
        </div>
      ) : null}
      {x.objective ? <Objective result={x} /> : null}
      {x.productive ? <Productive result={x} /> : null}
      {!x.objective && !x.productive ? <p className="text-ink-muted">{x.bandNote}</p> : null}
    </section>
  );
}

function Objective({ result: x }: { result: ComponentResult }) {
  const o = x.objective;
  if (!o) return null;
  const listening = x.skill === "listening";
  const sections = x.content ? (listening ? x.content.sections : inOrder(x.content.sections)) : [];
  const groups = new Map(flatten(sections).map((i) => [i.id, i.group]));
  return (
    <div className="space-y-8">
      <div>
        <h3 className="mb-2 font-bold text-ink">By question type</h3>
        <ul className="grid grid-cols-1 gap-x-10 gap-y-2.5 sm:grid-cols-2">
          {o.types.map((t) => (
            <li key={t.type} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3">
              <span className="text-sm text-ink">{t.name}</span>
              <span className="text-sm font-bold tabular-nums text-ink">
                {t.correct} of {t.total}
              </span>
              <span aria-hidden className="col-span-2 mt-1 h-1.5 overflow-hidden rounded-full bg-surface-sunk">
                <span className={cx("block h-full rounded-full", listening ? "bg-listening" : "bg-reading")} style={{ width: `${(100 * t.correct) / t.total}%` }} />
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="space-y-2">
      {o.details.length ? (
        <details className="rounded-xl border border-rule bg-surface">
          <summary className="disclose min-h-12 cursor-pointer px-4 font-bold">
            Review all {o.maximum} answers{o.unanswered ? ` (${o.unanswered} not answered)` : ""}
          </summary>
          <WideTable label="Your answers" className="border-t border-rule px-4 pb-3">
            <table className="w-full min-w-[34rem] border-collapse text-sm">
              <thead>
                <tr className="border-b border-rule-strong/60 text-left text-xs text-ink-muted">
                  {["No.", "Result", "Your answer", "Accepted answer"].map((h) => (
                    <th key={h} scope="col" className="py-2 pr-3 font-bold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {o.details.map((d) => {
                  const g = groups.get(d.id);
                  return (
                    <tr key={d.id} className="border-b border-rule align-top">
                      <td className="py-2.5 pr-3 font-bold tabular-nums">{d.number}</td>
                      <td className="py-2.5 pr-3">
                        {!d.input ? (
                          <Tag>Not answered</Tag>
                        ) : d.correct ? (
                          <Tag tone="correct">
                            <Check aria-hidden className="size-3.5" /> Correct
                          </Tag>
                        ) : (
                          <Tag tone="wrong">
                            <Cross aria-hidden className="size-3.5" /> Incorrect
                          </Tag>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">{d.input ?? <span className="text-ink-muted">None</span>}</td>
                      <td className="py-2.5 pr-3">
                        <span className="whitespace-pre-line">{g ? readableKey(d.answer, controlFor(g)) : d.answer}</span>
                        {d.explanation ? <span className="mt-1 block text-ink-muted">{d.explanation}</span> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </WideTable>
        </details>
      ) : null}
      {o.transcripts.length || (listening && x.content) ? (
        <details className="rounded-xl border border-rule bg-surface">
          <summary className="disclose min-h-12 cursor-pointer px-4 font-bold">Recording and transcript</summary>
          <div className="space-y-4 border-t border-rule px-4 py-4">
            {(x.content?.recordings ?? []).map((r) => (
              <div key={r.asset}>
                <p className="mb-1 text-sm font-bold">{r.label}</p>
                <AudioPlayer asset={r.asset} label={r.label} />
              </div>
            ))}
            {o.transcripts.length ? o.transcripts.map((t) => <pre key={t.id} className="source-text">{t.transcript.trim()}</pre>) : <p className="text-sm text-ink-muted">This recording has no transcript.</p>}
          </div>
        </details>
      ) : null}
      {sections.map((s, i) => (
        <details key={s.id} className="rounded-xl border border-rule bg-surface">
          <summary className="disclose min-h-12 cursor-pointer px-4 font-bold">{listening ? `Question paper${sections.length > 1 ? `, part ${i + 1}` : ""}` : `Passage ${i + 1}`}</summary>
          <div className="border-t border-rule px-4 py-4">
            <Passage section={s} />
          </div>
        </details>
      ))}
      </div>
    </div>
  );
}

function Productive({ result: x }: { result: ComponentResult }) {
  const p = x.productive;
  if (!p) return null;
  const known = p.criteria.some((c) => c.band !== null);
  return (
    <div className="space-y-8">
      {known ? (
        <div>
          <h3 className="mb-2 font-bold text-ink">Criterion estimates</h3>
          <dl className="divide-y divide-rule border-y border-rule">
            {p.criteria.map((c) => (
              <div key={c.criterion} className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="text-ink">{c.name}</dt>
                <dd className="font-bold tabular-nums text-ink">{c.band !== null ? c.band.toFixed(1) : <span className="font-normal text-ink-muted">Not assessed</span>}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-sm text-ink-muted">AI estimates{x.skill === "writing" ? ", with Task 2 counted twice" : " across the three parts"}. Each report explains its reasons.</p>
        </div>
      ) : null}
      <ul className="space-y-4">
        {p.items.map((l) => {
          const task = x.content?.tasks[l.ordinal];
          const part = x.content?.speaking?.parts[l.ordinal];
          const text = p.responses[l.ordinal]?.trim();
          return (
            <li key={l.ordinal} className="rounded-xl border border-rule bg-surface">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <h3 className="font-bold text-ink">{l.label}</h3>
                <p className="min-w-0 flex-1 text-sm text-ink-muted">
                  {l.words !== null ? `${l.words} words · ` : l.seconds !== null ? `${formatDuration(Math.round(l.seconds))} recorded · ` : ""}
                  {LINK[l.state]}
                  {l.band !== null ? ` · estimate ${l.band.toFixed(1)}` : ""}
                </p>
                {l.assessment ? (
                  <LinkButton size="sm" href={`/assessments/${l.assessment}`}>
                    {l.state === "running" ? "See progress" : "Read the report"}
                  </LinkButton>
                ) : null}
              </div>
              {l.recording ? (
                <div className="border-t border-rule px-4 py-3">
                  {/* biome-ignore lint/a11y/useMediaCaption: the learner's own recording */}
                  <audio controls preload="none" src={`/api/v1/recordings/${l.recording}`} className="w-full" />
                </div>
              ) : null}
              {task || part || text ? (
                <details className="border-t border-rule">
                  <summary className="disclose min-h-12 cursor-pointer px-4 text-sm font-bold">{x.skill === "writing" ? "Task and your answer" : "Questions and your notes"}</summary>
                  <div className="space-y-5 border-t border-rule px-4 py-4">
                    {task ? <TaskPrompt body={task.body} asset={task.images[0]?.asset ?? null} page={task.images[0]?.page ?? null} more={task.images.slice(1)} label={l.label} className="max-w-[70ch]" /> : null}
                    {part ? <div className="whitespace-pre-line text-ink">{part.cue ?? part.questions.join("\n")}</div> : null}
                    {text ? <div className="prose-reading whitespace-pre-line rounded-lg bg-surface-sunk/60 px-4 py-3">{text}</div> : <p className="text-sm text-ink-muted">{x.skill === "writing" ? "Nothing was written." : "No notes."}</p>}
                  </div>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
