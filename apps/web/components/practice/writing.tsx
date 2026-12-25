"use client";
import { tabKeys } from "@/lib/tab-keys";
import type { PracticeDetail, Productive } from "@atlas/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { api, messageOf } from "@/lib/api";
import { countWords, suggestedMinutes } from "@/lib/practice";
import { useDraft } from "@/lib/use-draft";
import { Plate } from "@/components/plate";
import { Notice, cx } from "@/components/ui";
import { Divider, ExamClock, type ExamMode, ExamHeader, ExamScreen, FinishButton, PartBanner } from "@/components/exam/frame";
import { ConfirmDialog, SaveStatus } from "./chrome";

const minimum = (area: string) => (/Task 1/.test(area) ? 150 : 250);

/**
 * A writing task as the learner should meet it. When the source task is an image, the image
 * is the task: it leads, and the text extracted from it (which can carry chart labels and OCR
 * noise) stays available behind a disclosure.
 */
export function TaskPrompt({
  body,
  asset,
  page,
  label,
  priority,
  className,
  more = [],
}: {
  body: string;
  asset: string | null;
  page: number | null;
  label: string;
  priority?: boolean;
  className?: string;
  /** Further images of the same task, in order. */
  more?: { asset: string; page: number | null }[];
}) {
  if (!asset) return <PromptText text={body} className={className} />;
  return (
    <div className={className}>
      <Plate asset={asset} page={page} alt={`${label}: task and visual as printed in the source`} caption="The task as printed in the source. Select to enlarge." priority={priority} />
      {more.map((m, i) => (
        <Plate key={`${m.asset}:${m.page}`} asset={m.asset} page={m.page} alt={`${label}: visual ${i + 2} as printed in the source`} caption={`Visual ${i + 2} of this task.`} className="mt-4" />
      ))}
      <details className="mt-4 rounded-md border border-rule bg-surface">
        <summary className="disclose min-h-11 cursor-pointer px-4 text-sm font-bold">Task text extracted from the image</summary>
        <div className="border-t border-rule px-4 py-3">
          <p className="mb-2 text-xs text-ink-muted">Extracted automatically; it may include chart labels or recognition errors.</p>
          <PromptText text={body} />
        </div>
      </details>
    </div>
  );
}

export function PromptText({ text, className }: { text: string; className?: string }) {
  return <div className={cx("whitespace-pre-line font-serif text-[1.0625rem] leading-relaxed", className)}>{tidy(text)}</div>;
}

