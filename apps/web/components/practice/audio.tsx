"use client";
import { Pause, Play, RotateCcw, RotateCw, Volume2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { assetUrl } from "@/lib/api";
import { formatClock } from "@/lib/practice";
import { cx } from "@/components/ui";

const speeds = [0.75, 1, 1.25];

/**
 * Audio for Listening practice. The browser streams the file through the
 * authenticated, same-origin asset route with byte ranges, so seeking works
 * on localhost and over the tailnet alike. The example of the walkthrough names a file of the app instead of an asset.
 */
export function AudioPlayer({ asset, label, compact, volume = 1 }: { asset: string; label: string; compact?: boolean; volume?: number }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const rangeId = useId();

  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    const on = (name: string, fn: () => void) => {
      a.addEventListener(name, fn);
      return () => a.removeEventListener(name, fn);
    };
    const offs = [
      on("loadedmetadata", () => {
        setDuration(a.duration);
        setState("ready");
      }),
      on("timeupdate", () => setTime(a.currentTime)),
      on("play", () => setPlaying(true)),
      on("pause", () => setPlaying(false)),
      on("ended", () => setPlaying(false)),
      on("error", () => setState("error")),
    ];
    if (a.readyState >= 1) {
      setDuration(a.duration);
      setState("ready");
    }
    return () => {
      for (const off of offs) off();
    };
  }, []);

  useEffect(() => {
    if (audio.current) audio.current.volume = volume;
  }, [volume]);

  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) a.play().catch(() => setState("error"));
    else a.pause();
  };
  const seek = (to: number) => {
    const a = audio.current;
    if (!a) return;
    a.currentTime = Math.min(Math.max(0, to), duration || a.duration || 0);
    setTime(a.currentTime);
  };
  const changeSpeed = () => {
    const next = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
    setSpeed(next);
    if (audio.current) audio.current.playbackRate = next;
  };

  return (
    <section
      aria-label={`Audio: ${label}`}
      className="rounded-md border border-rule-strong/60 bg-surface p-3"
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement && e.target.type === "range") return;
        if (e.key === "k") {
          e.preventDefault();
          toggle();
        }
        if (e.key === "j") seek(time - 5);
        if (e.key === "l") seek(time + 5);
      }}
    >
      {/* biome-ignore lint/a11y/useMediaCaption: the transcript is offered after submission */}
      <audio ref={audio} src={asset.startsWith("/") ? asset : assetUrl(asset)} preload="metadata" />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={toggle}
          disabled={state !== "ready"}
          aria-label={playing ? "Pause" : "Play"}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary hover:bg-primary-hover disabled:opacity-50"
        >
          {playing ? <Pause aria-hidden className="size-5" /> : <Play aria-hidden className="ml-0.5 size-5" />}
        </button>
        <button
          type="button"
          onClick={() => seek(time - 5)}
          disabled={state !== "ready"}
          aria-label="Back 5 seconds"
          className="inline-flex size-10 items-center justify-center rounded-md pointer-coarse:size-11 text-ink-muted hover:bg-surface-sunk hover:text-ink disabled:opacity-50"
        >
          <RotateCcw aria-hidden className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => seek(time + 5)}
          disabled={state !== "ready"}
          aria-label="Forward 5 seconds"
          className="inline-flex size-10 items-center justify-center rounded-md pointer-coarse:size-11 text-ink-muted hover:bg-surface-sunk hover:text-ink disabled:opacity-50"
        >
          <RotateCw aria-hidden className="size-4" />
        </button>
        <div className="flex min-w-0 grow basis-48 items-center gap-2">
          <label htmlFor={rangeId} className="sr-only">
            Position in {label}
          </label>
          <input
            id={rangeId}
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={time}
            disabled={state !== "ready"}
            onChange={(e) => seek(Number(e.target.value))}
            aria-valuetext={`${formatClock(time)} of ${formatClock(duration)}`}
            className="slider w-full min-w-0"
          />
          <span className="shrink-0 text-xs tabular-nums text-ink-muted">
            {formatClock(time)} / {state === "ready" ? formatClock(duration) : "–:––"}
          </span>
        </div>
        {!compact ? (
          <button
            type="button"
            onClick={changeSpeed}
            aria-label={`Playback speed ${speed} times. Change speed`}
            className="inline-flex min-h-10 min-w-12 items-center justify-center rounded-md border border-rule-strong/60 px-2 text-xs font-bold tabular-nums text-ink hover:border-primary"
          >
            {speed}×
          </button>
        ) : null}
      </div>
      <p className={cx("mt-2 flex items-center gap-1.5 text-xs", state === "error" ? "text-wrong" : "text-ink-muted", state !== "error" && state !== "loading" && "max-sm:hidden")}>
        <Volume2 aria-hidden className="size-3.5 shrink-0" />
        {state === "error"
          ? "The recording could not be loaded. It may be missing from the server's storage."
          : state === "loading"
            ? "Loading the recording…"
            : <span>You can replay and seek freely.<span className="pointer-coarse:hidden"> Keyboard: K play or pause, J back 5 s, L forward 5 s.</span></span>}
      </p>
    </section>
  );
}

