"use client";
import type { ComponentProgress, RecordingClip } from "@atlas/contracts/exams";
import { Play, RotateCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { assetUrl } from "@/lib/api";
import { formatClock } from "@/lib/practice";
import { cx } from "@/components/ui";

type Heard = NonNullable<ComponentProgress["heard"]>;
type State = "idle" | "playing" | "buffering" | "interrupted" | "error" | "ended";

/**
 * The Listening recording under test conditions: straight through, once. No pause, seek or replay.
 * Several approved parts play one after another. The position is kept on this device and on the
 * server, so a reload or a dropped connection continues from there.
 */
export function ExamRecording({ clips, heard, volume, onHeard, onEnded }: { clips: RecordingClip[]; heard: Heard | undefined; volume: number; onHeard: (h: Heard, lazy: boolean) => void; onEnded: () => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [index, setIndex] = useState(Math.min(heard?.clip ?? 0, clips.length - 1));
  const [state, setState] = useState<State>(heard?.ended ? "ended" : "idle");
  const at = useRef(heard?.at ?? 0);
  const [time, setTime] = useState(at.current);
  const wanted = useRef(false);
  const retries = useRef(0);
  const reported = useRef(0);
  const clip = clips[index];
  const from = (clip.startMs ?? 0) / 1000;
  const length = clip.endMs !== null ? clip.endMs / 1000 - from : clip.seconds;

  useEffect(() => {
    if (audio.current) audio.current.volume = volume;
  }, [volume]);

  const play = useCallback(() => {
    const a = audio.current;
    if (!a) return;
    wanted.current = true;
    a.currentTime = from + at.current;
    a.play()
      .then(() => setState("playing"))
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setState(e instanceof DOMException && e.name === "NotAllowedError" ? "interrupted" : "error");
      });
  }, [from]);
  const reload = useCallback(() => {
    setState("buffering");
    wanted.current = true;
    audio.current?.load(); // continues from the kept position once the file can be read again
  }, []);

  function finish() {
    if (index < clips.length - 1) {
      at.current = 0;
      wanted.current = true;
      onHeard({ clip: index + 1, at: 0, ended: false }, false);
      setTime(0);
      setIndex(index + 1);
      return;
    }
    wanted.current = false;
    setState("ended");
    onHeard({ clip: index, at: at.current, ended: true }, false);
    onEnded();
  }

  const name = clips.length > 1 ? clip.label : "the recording";
  return (
    <section aria-label="Recording" className="flex flex-wrap items-center gap-x-4 gap-y-2" data-state={state}>
      {/* biome-ignore lint/a11y/useMediaCaption: the transcript is shown after the exam */}
      <audio
        ref={audio}
        src={assetUrl(clip.asset)}
        preload="auto"
        onLoadedMetadata={() => {
          if (audio.current) audio.current.volume = volume;
          if (wanted.current) play();
        }}
        onPlaying={() => {
          retries.current = 0;
          setState("playing");
        }}
        onWaiting={() => wanted.current && setState("buffering")}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime - from;
          if (!wanted.current || t < at.current) return;
          at.current = t;
          setTime(t);
          if (Math.abs(t - reported.current) >= 1) {
            reported.current = t;
            onHeard({ clip: index, at: Math.floor(t), ended: false }, true);
          }
          if (clip.endMs !== null && e.currentTarget.currentTime >= clip.endMs / 1000) {
            e.currentTarget.pause();
            finish();
          }
        }}
        onEnded={() => wanted.current && finish()}
        onError={() => {
          if (!wanted.current && retries.current === 0) return setState("error");
          setState("error");
          if (retries.current < 3) {
            retries.current += 1;
            setTimeout(reload, 2000 * retries.current);
          }
        }}
        onPause={(e) => {
          // Test conditions have no pause. If the device paused it (a call, a headset button), carry on.
          const a = e.currentTarget;
          if (!wanted.current || a.ended || a.error || (clip.endMs !== null && a.currentTime >= clip.endMs / 1000)) return;
          a.play().catch(() => setState("interrupted"));
        }}
      />
      {state === "idle" || state === "interrupted" ? (
        <button type="button" onClick={play} className="inline-flex min-h-11 items-center gap-2 rounded-[3px] bg-exam-accent px-4 text-sm font-bold text-exam-on-accent">
          <Play aria-hidden className="size-4" />
          {time > 0 || index > 0 ? "Continue the recording" : "Start the recording"}
        </button>
      ) : null}
      {state === "error" ? (
        <button type="button" onClick={reload} className="inline-flex min-h-11 items-center gap-2 rounded-[3px] bg-exam-accent px-4 text-sm font-bold text-exam-on-accent">
          <RotateCw aria-hidden className="size-4" />
          Load the recording again
        </button>
      ) : null}
      <p role={state === "error" ? "alert" : "status"} className={cx("min-w-0 flex-1 text-sm", state === "error" ? "text-wrong" : "text-exam-ink")}>
        {state === "idle"
          ? time > 0 || index > 0
            ? "The recording continues from where it stopped. It does not go back."
            : "The recording plays once, without pausing or replaying. Check your volume, then start."
          : state === "error"
            ? "The recording could not be loaded. Your place and your answers are kept; it continues from the same point."
            : state === "interrupted"
              ? "Your device stopped the recording. Continue from the same point."
              : state === "ended"
                ? "The recording has finished. Use the time left to check your answers."
                : state === "buffering"
                  ? "Waiting for the recording…"
                  : `Playing ${name}`}
      </p>
      {state === "playing" || state === "buffering" ? (
        <span className="flex items-center gap-2 text-xs tabular-nums text-exam-muted" aria-hidden>
          <span className="block h-1 w-28 bg-exam-rule">
            <span className="block h-full origin-left bg-exam-accent" style={{ transform: `scaleX(${length ? Math.min(1, time / length) : 0})` }} />
          </span>
          {formatClock(time)}
          {length ? ` / ${formatClock(length)}` : ""}
        </span>
      ) : null}
    </section>
  );
}
