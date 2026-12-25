"use client";
import { tabKeys } from "@/lib/tab-keys";
import type { AssessmentDetail } from "@atlas/contracts";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import { useAssessmentReviews } from "@/lib/queries";
import { claimsOf, oneReviewer } from "@/lib/evidence";
import { Claims, ReviewEvidence } from "@/components/ai/evidence";
import { Failure, Notice, SectionTitle, Skeleton, Tag, cx, segments, showCurrent, WideTable } from "@/components/ui";

type Annotation = {
  category: string;
  quote: string;
  suggestion: string;
  explanation: string;
  severity: "minor" | "moderate" | "major";
  start: number;
  end: number;
  from?: string[];
};
type Criterion = { criterion: string; name?: string; band: number; agreement?: string; basis?: string; rationale?: string; evidence?: string[]; strengths?: string[]; weaknesses?: string[]; providerBands?: Record<string, number> };
type Report = {
  estimatedTaskBand: number;
  bandAverage: number;
  task: { module: string; task: number };
  criteria: Criterion[];
  summary: string;
  priorities: string[];
  annotations: Annotation[];
  disagreements?: string[];
  limitations: string[];
  references?: { title: string; source: string; locator: string; origin: string | null }[];
  reviewers?: string[];
  dual?: boolean;
};

const PROVIDER = { gemini: "Google Gemini", local: "Local Qwen" } as const;
const NAMES: Record<string, string> = {
  task_achievement: "Task Achievement",
  task_response: "Task Response",
  coherence_cohesion: "Coherence and Cohesion",
  lexical_resource: "Lexical Resource",
  grammatical_range_accuracy: "Grammatical Range and Accuracy",
};
const AGREEMENT: Record<string, { label: string; tone: "ready" | "accent" | "warn" | "plain" }> = {
  agreed: { label: "Reviewers agreed", tone: "ready" },
  resolved: { label: "Resolved on evidence", tone: "accent" },
  unresolved: { label: "Still disputed", tone: "warn" },
  single: { label: "One reviewer", tone: "plain" },
};

/** Agreement tag and each reviewer's band for one Writing criterion. */
function WritingReviewers({ c }: { c: Report["criteria"][number] }) {
  return (
    <>
      {c.agreement ? <Tag tone={AGREEMENT[c.agreement]?.tone ?? "plain"}>{AGREEMENT[c.agreement]?.label ?? c.agreement}</Tag> : null}
      {c.providerBands ? (
        <p className="mt-1 text-xs text-ink-muted tabular-nums">
          {Object.entries(c.providerBands)
            .map(([p, b]) => `${PROVIDER[p as keyof typeof PROVIDER] ?? p} ${b.toFixed(1)}`)
            .join(" · ")}
        </p>
      ) : null}
    </>
  );
}

const speakingReviewers = (bands: Record<string, number | null> | undefined) =>
  Object.entries(bands ?? {})
    .map(([p, b]) => `${PROVIDER[p as keyof typeof PROVIDER] ?? p} ${b === null ? "not assessed" : b.toFixed(1)}`)
    .join(" · ");

