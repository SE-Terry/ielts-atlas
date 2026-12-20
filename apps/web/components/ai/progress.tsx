"use client";
import type { AssessmentDetail } from "@atlas/contracts";
import { Check, CircleDashed, Clock, LoaderCircle, MinusCircle, TriangleAlert } from "lucide-react";
import { cx } from "@/components/ui";
import { isOpenAssessment } from "@/lib/queries";

type StepState = "done" | "active" | "waiting" | "retrying" | "failed" | "skipped";

const PROVIDER_NAMES: Record<string, string> = { gemini: "Google Gemini", local: "Local Qwen" };

/** The stages of an assessment, built only from what the server recorded. No simulated percentages. */
function steps(a: AssessmentDetail) {
  const run = (role: string) => a.runs.find((r) => r.role === role);
  const has = (stage: string, status?: string) => a.events.some((e) => e.stage === stage && (!status || e.status === status));
  const runState = (role: string): StepState => {
    const r = run(role);
    if (!r) return "waiting";
    if (r.status === "completed") return "done";
    if (r.status === "running") return "active";
    if (r.status === "retry_scheduled") return "retrying";
    if (r.status === "pending") return "waiting";
    if (r.status === "unavailable" || r.status === "skipped" || r.status === "cancelled") return "skipped";
    return "failed";
  };
  const reviewDetail = (role: string) => {
    const r = run(role);
    const last = [...a.events].reverse().find((e) => e.stage === role);
    if (!r) return null;
    if (r.status === "retry_scheduled" || r.status === "unavailable" || r.status === "failed" || r.status === "skipped") return last?.detail ?? null;
    if (r.status === "running") {
      // Only stages the server observed: a local model load, then generation.
      const stage = last && ["starting_model", "generating"].includes(last.status) ? last.detail : null;
      const base = stage ?? "In progress";
      return r.attempts > 1 ? `${base} (attempt ${r.attempts})` : base;
    }
    if (r.status === "pending") return "Waiting for its turn";
    return null;
  };
  const finished = ["completed", "completed_with_uncertainty", "partially_completed"].includes(a.status);
  const speaking = a.skill === "speaking";
  const list: { key: string; label: string; state: StepState; detail?: string | null }[] = [
    { key: "saved", label: speaking ? "Recording saved" : "Response saved", state: "done" },
    {
      key: "preparing",
      label: "Preparing assessment context",
      state: has("preparing", "completed") ? "done" : a.status === "queued" ? "waiting" : "active",
      detail: a.status === "queued" ? "Queued" : null,
    },
  ];
  // Speaking: local speech recognition runs alongside the Gemini review; the local review waits for it.
  if (run("transcribe:stt"))
    list.push({
      key: "transcribe",
      label: "Transcribing speech",
      state: runState("transcribe:stt"),
      detail: run("transcribe:stt")?.status === "running" ? "Local speech recognition" : reviewDetail("transcribe:stt"),
    });
  for (const p of ["gemini", "local"]) {
    if (!run(`review:${p}`) && a.mode !== "dual" && ((a.mode === "local") === (p === "gemini"))) continue;
    const label = speaking ? (p === "gemini" ? "Google Gemini review (listens to the recording)" : "Local Qwen review (reads the transcript)") : `${PROVIDER_NAMES[p]} independent review`;
    const waitingForTranscript = speaking && p === "local" && run(`review:${p}`)?.status === "pending" && run("transcribe:stt") && runState("transcribe:stt") !== "done";
    list.push({ key: p, label, state: runState(`review:${p}`), detail: waitingForTranscript ? "Waits for the transcript" : reviewDetail(`review:${p}`) });
  }
  if (run("cross:gemini") || run("cross:local"))
    list.push({
      key: "cross",
      label: "Cross-review of the disagreements",
      state: ["cross:gemini", "cross:local"].every((r) => runState(r) === "done") ? "done" : ["cross:gemini", "cross:local"].some((r) => runState(r) === "active") ? "active" : "waiting",
      detail: a.events.find((e) => e.stage === "cross_review" && e.status === "started")?.detail ?? null,
    });
  list.push({
    key: "consolidate",
    label: speaking ? (a.mode === "dual" ? "Comparing results and consolidating feedback" : "Consolidating feedback") : "Consolidating the results",
    state: runState("consolidate") === "waiting" && !run("consolidate") ? "waiting" : runState("consolidate"),
    detail: reviewDetail("consolidate"),
  });
  list.push({ key: "ready", label: "Assessment ready", state: finished ? "done" : a.status === "failed" ? "failed" : "waiting" });
  return list;
}

