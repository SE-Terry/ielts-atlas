"use client";
import type { Recording } from "@atlas/contracts";
import { Mic, Square, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatClock } from "@/lib/practice";
import { Button, cx } from "@/components/ui";

type State =
  | { kind: "idle" }
  | { kind: "unsupported"; reason: string }
  | { kind: "asking" }
  | { kind: "denied"; reason: string }
  | { kind: "recording"; started: number }
  | { kind: "recorded"; blob: Blob; url: string; seconds: number; interrupted?: boolean }
  | { kind: "uploading"; blob: Blob; url: string; seconds: number }
  | { kind: "failed"; blob: Blob; url: string; seconds: number; reason: string }
  | { kind: "saved"; recording: Recording };

export const stopTracks = (s: MediaStream | null) => {
  for (const t of s?.getTracks() ?? []) t.stop();
};

export const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

/**
 * Records an answer in the browser and uploads it to private storage. Nothing leaves the
 * device until the learner chooses "Save recording". The recording is kept in memory until
 * the upload succeeds, so a failed upload can be retried without recording again.
 */
export function Recorder({
  session,
  ordinal,
  maxSeconds,
  saved,
  onSaved,
  onDeleted,
  once,
}: {
  session: string;
  ordinal: number;
  maxSeconds: number;
  saved?: Recording | null;
  onSaved: (r: Recording) => void;
  onDeleted: () => void;
  /** Exam conditions: one take. It is saved when it stops and cannot be recorded again. */
  once?: boolean;
}) {
  const [state, setState] = useState<State>(saved ? { kind: "saved", recording: saved } : { kind: "idle" });
  const [now, setNow] = useState(Date.now());
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    // Phones and tablets (iPadOS reports a desktop Safari user agent, so touch points decide).
    setMobile(/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)));
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined")
      setState({ kind: "unsupported", reason: "This browser cannot record audio. Use written notes instead, or try a current version of Chrome, Edge, Firefox or Safari." });
  }, []);
  useEffect(() => {
    if (state.kind !== "recording") return;
    const t = setInterval(() => {
      setNow(Date.now());
      if ((Date.now() - state.started) / 1000 >= maxSeconds) recorder.current?.stop();
    }, 250);
    return () => clearInterval(t);
  }, [state, maxSeconds]);
  useEffect(() => () => stopTracks(stream.current), []);
  // Phones stop the microphone when the page goes to the background (iOS Safari does this
  // without an error). Stop cleanly instead, keep what was recorded, and say why.
  const interrupted = useRef(false);
  useEffect(() => {
    if (state.kind !== "recording") return;
    const hidden = () => {
      if (document.visibilityState === "hidden" && recorder.current?.state === "recording") {
        interrupted.current = true;
        recorder.current.stop();
      }
    };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, [state.kind]);
  // Leaving or reloading the page would lose an unsaved recording: ask first.
  const unsaved = state.kind === "recording" || state.kind === "recorded" || state.kind === "uploading" || state.kind === "failed";
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  async function start() {
    setState({ kind: "asking" });
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      setState({
        kind: "denied",
        reason:
          name === "NotAllowedError"
            ? "Microphone access was blocked. Allow it in your browser's site settings, then try again."
            : name === "NotFoundError"
              ? "No microphone was found on this device."
              : "The microphone could not be started.",
      });
      return;
    }
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const r = new MediaRecorder(stream.current, mimeType ? { mimeType, audioBitsPerSecond: 32_000 } : undefined);
    chunks.current = [];
    interrupted.current = false;
    const started = Date.now();
    r.ondataavailable = (e) => {
      if (e.data.size) chunks.current.push(e.data);
    };
    r.onstop = () => {
      stopTracks(stream.current);
      const blob = new Blob(chunks.current, { type: r.mimeType || "audio/webm" });
      setState({ kind: "recorded", blob, url: URL.createObjectURL(blob), seconds: Math.round((Date.now() - started) / 1000), interrupted: interrupted.current });
    };
    r.onerror = () => setState({ kind: "denied", reason: "Recording stopped unexpectedly. Try again." });
    recorder.current = r;
    r.start(1000);
    setState({ kind: "recording", started });
  }

  // One take: hand the recording in as soon as it stops. A failed upload waits for the learner.
  const uploadRef = useRef<() => void>(() => {});
  uploadRef.current = () => void upload();
  useEffect(() => {
    if (once && state.kind === "recorded") uploadRef.current();
  }, [once, state.kind]);

  async function upload() {
    if (state.kind !== "recorded" && state.kind !== "failed") return;
    const { blob, url, seconds } = state;
    setState({ kind: "uploading", blob, url, seconds });
    try {
      const res = await fetch(`/api/v1/recordings?session=${session}&ordinal=${ordinal}`, {
        method: "POST",
        headers: { "content-type": blob.type || "application/octet-stream" },
        body: blob,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error ?? `Upload failed (${res.status})`);
      URL.revokeObjectURL(url);
      setState({ kind: "saved", recording: data as Recording });
      onSaved(data as Recording);
    } catch (e) {
      setState({ kind: "failed", blob, url, seconds, reason: e instanceof Error ? e.message : "Upload failed" });
    }
  }

  async function remove() {
    if (state.kind !== "saved") return;
    const res = await fetch(`/api/v1/recordings/${state.recording.id}`, { method: "DELETE" });
    if (res.ok) {
      setState({ kind: "idle" });
      onDeleted();
    }
  }

  const discard = () => {
    if ("url" in state) URL.revokeObjectURL(state.url);
    setState({ kind: "idle" });
  };

  return (
    <div className="rounded-xl border border-rule bg-surface px-4 py-3">
      {/* One status message per state change, instead of a live region around every control. */}
      <p role="status" aria-atomic="true" className="sr-only">
        {{
          idle: "",
          unsupported: "",
          asking: "Waiting for microphone permission.",
          denied: "",
          recording: "Recording started.",
          recorded:
            state.kind === "recorded" && state.interrupted
              ? "Recording stopped because the page was hidden. Listen back, then save or record again."
              : "Recording stopped. Listen back, then save or record again.",
          uploading: "Saving the recording.",
          failed: "",
          saved: "Recording saved.",
        }[state.kind]}
      </p>
      {state.kind === "unsupported" || state.kind === "denied" ? (
        <p className="text-sm text-ink-muted">{state.reason}</p>
      ) : null}
      {state.kind === "idle" || state.kind === "denied" ? (
        <Button onClick={start}>
          <Mic aria-hidden className="size-4" /> Record your answer
        </Button>
      ) : null}
      {mobile && state.kind === "idle" ? (
        <p className="max-w-prose text-xs text-ink-muted">
          Recording on phones and tablets is experimental: it has not yet been checked on a physical device. If it does not work, use a computer
          or write notes instead. Keep this page open while recording.
        </p>
      ) : null}
      {state.kind === "asking" ? <p className="text-sm">Waiting for microphone permission…</p> : null}
      {state.kind === "recording" ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 font-bold text-warn">
            <span aria-hidden className="size-2.5 rounded-full bg-speaking-ink motion-safe:animate-pulse" />
            Recording
          </span>
          <span role="timer" className="tabular-nums">
            {formatClock(Math.floor((now - state.started) / 1000))} / {formatClock(maxSeconds)}
          </span>
          <Button variant="primary" onClick={() => recorder.current?.stop()}>
            <Square aria-hidden className="size-4" /> Stop
          </Button>
        </div>
      ) : null}
      {state.kind === "recorded" || state.kind === "uploading" || state.kind === "failed" ? (
        <div className="space-y-3">
          {/* biome-ignore lint/a11y/useMediaCaption: the learner's own recording, before any transcript exists */}
          <audio controls src={state.url} className="w-full" />
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" busy={state.kind === "uploading"} onClick={upload}>
              <Upload aria-hidden className="size-4" /> {state.kind === "failed" ? "Try saving again" : "Save recording"}
            </Button>
            {once ? null : (
              <Button variant="quiet" disabled={state.kind === "uploading"} onClick={discard}>
                Record again
              </Button>
            )}
          </div>
          {state.kind === "failed" ? (
            <p role="alert" className="text-sm text-wrong">
              {state.reason} Your recording is still here; nothing was lost.
            </p>
          ) : (
            <p className="text-xs text-ink-muted">
              {state.kind === "recorded" && state.interrupted ? "Recording stopped when you left the page; what you said so far is kept. " : ""}
              {once ? "Your answer is being saved." : "Listen back first. Nothing is uploaded until you save."}
            </p>
          )}
        </div>
      ) : null}
      {state.kind === "saved" ? (
        <div className={cx("flex flex-wrap items-center gap-3")}>
          {/* biome-ignore lint/a11y/useMediaCaption: the learner's own recording */}
          <audio controls src={`/api/v1/recordings/${state.recording.id}`} className="min-w-0 flex-1" />
          <span className="text-sm text-correct">Saved · {formatClock(Math.round(state.recording.duration))}</span>
          {once ? null : (
            <Button variant="quiet" size="sm" onClick={remove} aria-label="Delete this recording">
              <Trash2 aria-hidden className="size-4" />
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}
