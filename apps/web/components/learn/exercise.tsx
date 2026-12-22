import { WorkbookExercise } from "../resources/workbook";
import type { Activity, Workbook } from "@atlas/contracts";
import { Mic, RotateCcw, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type SaveState, SaveStatus } from "@/components/practice/chrome";
import { Button, Input, Label, Select, Tag } from "@/components/ui";
import { ApiError, assetUrl, messageOf } from "@/lib/api";
import { draftKey, useWorkbookChange } from "@/lib/learn";
import { backup } from "@/lib/practice";
import { Feedback, Outcome } from "./shared";

function WorkbookPronunciationMic() {
  const [state, setState] = useState<"idle" | "unsupported" | "denied" | "recording" | "recorded">("idle");
  const [url, setUrl] = useState<string | null>(null);
  const [mobile, setMobile] = useState(false);
  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setMobile(
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
        (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)),
    );
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") setState("unsupported");
    return () => {
      for (const t of streamRef.current?.getTracks() ?? []) t.stop();
    };
  }, []);

  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      streamRef.current = stream;
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32_000 } : undefined);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        for (const t of stream.getTracks()) t.stop();
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        if (url) URL.revokeObjectURL(url);
        setUrl(URL.createObjectURL(blob));
        setState("recorded");
      };
      recRef.current = rec;
      rec.start(500);
      setState("recording");
    } catch {
      setState("denied");
    }
  }

  return (
    <div className="my-4 space-y-2 rounded-xl border border-rule bg-surface-raised p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-bold text-ink">Pronunciation recording &amp; playback</span>
        <Tag tone="plain">Guided self-review only</Tag>
      </div>
      <p className="text-xs text-ink-muted">
        Record locally to listen back and compare stress, rhythm and clarity. Speech-to-text is never treated as an authoritative pronunciation score.
      </p>
      {state === "unsupported" && (
        <p className="text-xs text-ink-muted">This browser cannot record audio. Practise aloud and write self-review notes below.</p>
      )}
      {state === "denied" && (
        <p className="text-xs text-ink-muted">Microphone permission was denied. Allow access or use written self-review notes.</p>
      )}
      {(state === "idle" || state === "denied") && (
        <Button type="button" size="sm" onClick={start}>
          <Mic aria-hidden className="size-4" /> Record aloud
        </Button>
      )}
      {mobile && state === "idle" && (
        <p className="max-w-prose text-xs text-ink-muted">
          Recording on phones and tablets is experimental: it has not yet been checked on a physical device. If it does not work, use a computer or write notes instead. Keep this page open while recording.
        </p>
      )}
      {state === "recording" && (
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold text-warn">Recording…</span>
          <Button type="button" size="sm" variant="primary" onClick={() => recRef.current?.stop()}>
            <Square aria-hidden className="size-4" /> Stop
          </Button>
        </div>
      )}
      {state === "recorded" && url && (
        <div className="space-y-2">
          {/* biome-ignore lint/a11y/useMediaCaption: learner's own local pronunciation practice playback */}
          <audio controls src={url} className="w-full" />
          <Button type="button" size="sm" variant="quiet" onClick={() => setState("idle")}>
            <RotateCcw aria-hidden className="size-4" /> Record again
          </Button>
        </div>
      )}
    </div>
  );
}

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
    <WorkbookExercise title={activity.title} instructions={activity.learn}>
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
        {(activity.skill === "pronunciation" || activity.kind === "speaking") && <WorkbookPronunciationMic />}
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
    </WorkbookExercise>
  );
}
