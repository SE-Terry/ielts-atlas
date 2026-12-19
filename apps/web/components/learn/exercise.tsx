import type { Activity, Workbook } from "@atlas/contracts";
import { useEffect, useRef, useState } from "react";
import { type SaveState, SaveStatus } from "@/components/practice/chrome";
import { Button, Input, Label, Select } from "@/components/ui";
import { ApiError, assetUrl, messageOf } from "@/lib/api";
import { draftKey, useWorkbookChange } from "@/lib/learn";
import { backup } from "@/lib/practice";
import { Feedback, Outcome } from "./shared";

function Answer({
  activity,
  value,
  update,
}: {
  activity: Activity;
  value: string[];
  update: (next: string[]) => void;
}) {
  const choices = activity.options;
  if (choices && ["ordering", "matching"].includes(activity.kind))
    return (
      <fieldset className="space-y-2">
        <legend className="font-bold">{activity.kind === "ordering" ? "Your order" : "Your matches"}</legend>
        {choices.map((key, i) => (
          <div className="flex min-w-0 items-center gap-3" key={key}>
            <label htmlFor={`choice-${i}`} className="font-bold">
              {i + 1}
            </label>
            <Select
              id={`choice-${i}`}
              className="min-w-0"
              required
              value={value[i] ?? ""}
              onChange={(e) => update(choices.map((_, j) => (j === i ? e.target.value : (value[j] ?? ""))))}
            >
              <option value="">Choose an answer</option>
              {choices.map((choice) => (
                <option value={choice} key={choice} disabled={value.includes(choice) && value[i] !== choice}>
                  {choice}
                </option>
              ))}
            </Select>
          </div>
        ))}
      </fieldset>
    );
  const multiple = activity.kind === "multiple";
  if (choices)
    return (
      <fieldset className="space-y-2">
        <legend className="font-bold">{multiple ? "Select all that apply" : "Choose one answer"}</legend>
        {choices.map((choice) => (
          <label
            key={choice}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-rule px-3 py-2 has-checked:border-primary has-checked:bg-primary-tint hover:bg-surface-sunk"
          >
            <input
              className="size-5 shrink-0 accent-primary"
              type={multiple ? "checkbox" : "radio"}
              name="answer"
              value={choice}
              checked={value.includes(choice)}
              onChange={(e) =>
                update(
                  !multiple
                    ? [choice]
                    : e.target.checked
                      ? [...value, choice]
                      : value.filter((v) => v !== choice),
                )
              }
            />
            {choice}
          </label>
        ))}
      </fieldset>
    );
  const long = ["writing", "speaking", "reflection"].includes(activity.kind);
  const props = { id: "answer", value: value[0] ?? "", required: true, maxLength: 12000 };
  return (
    <div>
      <Label htmlFor="answer">{activity.kind === "speaking" ? "Speaking notes" : "Your answer"}</Label>
      {long ? (
        <textarea
          {...props}
          className="w-full rounded-md border border-rule-strong bg-surface p-3"
          rows={6}
          onChange={(e) => update([e.target.value])}
        />
      ) : (
        <Input {...props} autoComplete="off" onChange={(e) => update([e.target.value])} />
      )}
    </div>
  );
}

