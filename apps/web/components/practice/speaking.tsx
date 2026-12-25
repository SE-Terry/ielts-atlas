"use client";
import type { PracticeDetail, Productive } from "@atlas/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { api, messageOf } from "@/lib/api";
import { countWords, formatClock } from "@/lib/practice";
import { useDraft } from "@/lib/use-draft";
import { useAIPreferences, useRecordings } from "@/lib/queries";
import { Recorder } from "@/components/ai/recorder";
import { Button, Notice, Tag, cx } from "@/components/ui";
import { ExamClock, ExamHeader, ExamScreen, PartBanner, FinishButton } from "@/components/exam/frame";
import { ConfirmDialog, SaveStatus } from "./chrome";
import { tidy } from "./writing";

const partOf = (area: string) => Number(/Part (\d)/.exec(area)?.[1] ?? 0);

/** What happens in each part of the Speaking test, as the banner states it. */
const PART_BRIEF: Record<number, string> = {
  1: "The examiner asks you about yourself and familiar topics. Answer each question in a few sentences.",
  2: "You have one minute to prepare and may make notes. Then talk about the topic for one to two minutes.",
  3: "The examiner asks further, more abstract questions connected to the Part 2 topic.",
};

/** Strip source numbering such as "1 ", "2) " from a listed question, for display next to our own counter. */
export const cleanQuestion = (q: string) => q.replace(/^\s*\d+[).:]?\s+/, "");