/** Source prompts keep PDF spacing; collapse runs of spaces and blank lines without changing words. */
export function tidy(text: string) {
  return text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function WritingWorkspace({ session }: { session: PracticeDetail }) {
  const prompt = session.content[0] as Productive;
  const router = useRouter();
  const client = useQueryClient();
  const draftPayload = session.submission?.payload;
  const initial = draftPayload?.kind === "written" ? (draftPayload.responses[0] ?? "") : "";
  const draft = useDraft<string>({
    session: session.id,
    initial,
    serverUpdated: session.submission?.updated ?? null,
    toSubmission: (text) => ({ kind: "written", responses: [text] }),
    enabled: true,
  });
  const mode: ExamMode = session.seconds ? "test" : "practice";
  const [tab, setTab] = useState<"task" | "essay">("essay");
  const [split, setSplit] = useState(45);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editorId = useId();
  const words = countWords(draft.value);
  const target = minimum(prompt.area);
  const backHref = `/writing/${session.selection[0].id}`;
  const minutes = suggestedMinutes(prompt.area);
  const task = /Task 1/.test(prompt.area) ? 1 : 2;

  async function submit() {
    setSubmitting(true);
    setError(null);
    try {
      await api(`practice/${session.id}/submit`, {
        method: "POST",
        body: { kind: "written", responses: [draft.value] },
      });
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
      setSubmitting(false);
    }
  }
  // Test conditions: the answer is handed in when the time ends, as in the test.
  const expire = useRef<() => void>(() => {});
  expire.current = () => {
    if (draft.value.trim()) void submit();
    else client.invalidateQueries({ queryKey: ["session", session.id] });
  };

  return (
    <ExamScreen label="Writing test screen">
      <ExamHeader
        context={prompt.area}
        detail="saved to your history"
        mode={mode}
        exitHref={backHref}
        clock={<ExamClock started={session.started} seconds={session.seconds ?? (minutes ? minutes * 60 : null)} mode={mode} onExpire={() => expire.current()} />}
      />
      <PartBanner part={`Part ${task}`}>
        You should spend about {minutes ?? (task === 1 ? 20 : 40)} minutes on this task. Write at least {target} words.
      </PartBanner>
      <div role="tablist" onKeyDown={tabKeys} aria-label="Writing workspace" className="flex shrink-0 border-b border-exam-rule bg-exam-surface lg:hidden">
        {(["task", "essay"] as const).map((t) => (
          <button
            key={t}
            data-tour={t === "task" ? "exam-tab-task" : "exam-tab-essay"}
            role="tab"
            type="button"
            aria-selected={tab === t} tabIndex={tab === t ? 0 : -1}
            aria-controls={`pane-${t}`}
            onClick={() => setTab(t)}
            className={cx("min-h-11 flex-1 border-b-2 text-sm font-bold", tab === t ? "border-exam-accent text-exam-ink" : "border-transparent text-exam-muted")}
          >
            {t === "task" ? "Task" : `Your answer · ${words} words`}
          </button>
        ))}
      </div>
      <div className="exam-content flex min-h-0 flex-1" style={{ "--split": `${split}%` } as React.CSSProperties}>
        <section
          id="pane-task"
          data-tour="exam-task"
          aria-label="Task"
          className={cx("relative min-h-0 w-full overflow-y-auto px-4 py-5 sm:px-6 lg:block lg:w-[var(--split)] lg:shrink-0 lg:px-8", tab === "task" ? "block" : "hidden")}
        >
          <TaskPrompt body={prompt.body} asset={prompt.asset} page={prompt.page} label={prompt.area} priority className="max-w-[70ch]" />
          {mode === "practice" ? <p className="mt-6 text-sm text-exam-muted">Practice mode: you can keep writing after the time passes.</p> : null}
        </section>
        <Divider value={split} onChange={setSplit} />
        <section id="pane-essay" aria-label="Your answer" className={cx("min-h-0 w-full flex-col px-4 py-4 sm:px-6 lg:flex lg:flex-1 lg:px-8 lg:py-5", tab === "essay" ? "flex" : "hidden")}>
          {draft.recovered ? (
            <div className="mb-3">
              <Notice tone="warn" title="Recovered unsaved writing">
                This device had newer text than the server. It has been restored and will be saved now.
              </Notice>
            </div>
          ) : null}
          <label htmlFor={editorId} className="sr-only">
            Your answer
          </label>
          <textarea
            id={editorId}
            data-tour="exam-essay"
            value={draft.value}
            onChange={(e) => draft.update(e.target.value)}
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="sentences"
            className="min-h-[50dvh] w-full flex-1 resize-none border border-exam-rule-strong bg-exam-surface px-3 py-3 text-[1rem] leading-[1.7] text-exam-ink outline-none focus-visible:border-exam-accent lg:min-h-0"
          />
          <p data-tour="exam-words" className="mt-2 text-sm tabular-nums text-exam-ink" aria-live="polite">
            Word count: <strong>{words}</strong>
            <span className="text-exam-muted">{words < target ? ` · ${target - words} below the ${target} minimum` : ` · minimum of ${target} reached`}</span>
          </p>
          <p className="mt-1 text-xs text-exam-muted">Spell checking is off, as in the computer-delivered test.</p>
        </section>
      </div>
      <footer data-tour-floor className="z-20 shrink-0 border-t border-exam-rule-strong bg-exam-bar pb-[env(safe-area-inset-bottom)]">
        <div className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-3 py-1.5">
          <span className="rounded-[3px] bg-exam-surface px-3 py-2 text-[0.8125rem] font-bold text-exam-ink shadow-[inset_0_0_0_1px_var(--exam-rule)]">
            Part {task} <span className="font-normal tabular-nums text-exam-muted">· {words} words</span>
          </span>
          <SaveStatus state={draft.state} savedAt={draft.savedAt} />
          <div className="ml-auto flex items-center gap-2">
            {error ? (
              <p role="alert" className="text-sm text-wrong">
                {error}
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => draft.flush()}
              disabled={draft.state === "saving"}
              className="hidden min-h-11 items-center rounded-[3px] border border-exam-rule-strong bg-exam-surface px-3 text-[0.875rem] font-bold text-exam-ink sm:inline-flex"
            >
              Save draft
            </button>
            <FinishButton onClick={() => setConfirming(true)} disabled={!draft.value.trim()}>
              Submit
            </FinishButton>
          </div>
        </div>
      </footer>
      <ConfirmDialog
        open={confirming}
        title="Submit this answer?"
        confirm="Submit answer"
        busy={submitting}
        onConfirm={submit}
        onClose={() => setConfirming(false)}
      >
        <p>
          You have written <strong className="text-ink">{words} words</strong>. After submitting you can no longer edit this answer. It will be
          saved to your history; IELTS Atlas does not score Writing.
        </p>
      </ConfirmDialog>
    </ExamScreen>
  );
}