export function Exercise({
  activity,
  session,
  onSubmitting,
}: {
  activity: Activity;
  session: Workbook;
  onSubmitting: (value: boolean) => void;
}) {
  const attempts = session.attempts.filter((a) => a.activity === activity.id);
  const latest = attempts.at(-1);
  const draft = session.drafts[activity.id];
  const [value, setValue] = useState<string[]>(draft ?? []);
  const [editing, setEditing] = useState<boolean>(!latest || !!draft);
  const [status, setStatus] = useState<SaveState>(draft ? "saved" : "idle");
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const key = draftKey(session, activity.id);
  // Refetch on focus may bring in a newer submission or draft from another device.
  const lastServer = useRef({ draft, latest });
  useEffect(() => {
    const previous = lastServer.current;
    lastServer.current = { draft, latest };
    if (previous.draft === draft && previous.latest === latest) return;
    if (status !== "idle" && status !== "saved") return;
    setValue(draft ?? []);
    setEditing(!latest || !!draft);
    setStatus(draft ? "saved" : "idle");
  }, [draft, latest, status]);

  const { mutateAsync: write } = useWorkbookChange(session.id);
  const submit = useWorkbookChange(session.id);
  const feedback = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const self = ["writing", "speaking", "reflection"].includes(activity.kind);

  useEffect(() => {
    const local = backup.read<string[]>(key);
    if (local && Array.isArray(local.value) && local.value.every((item) => typeof item === "string")) {
      setValue(local.value);
      setEditing(true);
      setStatus("dirty");
    }
  }, [key]);

  useEffect(() => {
    if (status !== "dirty" && status !== "error" && status !== "offline") return;
    const save = async () => {
      setStatus("saving");
      try {
        await write({ action: "update", activity: activity.id, response: value });
        if (JSON.stringify(backup.read(key)?.value) === JSON.stringify(value)) backup.clear(key);
        setStatus((s) => (s === "saving" ? "saved" : s));
        setSavedAt(Date.now());
      } catch (e) {
        setStatus((s) => (s === "saving" ? (e instanceof ApiError && e.offline ? "offline" : "error") : s));
      }
    };
    const timer = setTimeout(save, status === "dirty" ? 600 : 8000);
    return () => clearTimeout(timer);
  }, [status, value, write, key, activity.id]);

  function update(next: string[]) {
    backup.write(key, next);
    setValue(next);
    setStatus("dirty");
  }
  return (
    <article className="min-w-0 rounded-md border border-rule bg-surface p-4 sm:p-6 [overflow-wrap:anywhere]">
      <h2 className="font-serif text-xl font-semibold">{activity.title}</h2>
      <p className="mt-3 leading-7">{activity.learn}</p>
      <p className="mt-3 rounded-sm bg-surface-sunk p-3">
        <strong>Example</strong> · {activity.example}
      </p>
      <div className="mt-5 border-t border-rule pt-5">
        <p className="whitespace-pre-line font-serif text-[1.0625rem] leading-8">{activity.prompt}</p>
        {activity.audio && (
          <>
            {/* biome-ignore lint/a11y/useMediaCaption: the listening transcript is revealed with the submitted answer */}
            <audio
              aria-label={activity.title}
              controls
              preload="metadata"
              className="mt-4 w-full"
              src={assetUrl(activity.audio)}
            />
          </>
        )}
        <details className="my-3">
          <summary className="cursor-pointer py-2 font-bold text-primary-ink">Hint</summary>
          <p>{activity.hint}</p>
        </details>
      </div>
      {editing ? (
        <form
          ref={form}
          onSubmit={(e) => {
            e.preventDefault();
            if (submit.isPending || !value.length || value.some((v) => !v.trim())) return;
            setStatus("idle");
            onSubmitting(true);
            submit.mutate(
              { action: "submit", activity: activity.id, response: value },
              {
                onSettled: () => onSubmitting(false),
                onSuccess: () => {
                  backup.clear(key);
                  setValue([]);
                  setEditing(false);
                  requestAnimationFrame(() => feedback.current?.focus());
                },
                onError: () => setStatus("dirty"),
              },
            );
          }}
        >
          <fieldset disabled={submit.isPending}>
            <Answer activity={activity} value={value} update={update} />
            {self && (
              <p className="mt-2 text-sm text-ink-muted">
                Compare your response with the feedback after submitting. This activity has no score.
              </p>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <Button
                type="submit"
                variant="primary"
                busy={submit.isPending}
                disabled={!value.length || value.some((v) => !v.trim())}
              >
                {self ? "Submit for self-review" : "Check answer"}
              </Button>
              <SaveStatus state={status} savedAt={savedAt} />
            </div>
          </fieldset>
          {submit.error && (
            <p role="alert" className="mt-2 text-wrong">
              {messageOf(submit.error)}
            </p>
          )}
        </form>
      ) : latest ? (
        <div ref={feedback} tabIndex={-1} className="space-y-3 rounded-sm bg-surface-sunk p-4">
          <h3 className="flex items-center gap-2 font-bold">
            Feedback <Outcome attempt={latest} />
          </h3>
          <p className="text-sm text-ink-muted">Attempt {attempts.length}</p>
          <Feedback attempt={latest} />
          <Button
            onClick={() => {
              setEditing(true);
              requestAnimationFrame(() =>
                form.current?.querySelector<HTMLElement>("input, textarea, select")?.focus(),
              );
            }}
          >
            Try again
          </Button>
        </div>
      ) : null}
    </article>
  );
}
