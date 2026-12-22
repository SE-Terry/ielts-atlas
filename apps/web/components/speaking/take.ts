"use client";
import type { Recording } from "@atlas/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { stopTracks, TYPES } from "@/components/ai/recorder";

/**
 * One recording for one part of an interview. It starts only when the learner presses the button,
 * pauses while the examiner speaks, stays in memory until it is saved, and is never sent anywhere
 * before that. Storage, limits and deletion are those of every Speaking recording.
 */
export type Take =
  | { kind: "idle" }
  | { kind: "asking" }
  | { kind: "blocked"; reason: string }
  | { kind: "recording" }
  | { kind: "paused" }
  | { kind: "taken"; blob: Blob; url: string; seconds: number; why: "stopped" | "limit" | "hidden" }
  | { kind: "saving"; blob: Blob; url: string; seconds: number }
  | { kind: "failed"; blob: Blob; url: string; seconds: number; reason: string };

export const canRecord = () => typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== "undefined";
const BLOCKED: Record<string, string> = {
  NotAllowedError: "Microphone access was blocked. Allow it in your browser's site settings, then try again.",
  NotFoundError: "No microphone was found on this device.",
};

export function useTake({ session, ordinal, maxSeconds, onSaved }: { session: string; ordinal: number; maxSeconds: number; onSaved: (r: Recording) => void }) {
  const [take, setTake] = useState<Take>({ kind: "idle" });
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const clock = useRef({ total: 0, since: 0 });
  const why = useRef<"stopped" | "limit" | "hidden">("stopped");
  const gone = useRef(false);
  const elapsed = useCallback(() => clock.current.total + (clock.current.since ? (Date.now() - clock.current.since) / 1000 : 0), []);

  const finish = useCallback((reason: "stopped" | "limit" | "hidden" = "stopped") => {
    if (!recorder.current || recorder.current.state === "inactive") return;
    why.current = reason;
    recorder.current.stop();
  }, []);

  useEffect(() => {
    if (!canRecord()) setTake({ kind: "blocked", reason: "This browser cannot record audio. You can still practise aloud, or use a current version of Chrome, Edge, Firefox or Safari." });
    gone.current = false;
    return () => {
      gone.current = true;
      if (recorder.current?.state !== "inactive") recorder.current?.stop();
      stopTracks(stream.current);
    };
  }, []);
  useEffect(() => {
    if (take.kind !== "recording") return;
    const t = setInterval(() => {
      setSeconds(elapsed());
      if (elapsed() >= maxSeconds) finish("limit");
    }, 250);
    return () => clearInterval(t);
  }, [take.kind, maxSeconds, elapsed, finish]);
  // Phones stop the microphone when the page is hidden, without an error. Keep what was said and say why.
  useEffect(() => {
    if (take.kind !== "recording" && take.kind !== "paused") return;
    const hidden = () => {
      if (document.visibilityState === "hidden") finish("hidden");
    };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, [take.kind, finish]);
  const unsaved = ["recording", "paused", "taken", "saving", "failed"].includes(take.kind);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  async function start() {
    setTake({ kind: "asking" });
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      setTake({ kind: "blocked", reason: (e instanceof DOMException && BLOCKED[e.name]) || "The microphone could not be started." });
      return;
    }
    if (gone.current) return stopTracks(stream.current);
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const r = new MediaRecorder(stream.current, mimeType ? { mimeType, audioBitsPerSecond: 32_000 } : undefined);
    const chunks: Blob[] = [];
    why.current = "stopped";
    r.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    r.onstop = () => {
      stopTracks(stream.current);
      if (gone.current) return;
      const total = Math.round(elapsed());
      clock.current = { total: 0, since: 0 };
      const blob = new Blob(chunks, { type: r.mimeType || "audio/webm" });
      setTake({ kind: "taken", blob, url: URL.createObjectURL(blob), seconds: total, why: why.current });
    };
    r.onerror = () => setTake({ kind: "blocked", reason: "Recording stopped unexpectedly. Try again." });
    recorder.current = r;
    clock.current = { total: 0, since: Date.now() };
    setSeconds(0);
    r.start(1000);
    setTake({ kind: "recording" });
  }
  function pause() {
    if (recorder.current?.state !== "recording") return;
    recorder.current.pause();
    clock.current = { total: elapsed(), since: 0 };
    setTake({ kind: "paused" });
  }
  function resume() {
    if (recorder.current?.state !== "paused") return;
    recorder.current.resume();
    clock.current.since = Date.now();
    setTake({ kind: "recording" });
  }
  function discard() {
    const r = recorder.current;
    if (r && r.state !== "inactive") {
      r.onstop = null; // what was said is thrown away; the microphone goes off now
      r.stop();
    }
    recorder.current = null;
    stopTracks(stream.current);
    clock.current = { total: 0, since: 0 };
    if ("url" in take) URL.revokeObjectURL(take.url);
    setSeconds(0);
    setTake({ kind: "idle" });
  }
  async function save() {
    if (take.kind !== "taken" && take.kind !== "failed") return;
    const { blob, url, seconds: length } = take;
    setTake({ kind: "saving", blob, url, seconds: length });
    try {
      const res = await fetch(`/api/v1/recordings?session=${session}&ordinal=${ordinal}`, { method: "POST", headers: { "content-type": blob.type || "application/octet-stream" }, body: blob });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error ?? `The recording could not be saved (${res.status}).`);
      URL.revokeObjectURL(url);
      setTake({ kind: "idle" });
      onSaved(data as Recording);
    } catch (e) {
      setTake({ kind: "failed", blob, url, seconds: length, reason: e instanceof TypeError ? "The study server could not be reached." : e instanceof Error ? e.message : "The recording could not be saved." });
    }
  }
  return { take, seconds, unsaved, start, pause, resume, finish: () => finish("stopped"), discard, save };
}