export function SpeakingWorkspace({ session }: { session: PracticeDetail }) {
  const prompts = session.content as Productive[];
  const router = useRouter();
  const client = useQueryClient();
  const payload = session.submission?.payload;
  const initial =
    payload?.kind === "written" && payload.responses.length === prompts.length ? payload.responses : prompts.map(() => "");
  const draft = useDraft<string[]>({
    session: session.id,
    initial,
    serverUpdated: session.submission?.updated ?? null,
    toSubmission: (r) => ({ kind: "written", responses: r }),
    enabled: true,
  });
  const [current, setCurrent] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ai = useAIPreferences();
  const audio = Boolean(ai.data?.speakingAudio);
  const recordings = useRecordings(session.id, audio);
  const recorded = new Set((recordings.data ?? []).map((r) => r.ordinal));
  // A prompt is answered by notes or by a saved recording.
  const filled = draft.value.filter((r, i) => r.trim() || recorded.has(i)).length;
  const prompt = prompts[current];
  const index = session.selection[current]?.index ?? null;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api(`practice/${session.id}/submit`, { method: "POST", body: { kind: "written", responses: draft.value } });
      draft.clearBackup();
      await client.invalidateQueries({ queryKey: ["session", session.id] });
      client.invalidateQueries({ queryKey: ["history"] });
      client.invalidateQueries({ queryKey: ["progress"] });
      setConfirming(false);
      router.refresh();
    } catch (e) {
      setError(messageOf(e));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ExamScreen label="Speaking practice screen">
      <ExamHeader
        context={prompts.length > 1 ? `Speaking · ${prompts.length} prompts` : prompt.area}
        detail={audio ? "recordings stay private to your account" : "text practice, nothing is recorded"}
        mode="practice"
        exitHref="/speaking"
        clock={<ExamClock started={session.started} seconds={null} mode="practice" />}
      />
      <PartBanner part={`Part ${partOf(prompt.area)}`}>{PART_BRIEF[partOf(prompt.area)] ?? "Answer the questions as fully as you can."}</PartBanner>
      <div className="exam-content relative flex min-h-0 flex-1 flex-col overflow-y-auto">
      {prompts.length > 1 ? (
        <nav aria-label="Prompts in this session" className="border-b border-rule bg-surface">
          <div className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 sm:px-5">
            {prompts.map((p, i) => (
              <button
                key={`${p.id}:${session.selection[i]?.index ?? "all"}`}
                type="button"
                aria-current={i === current ? "true" : undefined}
                onClick={() => setCurrent(i)}
                className={cx(
                  "min-h-11 shrink-0 border-b-2 px-3 text-sm font-bold",
                  i === current ? "border-primary text-ink" : "border-transparent text-ink-muted hover:text-ink",
                )}
              >
                {i + 1}. Part {partOf(p.area)}
                {draft.value[i]?.trim() ? <span className="sr-only"> (has notes)</span> : null}
                {draft.value[i]?.trim() ? <span aria-hidden className="ml-1.5 inline-block size-1.5 rounded-full bg-primary align-middle" /> : null}
              </button>
            ))}
          </div>
        </nav>
      ) : null}
      <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
        {draft.recovered ? (
          <div className="mb-4">
            <Notice tone="warn" title="Recovered unsaved notes">
              This device had newer notes than the server. They have been restored and will be saved now.
            </Notice>
          </div>
        ) : null}
        <SpeakingPrompt
          key={`${prompt.id}-${current}`}
          prompt={prompt}
          index={index}
          value={draft.value[current] ?? ""}
          onChange={(text) => draft.update((prev) => prev.map((r, i) => (i === current ? text : r)))}
          recorder={
            audio ? (
              <Recorder
                key={`rec-${current}`}
                session={session.id}
                ordinal={current}
                maxSeconds={partOf(prompt.area) === 2 ? 150 : 90}
                saved={(recordings.data ?? []).find((r) => r.ordinal === current) ?? null}
                onSaved={() => recordings.refetch()}
                onDeleted={() => recordings.refetch()}
              />
            ) : null
          }
        />
      </div>
      </div>
      <footer data-tour-floor className="z-20 shrink-0 border-t border-exam-rule-strong bg-exam-bar pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex min-h-16 max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
          {prompts.length > 1 ? (
            <div className="flex gap-1">
              <Button size="sm" disabled={current === 0} onClick={() => setCurrent((c) => c - 1)} aria-label="Previous prompt">
                <ChevronLeft aria-hidden className="size-4" />
              </Button>
              <Button size="sm" disabled={current === prompts.length - 1} onClick={() => setCurrent((c) => c + 1)} aria-label="Next prompt">
                <ChevronRight aria-hidden className="size-4" />
              </Button>
            </div>
          ) : null}
          <span className="text-sm tabular-nums text-ink-muted">
            Answered <strong className="text-ink">{filled}</strong> of {prompts.length}
          </span>
          <SaveStatus state={draft.state} savedAt={draft.savedAt} />
          {error ? (
            <span role="alert" className="text-sm text-wrong">
              {error}
            </span>
          ) : null}
          <span className="ml-auto">
            <FinishButton disabled={filled < prompts.length} onClick={() => setConfirming(true)}>Finish practice</FinishButton>
          </span>
        </div>
        {filled < prompts.length ? (
          <p className="mx-auto max-w-5xl px-4 pb-2 text-xs text-ink-muted sm:px-6">{audio ? "Record or write notes for every prompt to finish." : "Add notes for every prompt to finish."}</p>
        ) : null}
      </footer>
      <ConfirmDialog
        open={confirming}
        title="Finish this speaking practice?"
        confirm="Finish and save"
        busy={busy}
        onConfirm={submit}
        onClose={() => setConfirming(false)}
      >
        <p>Your notes will be saved to your history and can no longer be edited. Speaking is not scored.</p>
      </ConfirmDialog>
    </ExamScreen>
  );
}

