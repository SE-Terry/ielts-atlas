"use client";
import type { PracticeDetail, Productive } from "@atlas/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { api, messageOf } from "@/lib/api";
import { countWords, suggestedMinutes } from "@/lib/practice";
import { useDraft } from "@/lib/use-draft";
import { Plate } from "@/components/plate";
import { Button, Notice, cx } from "@/components/ui";
import { ConfirmDialog, SaveStatus, StudyTimer, WorkspaceBar } from "./chrome";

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
}: {
  body: string;
  asset: string | null;
  page: number | null;
  label: string;
  priority?: boolean;
  className?: string;
}) {
  if (!asset) return <PromptText text={body} className={className} />;
  return (
    <div className={className}>
      <Plate asset={asset} page={page} alt={`${label}: task and visual as printed in the source`} caption="The task as printed in the source. Select to enlarge." priority={priority} />
      <details className="mt-4 rounded-md border border-rule bg-surface">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-bold">Task text extracted from the image</summary>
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
  const [tab, setTab] = useState<"task" | "essay">("essay");
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editorId = useId();
  const words = countWords(draft.value);
  const target = minimum(prompt.area);
  const backHref = `/writing/${session.selection[0].id}`;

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

  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <WorkspaceBar
        title={prompt.area}
        detail="Practice · saved to your history, not scored"
        exitHref={backHref}
        timer={<StudyTimer started={session.started} minutes={suggestedMinutes(prompt.area)} />}
      />
      <div className="border-b border-rule bg-surface lg:hidden">
        <div role="tablist" aria-label="Writing workspace" className="mx-auto flex max-w-3xl">
          {(["task", "essay"] as const).map((t) => (
            <button
              key={t}
              role="tab"
              type="button"
              aria-selected={tab === t}
              aria-controls={`pane-${t}`}
              onClick={() => setTab(t)}
              className={cx(
                "min-h-11 flex-1 border-b-2 text-sm font-bold",
                tab === t ? "border-primary text-ink" : "border-transparent text-ink-muted",
              )}
            >
              {t === "task" ? "Task" : `Your answer · ${words} words`}
            </button>
          ))}
        </div>
      </div>
      <div className="mx-auto grid w-full max-w-[1600px] flex-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <section
          id="pane-task"
          aria-label="Task"
          className={cx(
            "border-rule px-4 py-6 sm:px-6 lg:block lg:max-h-[calc(100dvh-7.5rem)] lg:overflow-y-auto lg:border-r lg:px-8",
            tab === "task" ? "block" : "hidden",
          )}
        >
          <TaskPrompt body={prompt.body} asset={prompt.asset} page={prompt.page} label={prompt.area} priority className="max-w-[62ch]" />
          <p className="mt-6 text-sm text-ink-muted">
            Write at least {target} words. Timing is a suggestion: you can keep writing after it passes.
          </p>
        </section>
        <section
          id="pane-essay"
          aria-label="Your answer"
          className={cx("flex flex-col px-4 py-4 sm:px-6 lg:flex lg:px-8 lg:py-6", tab === "essay" ? "flex" : "hidden")}
        >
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
            value={draft.value}
            onChange={(e) => draft.update(e.target.value)}
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="sentences"
            placeholder="Start writing your answer here."
            className="min-h-[50dvh] w-full flex-1 resize-none rounded-md border border-rule-strong/70 bg-surface px-4 py-4 font-sans text-[1.0625rem] leading-[1.75] text-ink outline-none transition-colors focus-visible:border-primary lg:min-h-0"
          />
          <p className="mt-2 text-xs text-ink-muted">Spell checking is off, as in the computer-delivered test.</p>
        </section>
      </div>
      <footer className="sticky bottom-0 z-10 border-t border-rule bg-surface pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex min-h-16 max-w-[1600px] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2 sm:px-6">
          <p className="text-sm tabular-nums" aria-live="polite">
            <span className="font-bold text-ink">{words}</span>{" "}
            <span className="text-ink-muted">
              words{words < target ? ` · ${target - words} below the ${target} minimum` : ` · minimum of ${target} reached`}
            </span>
          </p>
          <SaveStatus state={draft.state} savedAt={draft.savedAt} />
          <div className="ml-auto flex gap-2">
            {error ? (
              <p role="alert" className="self-center text-sm text-wrong">
                {error}
              </p>
            ) : null}
            <Button onClick={() => draft.flush()} disabled={draft.state === "saving"} className="hidden sm:inline-flex">
              Save draft
            </Button>
            <Button variant="primary" onClick={() => setConfirming(true)} disabled={!draft.value.trim()}>
              Submit
            </Button>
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
          You have written <strong className="text-ink">{words} words</strong>. After submitting you can no longer edit
          this answer. It will be saved to your history; IELTS Atlas does not score Writing.
        </p>
      </ConfirmDialog>
    </div>
  );
}