export function AssessmentReport({ assessment }: { assessment: AssessmentDetail }) {
  const report = assessment.result as Report | null;
  const [view, setView] = useState<"consolidated" | "gemini" | "local">("consolidated");
  const reviews = useAssessmentReviews(assessment.id, view !== "consolidated");
  const id = useId();
  const providers = assessment.runs.filter((r) => r.role.startsWith("review:") && r.status === "completed").map((r) => r.provider as "gemini" | "local");
  const tabs = [
    { key: "consolidated" as const, label: "Consolidated review" },
    ...providers.map((p) => ({ key: p, label: `${PROVIDER[p]} independent review` })),
  ];
  return (
    <div className="space-y-8">
      <AIDisclosure skill={assessment.skill} />
      <ReviewEvidence disclosure={assessment.disclosure} skill={assessment.skill} area={assessment.area} />
      <div data-tour="report-tabs" role="tablist" onKeyDown={tabKeys} aria-label="Assessment views" ref={showCurrent} className={segments.track}>
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`${id}-${t.key}`}
            aria-selected={view === t.key} tabIndex={view === t.key ? 0 : -1}
            aria-controls={`${id}-panel`}
            onClick={() => setView(t.key)}
            className={segments.item(view === t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${view}`}>
        {view === "consolidated" ? (
          report && (report as unknown as { kind?: string }).kind === "speaking" ? (
            <SpeakingBody report={report as unknown as SpeakingReport} audio={assessment.audio} />
          ) : report ? (
            <ReportBody report={report} response={assessment.response} mode={assessment.mode} />
          ) : (
            <Notice tone="warn" title="No consolidated report">
              The independent reviews could not be combined into one report. Open each reviewer&apos;s tab to read their review.
            </Notice>
          )
        ) : reviews.isPending ? (
          <Skeleton className="h-64" />
        ) : reviews.error ? (
          <Failure message="The independent review could not be loaded." retry={() => reviews.refetch()} />
        ) : (
          assessment.skill === "speaking" ? (
            <SpeakingProviderReview review={reviews.data?.reviews[view] as SpeakingProvider | undefined} provider={view} />
          ) : (
          <ProviderReview review={reviews.data?.reviews[view] as (Report & { model?: string; rejectedQuotes?: string[] }) | undefined} cross={reviews.data?.crossReviews[view] as CrossReview | undefined} response={assessment.response} provider={view} />
          )
        )}
      </div>
    </div>
  );
}

type CrossReview = { criteria: { criterion: string; band: number; changed: boolean; justification: string }[]; rejectedAnnotations: { quote: string; reason: string }[] };

/** A 0–9 scale with the band marked, so a number always has its place on the IELTS scale. */
function BandScale({ band, marks, label }: { band: number | null; marks?: { name: string; band: number }[]; label: string }) {
  return (
    <span role="img" aria-label={label} className="relative mt-1.5 block h-2 w-full max-w-56 rounded-full bg-surface-sunk">
      {band !== null ? <span className="absolute inset-y-0 left-0 rounded-full bg-ai" style={{ width: `${(band / 9) * 100}%` }} /> : null}
      {marks?.map((m) => (
        <span
          key={m.name}
          title={`${m.name} ${m.band.toFixed(1)}`}
          className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-ai-ink"
          style={{ left: `${(m.band / 9) * 100}%` }}
        />
      ))}
    </span>
  );
}

function BandHeader({ band, average, task, note, label = "Estimated task band" }: { band: number; average: number; task: Report["task"]; note: string; label?: string }) {
  return (
    <div data-tour="report-band" className="relative overflow-hidden rounded-2xl border border-ai-ink/25 bg-ai-tint/60 p-5 sm:p-6">
      <div className="relative flex flex-wrap items-center gap-x-8 gap-y-4">
        <div className="grid size-28 shrink-0 place-items-center rounded-full border-[3px] border-double border-ai-ink/60 bg-surface-raised text-center shadow-1">
          <span>
            <span className="block text-[2.75rem] leading-none font-extrabold tracking-tight tabular-nums text-ink">{band.toFixed(1)}</span>
            <span className="mt-1 block text-[0.625rem] font-extrabold tracking-[0.14em] text-ai-ink">AI ESTIMATE</span>
          </span>
        </div>
        <div className="min-w-0 max-w-md text-sm text-ink-muted">
          <p className="text-sm font-bold text-ink">{label}</p>
          <p className="mt-1">
            {task.module} Writing Task {task.task}. Average of the four criteria: <span className="tabular-nums text-ink">{average.toFixed(2)}</span>.
          </p>
          <p className="mt-1">{note}</p>
        </div>
      </div>
    </div>
  );
}

function ReportBody({ report, response, mode }: { report: Report; response: string; mode: string }) {
  const single = report.dual ? null : oneReviewer(mode);
  return (
    <div className="space-y-10">
      <BandHeader
        band={report.estimatedTaskBand}
        average={report.bandAverage}
        task={report.task}
        label={report.dual ? "Consolidated estimated task band" : "Estimated task band (one reviewer)"}
        note={`${single ? "From one AI review." : "Combined from the independent reviews."} One task is not your Writing band.`}
      />
      {single ? (
        <Notice tone={single.tone} title={single.title}>
          {single.text}
        </Notice>
      ) : null}
      <section aria-labelledby="summary">
        <SectionTitle id="summary">Summary</SectionTitle>
        <p className="prose-reading max-w-prose">{report.summary}</p>
      </section>
      <section aria-labelledby="priorities" data-tour="report-priorities">
        <SectionTitle id="priorities">Improve these first</SectionTitle>
        <ol className="max-w-prose list-decimal space-y-2 pl-5">
          {report.priorities.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="criteria" data-tour="report-criteria">
        <SectionTitle id="criteria">By criterion</SectionTitle>
        <WideTable label="Estimates by criterion">
          <table className="w-full border-collapse text-sm sm:min-w-[40rem]">
            <thead>
              <tr className="border-b border-rule-strong/60 text-left text-xs text-ink-muted">
                <th scope="col" className="py-2 pr-3 font-bold">Criterion</th>
                <th scope="col" className="w-40 py-2 pr-3 text-right font-bold">Estimate</th>
                <th scope="col" className="hidden py-2 pr-3 font-bold sm:table-cell">Reviewers</th>
                <th scope="col" className="hidden py-2 pr-3 font-bold sm:table-cell">Why</th>
              </tr>
            </thead>
            <tbody>
              {report.criteria.map((c) => (
                <tr key={c.criterion} className="border-b border-rule align-top">
                  <th scope="row" className="py-3 pr-3 text-left align-top">
                    <span className="font-bold">{c.name ?? NAMES[c.criterion]}</span>
                    {/* Narrow screens: the reviewer and reason columns fold in here instead of scrolling off-screen. */}
                    <div className="mt-2 space-y-1 font-normal sm:hidden">
                      <WritingReviewers c={c} />
                      <p className="text-ink">{c.basis}</p>
                    </div>
                  </th>
                  <td className="py-3 pr-3 text-right align-top">
                    <span className="text-xl font-extrabold tracking-tight tabular-nums">{c.band.toFixed(1)}</span>
                    <BandScale
                      band={c.band}
                      marks={Object.entries(c.providerBands ?? {}).map(([p, b]) => ({ name: PROVIDER[p as keyof typeof PROVIDER] ?? p, band: b }))}
                      label={`${c.band.toFixed(1)} on the 0 to 9 scale`}
                    />
                  </td>
                  <td className="hidden py-3 pr-3 sm:table-cell">
                    <WritingReviewers c={c} />
                  </td>
                  <td className="hidden max-w-md py-3 pr-3 text-ink sm:table-cell">{c.basis}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </WideTable>
      </section>
      <Annotated response={response} annotations={report.annotations} />
      {report.disagreements?.length ? (
        <section aria-labelledby="disagreements">
          <SectionTitle id="disagreements">Where the reviewers still disagree</SectionTitle>
          <ul className="max-w-prose list-disc space-y-1 pl-5">
            {report.disagreements.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <Limitations items={report.limitations} />
      {report.references?.length ? (
        <section aria-labelledby="refs">
          <SectionTitle id="refs">Reference material used</SectionTitle>
          <ul className="space-y-1 text-sm">
            {report.references.map((r) => (
              <li key={`${r.title}-${r.locator}`}>
                {r.title} <span className="text-ink-muted">({r.source}, {r.locator})</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function Limitations({ items }: { items: string[] }) {
  return (
    <section aria-labelledby="limits">
      <SectionTitle id="limits">Limitations</SectionTitle>
      <ul className="max-w-prose list-disc space-y-1 pl-5 text-sm text-ink-muted">
        <li>AI reviewers can be wrong. When they agree, that is not proof that the estimate is right.</li>
        {items.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </section>
  );
}

const CATEGORY_LABEL: Record<string, string> = {
  grammar: "Grammar",
  vocabulary: "Vocabulary",
  collocation: "Collocation",
  spelling: "Spelling",
  punctuation: "Punctuation",
  cohesion: "Cohesion",
  task: "Task",
};

/** The original response with validated annotations highlighted, plus the same notes as a list. */
function Annotated({ response, annotations }: { response: string; annotations: Annotation[] }) {
  const categories = [...new Set(annotations.map((a) => a.category))];
  const [hidden, setHidden] = useState<string[]>([]);
  const shown = annotations.filter((a) => !hidden.includes(a.category)).sort((a, b) => a.start - b.start);
  // Non-overlapping segments in reading order.
  const segments: { text: string; note?: Annotation; n?: number }[] = [];
  let at = 0;
  shown.forEach((a) => {
    if (a.start < at) return;
    segments.push({ text: response.slice(at, a.start) });
    segments.push({ text: response.slice(a.start, a.end), note: a, n: shown.indexOf(a) + 1 });
    at = a.end;
  });
  segments.push({ text: response.slice(at) });
  return (
    <section aria-labelledby="annotated" data-tour="report-text">
      <SectionTitle id="annotated">Your response, annotated</SectionTitle>
      {annotations.length ? (
        <fieldset className="mb-4 flex flex-wrap gap-2">
          <legend className="sr-only">Show annotation categories</legend>
          {categories.map((c) => {
            const on = !hidden.includes(c);
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                onClick={() => setHidden((h) => (on ? [...h, c] : h.filter((x) => x !== c)))}
                className={cx("min-h-10 rounded-full border px-3.5 text-sm font-bold", on ? "border-primary bg-primary-tint text-ink" : "border-rule-strong/60 bg-surface text-ink-muted")}
              >
                {CATEGORY_LABEL[c] ?? c} ({annotations.filter((a) => a.category === c).length})
              </button>
            );
          })}
        </fieldset>
      ) : (
        <p className="mb-3 text-sm text-ink-muted">No sentence-level corrections were confirmed for this response.</p>
      )}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,65ch)_minmax(18rem,1fr)] xl:items-start">
      <div className="prose-reading whitespace-pre-wrap rounded-2xl border border-rule bg-surface-raised px-5 py-5 shadow-1 sm:px-7 sm:py-6" aria-describedby="annotation-list">
        {segments.map((s, i) =>
          s.note ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional
            <mark key={i} className={cx("rounded-sm px-0.5 text-ink", s.note.severity === "major" ? "bg-wrong-tint underline decoration-wrong decoration-2" : "bg-writing-tint")}>
              {s.text}
              <sup className="ml-0.5 text-xs font-bold text-writing-ink">{s.n}</sup>
            </mark>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional
            <span key={i}>{s.text}</span>
          ),
        )}
      </div>
      {shown.length ? (
        <ol id="annotation-list" aria-label="Notes in the margin" className="space-y-3 xl:max-h-[80dvh] xl:overflow-y-auto xl:pr-1">
          {shown.map((a, i) => (
            <li key={`${a.start}-${a.quote}`} className={cx("rounded-xl border px-4 py-3 text-sm", a.severity === "major" ? "border-wrong/45 bg-wrong-tint/50" : "border-writing-ink/35 bg-writing-tint/50")}>
              <p className="font-bold">
                <span className="tabular-nums text-writing-ink">{i + 1}.</span> {CATEGORY_LABEL[a.category] ?? a.category}
                {a.severity === "major" ? <span className="ml-2 text-wrong">major</span> : null}
              </p>
              <p className="mt-1">
                <span className="text-ink-muted">You wrote: </span>&ldquo;{a.quote}&rdquo;
              </p>
              <p>
                <span className="text-ink-muted">Suggestion (AI): </span>&ldquo;{a.suggestion}&rdquo;
              </p>
              <p className="mt-1 text-ink-muted">{a.explanation}</p>
              {a.from?.length ? <p className="mt-1 text-xs text-ink-muted">Noted by {a.from.map((f) => PROVIDER[f as keyof typeof PROVIDER] ?? f).join(" and ")}</p> : null}
            </li>
          ))}
        </ol>
      ) : null}
      </div>
    </section>
  );
}

function ProviderReview({
  review,
  cross,
  response,
  provider,
}: {
  review: (Report & { model?: string; rejectedQuotes?: string[]; claims?: unknown }) | undefined;
  cross: CrossReview | undefined;
  response: string;
  provider: "gemini" | "local";
}) {
  if (!review) return <Notice tone="warn">This reviewer did not complete a review.</Notice>;
  return (
    <div className="space-y-10">
      <BandHeader
        band={review.estimatedTaskBand}
        average={review.bandAverage}
        task={review.task ?? { module: "", task: 0 }}
        label={`${PROVIDER[provider]}: independent estimate`}
        note={`${PROVIDER[provider]} alone (${review.model ?? "model unknown"}), before seeing the other review.`}
      />
      <section aria-labelledby="pr-criteria">
        <SectionTitle id="pr-criteria">By criterion</SectionTitle>
        <ul className="space-y-4">
          {review.criteria.map((c) => {
            const second = cross?.criteria.find((x) => x.criterion === c.criterion);
            return (
              <li key={c.criterion} className="rounded-xl border border-rule bg-surface px-4 py-3">
                <p className="flex flex-wrap items-baseline justify-between gap-2 font-bold">
                  {NAMES[c.criterion] ?? c.criterion}
                  <span className="text-xl font-extrabold tabular-nums">{c.band.toFixed(1)}</span>
                </p>
                <p className="mt-1 text-sm">{c.rationale}</p>
                {c.strengths?.length ? <p className="mt-2 text-sm"><span className="font-bold">Strengths: </span>{c.strengths.join("; ")}</p> : null}
                {c.weaknesses?.length ? <p className="mt-1 text-sm"><span className="font-bold">Weaknesses: </span>{c.weaknesses.join("; ")}</p> : null}
                {second ? (
                  <p className="mt-2 border-t border-rule pt-2 text-sm text-ink-muted">
                    After the cross-review: {second.band.toFixed(1)} {second.changed ? "(changed)" : "(kept)"}. {second.justification}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>
      <Claims claims={claimsOf(review.claims)} />
      <Annotated response={response} annotations={review.annotations} />
      {review.rejectedQuotes?.length ? (
        <p className="text-sm text-ink-muted">
          {review.rejectedQuotes.length} quotation(s) from this reviewer did not match your text and were removed.
        </p>
      ) : null}
      <Limitations items={review.limitations ?? []} />
    </div>
  );
}

type SpeakingCriterion = { criterion: string; name?: string; band: number | null; rationale?: string; basis?: string; agreement?: string; providerBands?: Record<string, number | null>; strengths?: string[]; weaknesses?: string[] };
type SpeakingReport = {
  kind: "speaking";
  scope: string;
  practiceBand: number | null;
  bandAverage: number | null;
  criteria: SpeakingCriterion[];
  summary: string;
  priorities: string[];
  improvements: { said: string; better: string; why: string; source?: "gemini" | "local" | "both"; at?: number | null }[];
  transcript: string | null;
  segments?: { start: number; end: number; text: string }[] | null;
  transcription?: { engine: string; engineVersion: string | null; processingMs: number | null } | null;
  durationSeconds?: number;
  summaries?: Partial<Record<"gemini" | "local", string>>;
  measurements: Record<string, unknown> | null;
  pronunciationEvidence?: "one_audio_reviewer" | "none";
  consensus?: "dual" | "single_by_choice" | "single_partial";
  calibrationNotice?: string;
  limitations: string[];
  dual: boolean;
};

/** The exact Speaking calibration disclosure (also stored in every Speaking report). */
export const SPEAKING_CALIBRATION_NOTICE =
  "This is an experimental AI-generated Speaking assessment intended to support your practice. Its band estimates have not yet been calibrated against examiner-marked Speaking recordings.";

/** m:ss from seconds (rounded once, so 59.6 s reads 1:00, not 0:60). */
export const clockOf = (seconds: number) => {
  const t = Math.round(seconds);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};
type SpeakingProvider = { model?: string; heardAudio: boolean; practiceBand: number | null; criteria: SpeakingCriterion[]; summary: string; improvements: SpeakingReport["improvements"]; limitations: string[] };

const SPEAKING_NAMES: Record<string, string> = {
  fluency_coherence: "Fluency and Coherence",
  lexical_resource: "Lexical Resource",
  grammatical_range_accuracy: "Grammatical Range and Accuracy",
  pronunciation: "Pronunciation",
};
const SCOPE: Record<string, string> = { single_answer: "a single answer", part_practice: "one part of the test", full_test: "a full Speaking test" };

function SpeakingBand({ band, scope, note, label = "Estimated practice band" }: { band: number | null; scope: string; note: string; label?: string }) {
  return (
    <div data-tour="report-band" className="relative overflow-hidden rounded-2xl border border-ai-ink/25 bg-ai-tint/60 p-5 sm:p-6">
      <div className="relative flex flex-wrap items-center gap-x-8 gap-y-4">
        <div className="grid size-28 shrink-0 place-items-center rounded-full border-[3px] border-double border-ai-ink/60 bg-surface-raised text-center shadow-1">
          <span>
            <span className="block text-[2.75rem] leading-none font-extrabold tracking-tight tabular-nums text-ink">{band === null ? "—" : band.toFixed(1)}</span>
            <span className="mt-1 block text-[0.625rem] font-extrabold tracking-[0.14em] text-ai-ink">AI ESTIMATE</span>
          </span>
        </div>
        <div className="min-w-0 max-w-md text-sm text-ink-muted">
          <p className="text-sm font-bold text-ink">{label}</p>
          <p className="mt-1">Based on {SCOPE[scope] ?? scope}.{band === null ? " Not every criterion could be assessed, so no band is given." : ""}</p>
          <p className="mt-1">{note}</p>
        </div>
      </div>
    </div>
  );
}

function SpeakingBody({ report, audio }: { report: SpeakingReport; audio: string | null }) {
  const m = report.measurements as Record<string, number | string[] | null> | null;
  const player = useRef<HTMLAudioElement>(null);
  // Jump to a moment in the learner's own recording (from a transcript line or a suggestion).
  const seek = (t: number) => {
    const el = player.current;
    if (!el) return;
    el.currentTime = Math.max(0, t - 0.3);
    void el.play().catch(() => undefined);
    el.focus();
  };
  const canSeek = Boolean(audio);
  const basis =
    report.consensus === "single_by_choice"
      ? "Local-only feedback: one local reviewer read the machine transcript; your recording stayed on this server."
      : report.consensus === "single_partial"
        ? "Only one of the two reviews finished, so this is not a two-reviewer consensus."
        : report.pronunciationEvidence === "one_audio_reviewer"
          ? "Two independent reviews compared. Pronunciation rests on Google Gemini alone (the only reviewer that heard you)."
          : "Two independent reviews compared.";
  return (
    <div className="space-y-10">
      <SpeakingBand band={report.practiceBand} scope={report.scope} note={`${basis} A short answer is not your IELTS Speaking band.`} />
      {audio ? (
        <section aria-labelledby="sp-audio">
          <SectionTitle id="sp-audio">Your recording</SectionTitle>
          {/* biome-ignore lint/a11y/useMediaCaption: the machine transcript is shown below */}
          <audio ref={player} controls src={`/api/v1/recordings/${audio}`} className="w-full max-w-xl" />
        </section>
      ) : null}
      <section aria-labelledby="sp-summary" data-tour="report-priorities">
        <SectionTitle id="sp-summary">Summary</SectionTitle>
        <p className="prose-reading max-w-prose">{report.summary}</p>
        <ol className="mt-4 max-w-prose list-decimal space-y-2 pl-5">
          {report.priorities.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="sp-criteria" data-tour="report-criteria">
        <SectionTitle id="sp-criteria">By criterion</SectionTitle>
        <WideTable label="Estimates by criterion">
          <table className="w-full border-collapse text-sm sm:min-w-[40rem]">
            <thead>
              <tr className="border-b border-rule-strong/60 text-left text-xs text-ink-muted">
                <th scope="col" className="py-2 pr-3 font-bold">Criterion</th>
                <th scope="col" className="w-40 py-2 pr-3 text-right font-bold">Estimate</th>
                <th scope="col" className="hidden py-2 pr-3 font-bold sm:table-cell">Reviewers</th>
                <th scope="col" className="hidden py-2 pr-3 font-bold sm:table-cell">Why</th>
              </tr>
            </thead>
            <tbody>
              {report.criteria.map((c) => (
                <tr key={c.criterion} className="border-b border-rule align-top">
                  <th scope="row" className="py-3 pr-3 text-left align-top">
                    <span className="font-bold">{SPEAKING_NAMES[c.criterion] ?? c.criterion}</span>
                    <div className="mt-2 space-y-1 font-normal sm:hidden">
                      <p className="text-xs text-ink-muted tabular-nums">{speakingReviewers(c.providerBands)}</p>
                      <p>{c.basis}</p>
                    </div>
                  </th>
                  <td className="py-3 pr-3 text-right align-top">
                    <span className="text-xl font-extrabold tracking-tight tabular-nums">{c.band === null ? "Not assessed" : c.band.toFixed(1)}</span>
                    {c.band !== null ? <BandScale band={c.band} label={`${c.band.toFixed(1)} on the 0 to 9 scale`} /> : null}
                  </td>
                  <td className="hidden py-3 pr-3 text-xs text-ink-muted tabular-nums sm:table-cell">{speakingReviewers(c.providerBands)}</td>
                  <td className="hidden max-w-md py-3 pr-3 sm:table-cell">{c.basis}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </WideTable>
      </section>
      {report.improvements.length ? (
        <section aria-labelledby="sp-improve">
          <SectionTitle id="sp-improve">Better ways to say it</SectionTitle>
          <ul className="max-w-prose space-y-3">
            {report.improvements.map((x) => (
              <li key={`${x.said}-${x.better}`} className="rounded-xl border border-rule bg-surface px-4 py-3 text-sm">
                <p className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                  {x.source ? <span>{x.source === "both" ? "Suggested by both reviewers" : `Suggested by ${PROVIDER[x.source]}`}</span> : null}
                  {typeof x.at === "number" && canSeek ? (
                    <button type="button" onClick={() => seek(x.at as number)} className="min-h-11 font-bold text-primary-ink underline underline-offset-4 sm:min-h-0">
                      Play from {clockOf(x.at)}
                    </button>
                  ) : x.source === "gemini" ? (
                    <span>Heard in the recording; not found in the machine transcript</span>
                  ) : null}
                </p>
                <p><span className="text-ink-muted">{x.source === "gemini" ? "You said (as heard): " : "You said (as transcribed): "}</span>&ldquo;{x.said}&rdquo;</p>
                <p><span className="text-ink-muted">Suggestion (AI): </span>&ldquo;{x.better}&rdquo;</p>
                <p className="mt-1 text-ink-muted">{x.why}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {report.transcript ? (
        <section aria-labelledby="sp-transcript">
          <SectionTitle id="sp-transcript">Machine transcript</SectionTitle>
          <p className="mb-2 max-w-prose text-sm text-ink-muted">
            Made by speech recognition{report.transcription ? ` (${report.transcription.engineVersion ?? report.transcription.engine})` : ""}, word for word:
            hesitations and repetitions are kept, nothing is corrected. It can mishear words; those are not your mistakes.
          </p>
          {report.segments?.length ? (
            <ol className="max-w-prose space-y-1 rounded-xl border border-rule bg-surface px-3 py-3" aria-label="Transcript with times">
              {report.segments.filter((g) => /[\p{L}\p{N}]/u.test(g.text)).map((g) => (
                <li key={`${g.start}-${g.text}`} className="flex gap-3">
                  {canSeek ? (
                    <button
                      type="button"
                      onClick={() => seek(g.start)}
                      aria-label={`Play from ${clockOf(g.start)}`}
                      className="min-h-11 min-w-12 shrink-0 rounded-sm text-left text-xs font-bold tabular-nums text-primary-ink underline underline-offset-4 sm:min-h-0 sm:py-1"
                    >
                      {clockOf(g.start)}
                    </button>
                  ) : (
                    <span className="min-w-12 shrink-0 py-1 text-xs tabular-nums text-ink-muted">{clockOf(g.start)}</span>
                  )}
                  <span className="prose-reading py-0.5">{g.text}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="prose-reading max-w-prose whitespace-pre-wrap rounded-xl border border-rule bg-surface px-5 py-4">{report.transcript}</p>
          )}
        </section>
      ) : null}
      {m ? (
        <section aria-labelledby="sp-measure">
          <SectionTitle id="sp-measure">Measured from the recording</SectionTitle>
          <dl className="grid max-w-xl grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
            {[
              ["Recording length (s)", m.durationSeconds],
              ["Speaking time (s)", m.speakingSeconds],
              ["Pauses of 0.4 s or more", m.pauses],
              ["Pauses of 1 s or more", m.longPauses],
              ["Words per minute (from the transcript)", m.wordsPerMinute],
              ["Hesitation sounds (um, er…)", m.fillers],
            ].map(([k, v]) => (
              <div key={String(k)} className="contents">
                <dt className="text-ink-muted">{k}</dt>
                <dd className="text-right tabular-nums">{v === null || v === undefined ? "—" : String(v)}</dd>
              </div>
            ))}
          </dl>
          <ul className="mt-3 max-w-prose list-disc space-y-1 pl-5 text-xs text-ink-muted">
            {(m.limitations as string[] | undefined)?.map((l) => <li key={l}>{l}</li>)}
          </ul>
        </section>
      ) : null}
      <Limitations items={report.limitations} />
    </div>
  );
}

function SpeakingProviderReview({ review, provider }: { review: SpeakingProvider | undefined; provider: "gemini" | "local" }) {
  if (!review) return <Notice tone="warn">This reviewer did not complete a review.</Notice>;
  return (
    <div className="space-y-8">
      <SpeakingBand
        band={review.practiceBand}
        scope="single_answer"
        note={`${PROVIDER[provider]} alone (${review.model ?? "model unknown"}). ${review.heardAudio ? "Listened to the recording." : "Read the machine transcript only; could not hear the recording."}`}
      />
      <ul className="space-y-4">
        {review.criteria.map((c) => (
          <li key={c.criterion} className="rounded-xl border border-rule bg-surface px-4 py-3">
            <p className="flex justify-between gap-2 font-bold">
              {SPEAKING_NAMES[c.criterion] ?? c.criterion}
              <span className="font-extrabold tabular-nums">{c.band === null ? "Not assessed" : c.band.toFixed(1)}</span>
            </p>
            <p className="mt-1 text-sm">{c.rationale}</p>
            {c.strengths?.length || c.weaknesses?.length ? (
              <div className="mt-2 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                {c.strengths?.length ? (
                  <div>
                    <p className="text-xs font-bold text-ink-muted">Strengths</p>
                    <ul className="list-disc pl-5">{c.strengths.map((x) => <li key={x}>{x}</li>)}</ul>
                  </div>
                ) : null}
                {c.weaknesses?.length ? (
                  <div>
                    <p className="text-xs font-bold text-ink-muted">To work on</p>
                    <ul className="list-disc pl-5">{c.weaknesses.map((x) => <li key={x}>{x}</li>)}</ul>
                  </div>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {review.summary ? <p className="prose-reading max-w-prose">{review.summary}</p> : null}
      {review.improvements?.length ? (
        <ul className="max-w-prose space-y-3">
          {review.improvements.map((x) => (
            <li key={`${x.said}-${x.better}`} className="rounded-xl border border-rule bg-surface px-4 py-3 text-sm">
              <p>&ldquo;{x.said}&rdquo; → &ldquo;{x.better}&rdquo;</p>
              <p className="mt-1 text-ink-muted">{x.why}</p>
            </li>
          ))}
        </ul>
      ) : null}
      <Limitations items={review.limitations} />
    </div>
  );
}

/**
 * Shown above every assessment view (consolidated and each independent review): what this is,
 * the known scoring tendency, and where the method and its limits are explained.
 */
function AIDisclosure({ skill }: { skill: string }) {
  return (
    <aside aria-label="About AI estimates" className="max-w-prose space-y-1.5 rounded-xl border border-ai-ink/40 bg-ai-tint/60 px-4 py-3 text-sm text-ink">
      <p className="font-bold">This assessment is an AI-generated learning estimate, not an official IELTS examiner score.</p>
      <p className="text-ink-muted">
        {skill === "speaking"
          ? SPEAKING_CALIBRATION_NOTICE
          : "In an early test with 16 examiner-marked scripts, AI estimates were often lower than the examiner for strong writing. The current reviewers have not been measured yet."}{" "}
        <Link href="/assessments/methodology" className="text-primary-ink underline underline-offset-4">
          How estimates are made and their limits
        </Link>
      </p>
    </aside>
  );
}