function SpeakingPrompt({
  prompt,
  index,
  value,
  onChange,
  recorder,
}: {
  prompt: Productive;
  index: number | null;
  value: string;
  onChange: (text: string) => void;
  recorder?: React.ReactNode;
}) {
  const part = partOf(prompt.area);
  const questions = index !== null ? [prompt.questions[index]] : prompt.questions;
  const [q, setQ] = useState(0);
  const notesId = useId();
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section aria-labelledby="prompt-title" data-tour="speak-prompt">
        <div className="mb-3 flex items-center gap-2">
                    <h2 id="prompt-title" className="text-sm font-bold text-ink-muted">
            {prompt.area}
          </h2>
        </div>
        {part === 2 && prompt.cue ? (
          <>
            <div className="rounded-md border border-rule-strong bg-surface-raised p-5">
              <div className="whitespace-pre-line text-lg leading-relaxed text-ink">{tidy(prompt.cue)}</div>
            </div>
            <PartTwoTimers />
          </>
        ) : questions.length ? (
          <div>
            <p className="text-sm text-ink-muted tabular-nums" aria-live="polite">
              Question {q + 1} of {questions.length}
            </p>
            <p className="mt-2 min-h-24 text-2xl leading-snug text-ink">{cleanQuestion(questions[q])}</p>
            {questions.length > 1 ? (
              <div className="mt-4 flex gap-2">
                <Button size="sm" disabled={q === 0} onClick={() => setQ(q - 1)}>
                  <ChevronLeft aria-hidden className="size-4" /> Previous question
                </Button>
                <Button size="sm" disabled={q === questions.length - 1} onClick={() => setQ(q + 1)}>
                  Next question <ChevronRight aria-hidden className="size-4" />
                </Button>
              </div>
            ) : null}
            <details className="mt-6 rounded-md border border-rule bg-surface">
              <summary className="disclose min-h-11 cursor-pointer px-4 py-2.5 text-sm font-bold">All questions in this group</summary>
              <ol className="list-decimal space-y-1 border-t border-rule py-3 pr-4 pl-9 text-ink">
                {questions.map((x) => (
                  <li key={x}>{cleanQuestion(x)}</li>
                ))}
              </ol>
            </details>
          </div>
        ) : (
          <div className="whitespace-pre-line text-lg leading-relaxed">{tidy(prompt.body)}</div>
        )}
      </section>
      <section aria-labelledby={`${notesId}-label`} className="flex flex-col">
        {recorder ? (
          <div data-tour="speak-record" className="mb-5">
            <p className="mb-2 text-sm font-bold">Speak your answer</p>
            {recorder}
          </div>
        ) : null}
        <label id={`${notesId}-label`} htmlFor={notesId} className="mb-1 text-sm font-bold">
          Your notes or answer
        </label>
        <p className="mb-2 text-xs text-ink-muted">
          Say your answer aloud, then write key points, useful phrases or a full answer here.
        </p>
        <textarea
          id={notesId}
          data-tour="speak-notes"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-72 flex-1 resize-y rounded-md border border-rule-strong/70 bg-surface px-4 py-3 text-[1.0625rem] leading-relaxed text-ink focus-visible:border-primary"
        />
        <p className="mt-1 text-xs tabular-nums text-ink-muted">{countWords(value)} words</p>
      </section>
    </div>
  );
}

/** Part 2: one minute to prepare, up to two minutes to speak. Informational only. */
function PartTwoTimers() {
  return (
    <div data-tour="speak-timers" className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Countdown label="Preparation" seconds={60} />
      <Countdown label="Speaking" seconds={120} />
    </div>
  );
}

function Countdown({ label, seconds }: { label: string; seconds: number }) {
  const [left, setLeft] = useState(seconds);
  const [running, setRunning] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    if (!running) return;
    timer.current = setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [running]);
  const done = left === 0;
  useEffect(() => {
    if (done) setRunning(false);
  }, [done]);
  return (
    <div className="flex items-center gap-3 rounded-md border border-rule bg-surface px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-ink-muted">{label}</p>
        <p role="timer" aria-live={done ? "assertive" : "off"} className={cx("text-xl font-bold tabular-nums", done && "text-warn")}>
          {done ? "Time is up" : formatClock(left)}
        </p>
      </div>
      <Button size="sm" onClick={() => setRunning((r) => !r)} disabled={done} aria-label={`${running ? "Pause" : "Start"} ${label.toLowerCase()} timer`}>
        {running ? <Pause aria-hidden className="size-4" /> : <Play aria-hidden className="size-4" />}
      </Button>
      <Button
        size="sm"
        variant="quiet"
        onClick={() => {
          setRunning(false);
          setLeft(seconds);
        }}
        aria-label={`Reset ${label.toLowerCase()} timer`}
      >
        <RotateCcw aria-hidden className="size-4" />
      </Button>
    </div>
  );
}
