"use client";
import { tabKeys } from "@/lib/tab-keys";
import { useState } from "react";
import { countWords } from "@/lib/practice";
import { useExamDraft, useHandIn } from "@/lib/exams";
import { cx } from "@/components/ui";
import { Divider, ExamClock, ExamHeader, ExamScreen, FinishButton, PartBanner } from "@/components/exam/frame";
import { ConfirmDialog } from "@/components/practice/chrome";
import { TaskPrompt } from "@/components/practice/writing";
import { DraftNotices, SaveLine, TIMING, type Workspace } from "./shared";

export function WritingExam({ exam, active, clock, refresh }: Workspace) {
  const tasks = active.content.tasks;
  const saved = active.payload?.kind === "written" ? active.payload.responses : [];
  const draft = useExamDraft<string[]>({ exam: exam.id, active, initial: tasks.map((_, i) => saved[i] ?? ""), toPayload: (responses) => ({ kind: "written", responses }), onClosed: refresh });
  const { handIn, busy, error } = useHandIn(exam.id, active, draft);
  const start = tasks.findIndex((t) => t.id === draft.progress.current);
  const [at, setAt] = useState(Math.max(0, start));
  const [pane, setPane] = useState<"task" | "answer">("task");
  const [split, setSplit] = useState(48);
  const [confirming, setConfirming] = useState(false);
  const task = tasks[at];
  const words = draft.value.map(countWords);
  const go = (i: number) => {
    setAt(i);
    draft.move({ current: tasks[i].id });
  };
  const short = tasks.map((t, i) => ({ t, n: words[i] })).filter(({ t, n }) => n < t.minWords);
  return (
    <ExamScreen label="Writing exam">
      <ExamHeader
        context="Academic Writing"
        detail={`${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}`}
        mode={exam.timing === "strict" ? "test" : "practice"}
        modeLabel={TIMING[exam.timing]}
        leaveLabel={clock.seconds === null ? "Leave (your answers are kept)" : "Leave (your answers are kept, the time keeps running)"}
        exitHref="/exams"
        clock={<ExamClock started={clock.started} seconds={clock.seconds} mode={clock.seconds === null ? "practice" : "test"} onExpire={() => void handIn(true)} />}
      />
      <PartBanner part={`Part ${task.part}`}>
        You should spend about {task.minutes} minutes on this task. Write at least {task.minWords} words.
      </PartBanner>
      <div role="tablist" onKeyDown={tabKeys} aria-label="Writing workspace" className="flex shrink-0 border-b border-exam-rule bg-exam-surface lg:hidden">
        {(["task", "answer"] as const).map((t) => (
          <button key={t} role="tab" type="button" aria-selected={pane === t} tabIndex={pane === t ? 0 : -1} onClick={() => setPane(t)} className={cx("min-h-11 flex-1 border-b-2 text-sm font-bold", pane === t ? "border-exam-accent text-exam-ink" : "border-transparent text-exam-muted")}>
            {t === "task" ? "Task" : `Your answer · ${words[at]} words`}
          </button>
        ))}
      </div>
      <div className="exam-content flex min-h-0 flex-1" style={{ "--split": `${split}%` } as React.CSSProperties}>
        <section
          key={task.id}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling pane must be reachable by keyboard
          tabIndex={0}
          aria-label={`Part ${task.part} task`}
          className={cx("relative min-h-0 w-full overflow-y-auto px-4 py-5 sm:px-6 lg:block lg:w-[var(--split)] lg:shrink-0 lg:px-8", pane === "task" ? "block" : "hidden")}
        >
          <TaskPrompt body={task.body} asset={task.images[0]?.asset ?? null} page={task.images[0]?.page ?? null} more={task.images.slice(1)} label={`Writing Task ${task.part}`} priority className="max-w-[70ch]" />
        </section>
        <Divider value={split} onChange={setSplit} />
        <section aria-label={`Your answer to Part ${task.part}`} className={cx("min-h-0 w-full flex-col px-4 py-4 sm:px-6 lg:flex lg:flex-1 lg:px-8 lg:py-5", pane === "answer" ? "flex" : "hidden")}>
          <DraftNotices draft={draft} noun="writing" />
          <label htmlFor={`answer-${task.id}`} className="sr-only">
            Your answer to Part {task.part}
          </label>
          <textarea
            key={task.id}
            id={`answer-${task.id}`}
            value={draft.value[at]}
            onChange={(e) => {
              const text = e.target.value;
              draft.update((prev) => prev.map((r, i) => (i === at ? text : r)));
            }}
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="sentences"
            className="min-h-[50dvh] w-full flex-1 resize-none border border-exam-rule-strong bg-exam-surface px-3 py-3 text-[1rem] leading-[1.7] text-exam-ink outline-none focus-visible:border-exam-accent lg:min-h-0"
          />
          <p className="mt-2 text-sm tabular-nums text-exam-ink">
            Word count: <strong>{words[at]}</strong>
            <span className="text-exam-muted">{words[at] < task.minWords ? ` · ${task.minWords - words[at]} below the ${task.minWords} minimum` : ` · minimum of ${task.minWords} reached`}</span>
          </p>
        </section>
      </div>
      <footer className="z-20 shrink-0 border-t border-exam-rule-strong bg-exam-bar pb-[env(safe-area-inset-bottom)]">
        <div className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-3 py-1.5">
          <nav aria-label="Tasks" className="flex gap-1.5">
            {tasks.map((t, i) => (
              <button
                key={t.id}
                type="button"
                aria-current={i === at ? "true" : undefined}
                onClick={() => go(i)}
                className={cx("min-h-11 rounded-[3px] border px-3 text-[0.8125rem] font-bold", i === at ? "border-exam-accent bg-exam-accent text-exam-on-accent" : "border-exam-rule-strong bg-exam-surface text-exam-ink hover:border-exam-accent")}
              >
                Part {t.part} <span className="font-normal tabular-nums">· {words[i]} words</span>
              </button>
            ))}
          </nav>
          <SaveLine draft={draft} error={error} />
          <div className="ml-auto">
            <FinishButton disabled={busy} onClick={() => setConfirming(true)}>
              {busy ? "Handing in…" : "Hand in"}
            </FinishButton>
          </div>
        </div>
      </footer>
      <ConfirmDialog open={confirming} title="Hand in Writing?" confirm="Hand in section" busy={busy} onConfirm={() => void handIn().then(() => setConfirming(false))} onClose={() => setConfirming(false)}>
        <p>
          {tasks.map((t, i) => `Part ${t.part}: ${words[i]} words`).join(". ")}.
          {short.length ? ` ${short.map(({ t }) => `Part ${t.part}`).join(" and ")} ${short.length === 1 ? "is" : "are"} under the minimum length, which usually lowers the band.` : ""} You cannot come back to this section.
        </p>
      </ConfirmDialog>
    </ExamScreen>
  );
}
