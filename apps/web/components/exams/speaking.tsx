"use client";
import { ArrowRight } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { formatClock } from "@/lib/practice";
import { useAIPreferences, useRecordings } from "@/lib/queries";
import { useExamDraft, useHandIn } from "@/lib/exams";
import { Notice, cx } from "@/components/ui";
import { ExamClock, ExamHeader, ExamScreen, FinishButton, PartBanner } from "@/components/exam/frame";
import { Recorder } from "@/components/ai/recorder";
import { ConfirmDialog } from "@/components/practice/chrome";
import { cleanQuestion } from "@/components/practice/speaking";
import { tidy } from "@/components/practice/writing";
import { DraftNotices, SaveLine, TIMING, type Workspace } from "./shared";

const BRIEF: Record<number, string> = {
  1: "Questions about you and familiar topics. Answer each one in a few sentences, one after the other, in a single recording.",
  2: "You have one minute to prepare and may make notes. Then talk about the topic for up to two minutes.",
  3: "Longer questions connected to the Part 2 topic. Give reasons and examples, in a single recording.",
};

export function SpeakingExam({ exam, active, clock, refresh }: Workspace) {
  const parts = active.content.speaking?.parts ?? [];
  const strict = exam.timing === "strict";
  const saved = active.payload?.kind === "written" ? active.payload.responses : [];
  const draft = useExamDraft<string[]>({ exam: exam.id, active, initial: parts.map((_, i) => saved[i] ?? ""), toPayload: (responses) => ({ kind: "written", responses }), onClosed: refresh });
  const { handIn, busy, error } = useHandIn(exam.id, active, draft);
  // "<part index>" or "<part index>:talk" once the preparation minute is over.
  const [place, talk] = String(draft.progress.current ?? "0").split(":");
  const at = Math.min(Math.max(0, Number(place) || 0), parts.length - 1);
  const part = parts[at];
  const ai = useAIPreferences();
  const audio = Boolean(ai.data?.speakingAudio);
  const recordings = useRecordings(active.practice, audio);
  const recorded = (i: number) => (recordings.data ?? []).find((r) => r.ordinal === i) ?? null;
  const [confirming, setConfirming] = useState(false);
  const last = at === parts.length - 1;
  const ready = part.prepare === 0 || talk === "talk" || Boolean(recorded(at));
  const missing = parts.filter((_, i) => !recorded(i));
  const notes = useId();
  return (
    <ExamScreen label="Speaking exam">
      <ExamHeader
        context="Speaking"
        detail={active.content.speaking?.topic ?? "3 parts"}
        mode={strict ? "test" : "practice"}
        modeLabel={TIMING[exam.timing]}
        leaveLabel={clock.seconds === null ? "Leave (your recordings are kept)" : "Leave (your recordings are kept, the time keeps running)"}
        exitHref="/exams"
        clock={<ExamClock started={clock.started} seconds={clock.seconds} mode={clock.seconds === null ? "practice" : "test"} onExpire={() => void handIn(true)} />}
      />
      <PartBanner part={`Part ${part.part}`}>{BRIEF[part.part]}</PartBanner>
      <div className="exam-content min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid grid-cols-1 w-full max-w-5xl gap-8 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <section aria-label={`Part ${part.part} questions`} key={part.id}>
            <DraftNotices draft={draft} noun="notes" />
            {part.cue ? <div className="border border-exam-rule-strong bg-exam-surface p-5 text-[1.0625rem] leading-relaxed whitespace-pre-line text-exam-ink">{tidy(part.cue)}</div> : <Questions questions={part.questions} />}
          </section>
          <section aria-label="Your answer" className="space-y-5" key={`answer-${at}`}>
            {ready ? (
              ai.isPending ? null : audio ? (
                recordings.isPending ? null : (
                  <div>
                    <h2 className="mb-2 text-sm font-bold text-exam-ink">Record your answer</h2>
                    <Recorder session={active.practice} ordinal={at} maxSeconds={part.seconds} once={strict} saved={recorded(at)} onSaved={() => recordings.refetch()} onDeleted={() => recordings.refetch()} />
                    <p className="mt-2 text-xs text-exam-muted">
                      Up to {formatClock(part.seconds)}. {strict ? "One take, as in the test: it is saved when you stop." : "You can listen back and record again."}
                    </p>
                  </div>
                )
              ) : (
                <Notice title="Recording is not switched on for your account">Say your answers aloud and write notes. Notes alone cannot be given a Speaking estimate.</Notice>
              )
            ) : (
              <Preparation seconds={part.prepare} onDone={() => draft.move({ current: `${at}:talk` })} />
            )}
            <div>
              <label htmlFor={notes} className="mb-1 block text-sm font-bold text-exam-ink">
                Notes {part.part === 2 ? "" : "(optional)"}
              </label>
              <textarea
                id={notes}
                value={draft.value[at]}
                onChange={(e) => {
                  const text = e.target.value;
                  draft.update((prev) => prev.map((r, i) => (i === at ? text : r)));
                }}
                className="min-h-40 w-full resize-y border border-exam-rule-strong bg-exam-surface px-3 py-3 text-base leading-relaxed text-exam-ink outline-none focus-visible:border-exam-accent"
              />
              <p className="mt-1 text-xs text-exam-muted">Notes are not marked.</p>
            </div>
          </section>
        </div>
      </div>
      <footer className="z-20 shrink-0 border-t border-exam-rule-strong bg-exam-bar pb-[env(safe-area-inset-bottom)]">
        <div className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-3 py-1.5">
          <ol aria-label="Parts" className="flex gap-1.5">
            {parts.map((p, i) => (
              <li key={p.id} aria-current={i === at ? "step" : undefined} className={cx("inline-flex min-h-9 items-center rounded-[3px] border px-3 text-[0.8125rem] font-bold", i === at ? "border-exam-accent bg-exam-accent text-exam-on-accent" : "border-exam-rule-strong bg-exam-surface text-exam-ink")}>
                Part {p.part}
                {recorded(i) ? <span className="font-normal">&nbsp;· recorded</span> : null}
              </li>
            ))}
          </ol>
          <SaveLine draft={draft} error={error} />
          <div className="ml-auto flex gap-1">
            {!last ? (
              <button type="button" onClick={() => draft.move({ current: String(at + 1) })} className="inline-flex min-h-11 items-center gap-1.5 rounded-[3px] border border-exam-rule-strong bg-exam-surface px-3.5 text-[0.875rem] font-bold text-exam-ink hover:border-exam-accent">
                Go to Part {parts[at + 1].part}
                <ArrowRight aria-hidden className="size-4" />
              </button>
            ) : (
              <FinishButton disabled={busy} onClick={() => setConfirming(true)}>
                {busy ? "Handing in…" : "Hand in"}
              </FinishButton>
            )}
          </div>
        </div>
      </footer>
      <ConfirmDialog open={confirming} title="Hand in Speaking?" confirm="Hand in section" busy={busy} onConfirm={() => void handIn().then(() => setConfirming(false))} onClose={() => setConfirming(false)}>
        <p>
          {missing.length ? `${missing.map((p) => `Part ${p.part}`).join(", ")} ${missing.length === 1 ? "has" : "have"} no saved recording and cannot be assessed.` : "All three parts are recorded."} You cannot come back to this section.
        </p>
      </ConfirmDialog>
    </ExamScreen>
  );
}