/**
 * Test conditions: the recording plays once, straight through, with no pause or seeking, as in
 * the Listening test. Browsers need one tap before audio may play, so the learner starts it.
 * Progress is kept on this device: a reload resumes where it was and never offers a replay.
 */
export function OnceAudio({ session, asset, label, volume = 1 }: { session: string; asset: string; label: string; volume?: number }) {
  const audio = useRef<HTMLAudioElement>(null);
  const key = `atlas-heard:${session}:${asset}`;
  const [state, setState] = useState<"idle" | "playing" | "ended" | "error">("idle");
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { at: number; ended: boolean } | null;
      if (saved?.ended) setState("ended");
      else if (saved?.at) setTime(saved.at);
    } catch {}
  }, [key]);
  useEffect(() => {
    if (audio.current) audio.current.volume = volume;
  }, [volume]);
  const save = (at: number, ended: boolean) => {
    try {
      localStorage.setItem(key, JSON.stringify({ at, ended }));
    } catch {}
  };
  const start = () => {
    const a = audio.current;
    if (!a) return;
    if (time) a.currentTime = time;
    a.play()
      .then(() => setState("playing"))
      .catch(() => setState("error"));
  };
  return (
    <section aria-label={`Audio: ${label}`} className="flex flex-wrap items-center gap-3">
      {/* biome-ignore lint/a11y/useMediaCaption: the transcript is offered after submission */}
      <audio
        ref={audio}
        src={assetUrl(asset)}
        preload="metadata"
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setTime(t);
          if (Math.round(t) % 3 === 0) save(t, false);
        }}
        onEnded={() => {
          setState("ended");
          save(0, true);
        }}
        onError={() => setState("error")}
        onPause={(e) => {
          // No pausing under test conditions: resume if the browser paused for any reason but the end.
          if (state === "playing" && !e.currentTarget.ended) void e.currentTarget.play().catch(() => undefined);
        }}
      />
      {state === "idle" ? (
        <button type="button" onClick={start} className="inline-flex min-h-11 items-center gap-2 rounded-[3px] bg-exam-accent px-4 text-sm font-bold text-exam-on-accent">
          <Play aria-hidden className="size-4" />
          {time ? "Continue the recording" : "Play the recording"}
        </button>
      ) : null}
      <p role="status" className={cx("text-sm", state === "error" ? "text-wrong" : "text-exam-ink")}>
        {state === "idle"
          ? "Under test conditions the recording plays once, without pausing or replaying."
          : state === "playing"
            ? `Playing ${label} · ${formatClock(time)}${duration ? ` of ${formatClock(duration)}` : ""}`
            : state === "ended"
              ? "The recording has finished. Under test conditions it plays once."
              : "The recording could not be loaded. It may be missing from the server's storage."}
      </p>
    </section>
  );
}