const ICON: Record<StepState, { icon: typeof Check; label: string; tone: string }> = {
  done: { icon: Check, label: "Done", tone: "text-correct" },
  active: { icon: LoaderCircle, label: "In progress", tone: "text-primary-ink" },
  waiting: { icon: CircleDashed, label: "Waiting", tone: "text-ink-muted" },
  retrying: { icon: Clock, label: "Retrying", tone: "text-warn" },
  failed: { icon: TriangleAlert, label: "Could not finish", tone: "text-wrong" },
  skipped: { icon: MinusCircle, label: "Not available", tone: "text-ink-muted" },
};

export function AssessmentProgress({ assessment }: { assessment: AssessmentDetail }) {
  const list = steps(assessment);
  const [min, max] = assessment.expectedMinutes;
  const started = Date.parse(assessment.created);
  const minutes = Math.floor((Date.now() - started) / 60_000);
  const dual = assessment.mode === "dual";
  const speaking = assessment.skill === "speaking";
  const overdue = minutes > max;
  const current = list.find((s) => s.state === "active" || s.state === "retrying") ?? list.find((s) => s.state === "waiting");
  // A failed job keeps the stage list (what finished, what did not) but not the "still working" copy.
  const waiting = isOpenAssessment(assessment.status);
  return (
    <section aria-labelledby="progress-title" className="space-y-6">
      {waiting ? (
      <div className="rounded-2xl border border-rule bg-surface-raised shadow-1 px-5 py-4">
        <h2 id="progress-title" className="font-bold text-ink">
          {speaking ? "Your recording has been saved successfully." : "Your response has been submitted successfully."}
        </h2>
        <p className="mt-2 max-w-prose text-ink">
          {speaking
            ? dual
              ? "Your response will be transcribed and independently reviewed by two AI models."
              : assessment.mode === "local"
                ? "Your response will be transcribed and reviewed by the local AI model on this server. Your recording is not sent to Google."
                : "Your response will be reviewed by Google Gemini, which listens to the recording."
            : dual
              ? "Two independent AI reviewers will evaluate your answer using IELTS assessment criteria."
              : "The local AI reviewer will evaluate your answer using IELTS assessment criteria."}
        </p>
        <p className="mt-2 max-w-prose text-ink">
          Estimated assessment time: {min}–{max} minutes.
        </p>
        <p className="mt-2 max-w-prose text-ink-muted">
          {speaking
            ? "Longer recordings, queued assessments or additional review may require more time."
            : "Assessments may take longer when the local AI model is starting, other assessments are queued, or additional review is required."}
        </p>
        <p className="mt-2 max-w-prose text-ink-muted">
          {speaking
            ? "You can continue studying or safely close this page. We will notify you when your assessment is ready."
            : "You can continue studying or close this page. Your results will be available when you return."}
        </p>
        {overdue ? (
          <p className="mt-3 rounded-md bg-warn-tint px-3 py-2 text-sm text-ink">
            This is taking longer than {max} minutes. It is still being processed{current ? `: ${current.label.toLowerCase()}${current.detail ? ` (${current.detail})` : ""}` : ""}. Your answer is saved.
          </p>
        ) : null}
      </div>
      ) : (
        <h2 id="progress-title" className="sr-only">Assessment stages</h2>
      )}
      <ol className="space-y-1" aria-label="Assessment stages">
        {list.map((s) => {
          const { icon: Icon, label, tone } = ICON[s.state];
          return (
            <li key={s.key} className="flex items-start gap-3 py-1.5">
              <Icon aria-hidden className={cx("mt-0.5 size-5 shrink-0", tone, s.state === "active" && "motion-safe:animate-spin")} />
              <div className="min-w-0">
                <p className={cx("text-sm", s.state === "waiting" ? "text-ink-muted" : "font-bold text-ink")}>
                  {s.label}
                  <span className="sr-only">: {label}</span>
                </p>
                {s.detail ? <p className="text-xs text-ink-muted">{s.detail}</p> : null}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {waiting && current ? `Assessment in progress: ${current.label}.` : ""}
      </p>
    </section>
  );
}