function Questions({ questions }: { questions: string[] }) {
  const [q, setQ] = useState(0);
  const last = q >= questions.length - 1;
  return (
    <div>
      <p className="text-sm tabular-nums text-exam-muted" aria-live="polite">
        Question {q + 1} of {questions.length}
      </p>
      <p className="mt-2 min-h-24 text-2xl leading-snug text-exam-ink">{cleanQuestion(questions[q] ?? "")}</p>
      {!last ? (
        <button type="button" onClick={() => setQ(q + 1)} className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-[3px] border border-exam-rule-strong bg-exam-surface px-3.5 text-sm font-bold text-exam-ink hover:border-exam-accent">
          Next question <ArrowRight aria-hidden className="size-4" />
        </button>
      ) : (
        <p className="mt-4 text-sm text-exam-muted">That is the last question. Stop the recording when you have finished.</p>
      )}
    </div>
  );
}

function Preparation({ seconds, onDone }: { seconds: number; onDone: () => void }) {
  const [ends, setEnds] = useState<number | null>(null);
  const [left, setLeft] = useState(seconds);
  // biome-ignore lint/correctness/useExhaustiveDependencies: onDone only matters when the time runs out
  useEffect(() => {
    if (ends === null) return;
    const t = setInterval(() => {
      const s = Math.max(0, Math.ceil((ends - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        clearInterval(t);
        onDone();
      }
    }, 250);
    return () => clearInterval(t);
  }, [ends]);
  return (
    <div className="border border-exam-rule-strong bg-exam-surface p-4">
      <h2 className="text-sm font-bold text-exam-ink">Preparation</h2>
      <p role="timer" className="mt-1 text-3xl font-bold tabular-nums text-exam-ink">
        {formatClock(left)}
      </p>
      <p className="mt-1 text-sm text-exam-muted">Make notes below. Recording opens when the minute is over.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {ends === null ? (
          <button type="button" onClick={() => setEnds(Date.now() + seconds * 1000)} className="min-h-11 rounded-[3px] bg-exam-accent px-4 text-sm font-bold text-exam-on-accent">
            Start the minute
          </button>
        ) : null}
        <button type="button" onClick={onDone} className="min-h-11 rounded-[3px] border border-exam-rule-strong bg-exam-surface px-4 text-sm font-bold text-exam-ink hover:border-exam-accent">
          I am ready to speak
        </button>
      </div>
    </div>
  );
}
