"use client";
import { Check, X } from "lucide-react";
import { useId, useState } from "react";
import { Button, cx } from "@/components/ui";
import type { WorkbookItem } from "./types";

/**
 * One Workbook exercise. The parent checks answers (on the server) and passes results back in;
 * this component never holds an answer key before the learner presses Check.
 */
export function WorkbookExercise({
  title,
  instructions,
  items,
  onCheck,
  busy,
}: {
  title: string;
  instructions: string;
  items: WorkbookItem[];
  onCheck?: (answers: Record<string, string>) => void;
  busy?: boolean;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const id = useId();
  const checked = items.some((i) => i.result);
  const score = items.filter((i) => i.result?.correct).length;
  return (
    <section aria-labelledby={`${id}-t`} className="overflow-hidden rounded-2xl border border-rule bg-surface shadow-1">
      <header className="border-b border-rule bg-textbook-tint/60 px-5 py-4">
        <p className="text-xs font-extrabold tracking-[0.12em] text-textbook-ink uppercase">Workbook</p>
        <h3 id={`${id}-t`} className="mt-1 text-lg font-extrabold tracking-tight">
          {title}
        </h3>
        <p className="mt-1 text-sm text-ink-muted">{instructions}</p>
      </header>
      <ol className="divide-y divide-rule">
        {items.map((it) => (
          <li key={it.id} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 gap-y-2 px-5 py-4">
            <span className="grid size-8 place-items-center rounded-md border border-rule-strong text-sm font-bold tabular-nums">{it.number}</span>
            <div className="min-w-0">
              <label htmlFor={`${id}-${it.id}`} className="block">
                {it.prompt}
              </label>
              {it.kind === "choice" && it.options ? (
                <select
                  id={`${id}-${it.id}`}
                  value={answers[it.id] ?? ""}
                  disabled={checked}
                  onChange={(e) => setAnswers((a) => ({ ...a, [it.id]: e.target.value }))}
                  className="mt-2 min-h-11 w-full max-w-xs rounded-lg border border-rule-strong bg-surface-raised px-3"
                >
                  <option value="">Choose…</option>
                  {it.options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              ) : (
                <input
                  id={`${id}-${it.id}`}
                  value={answers[it.id] ?? ""}
                  disabled={checked}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => setAnswers((a) => ({ ...a, [it.id]: e.target.value }))}
                  className="mt-2 min-h-11 w-full max-w-xs rounded-lg border border-rule-strong bg-surface-raised px-3"
                />
              )}
              {it.result ? (
                <p className={cx("mt-2 flex items-start gap-1.5 text-sm", it.result.correct ? "text-correct" : "text-wrong")}>
                  {it.result.correct ? <Check aria-hidden className="mt-0.5 size-4" /> : <X aria-hidden className="mt-0.5 size-4" />}
                  <span>
                    <strong>{it.result.correct ? "Correct" : "Not quite"}</strong>
                    {it.result.correct ? null : <> · answer: {it.result.answer}</>}
                    {it.result.explanation ? <span className="block text-ink-muted">{it.result.explanation}</span> : null}
                  </span>
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-rule px-5 py-3">
        <p className="text-sm text-ink-muted" aria-live="polite">
          {checked ? (
            <>
              <strong className="text-ink tabular-nums">{score}</strong> of {items.length} correct
            </>
          ) : (
            `${Object.values(answers).filter(Boolean).length} of ${items.length} answered`
          )}
        </p>
        {!checked && onCheck ? (
          <Button variant="primary" busy={busy} onClick={() => onCheck(answers)}>
            Check answers
          </Button>
        ) : null}
      </footer>
    </section>
  );
}
