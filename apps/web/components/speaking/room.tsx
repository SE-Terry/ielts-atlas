"use client";
import type { Interview, InterviewMove, InterviewPart } from "@atlas/contracts";
import { ArrowRight, ChevronLeft, Mic, Pause, Play, RotateCcw, Square, Volume2, VolumeX } from "lucide-react";
import Link from "next/link";
import { type RefObject, useEffect, useId, useRef, useState } from "react";
import { said, useInterview, useMoveInterview } from "@/lib/companion";
import { formatClock } from "@/lib/practice";
import { type ExaminerVoice, useExaminerVoice } from "@/lib/speech";
import { SpeakingAssessmentRequest } from "@/components/ai/request";
import { AskTutor } from "@/components/companion/ask";
import { Disclosure } from "@/components/companion/disclosure";
import { ConfirmDialog } from "@/components/practice/chrome";
import { Button, Failure, LinkButton, Notice, SectionTitle, Skeleton, cx } from "@/components/ui";
import { cueLines, lineOf, OPENING, PART_HOW, PART_NAME, START_TALKING } from "./script";
import { ExaminerSeal } from "./seal";
import { canRecord, useTake } from "./take";

const MODE = { guided: "Guided practice", interview: "Mock interview" } as const;

export function InterviewRoom({ id }: { id: string }) {
  const q = useInterview(id);
  const voice = useExaminerVoice();
  const move = useMoveInterview(id);
  const moved = useRef(false);
  if (q.isPending) return <div className="mx-auto max-w-3xl px-4 py-16"><Skeleton className="h-72" /></div>;
  // A refetch that failed is not a reason to take a running recording off the page.
  if (q.error && !q.data)
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <Failure title="This interview cannot be opened" message={said(q.error)} retry={() => q.refetch()} />
        <LinkButton href="/speaking/examiner" className="mt-4">
          Back to the examiner
        </LinkButton>
      </main>
    );
  const i = q.data as Interview;
  if (i.phase === "done") return <Finished interview={i} />;
  const part = i.parts.find((p) => p.part === i.part) ?? i.parts[0];
  return <Sitting key={`${i.id}-${part.part}`} interview={i} part={part} voice={voice} move={move} moved={moved} refetch={() => q.refetch()} />;
}

/* ------------------------------------------------------------- the interview */

const coverButton = "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-3 text-sm font-bold text-on-cover hover:bg-white/10";

function Sitting({ interview: i, part, voice, move, moved, refetch }: { interview: Interview; part: InterviewPart; voice: ExaminerVoice; move: ReturnType<typeof useMoveInterview>; /** The learner moved on from another part, so this one takes the focus. */ moved: RefObject<boolean>; refetch: () => Promise<unknown> }) {
  const guided = i.mode === "guided";
  const [ending, setEnding] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [followup, setFollowup] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (moved.current) heading.current?.focus();
    moved.current = false;
  }, [moved]);
  const revision = useRef(i.revision);
  revision.current = i.revision;
  const recorder = useTake({
    session: i.practice,
    ordinal: part.ordinal,
    maxSeconds: part.seconds,
    // A mock interview goes on by itself once the recording is safe; guided practice does the same after "Save".
    onSaved: () => void go("finish_part").catch(() => refetch()),
  });
  const { take } = recorder;
  const saved = Boolean(part.recording);
  const lastQuestion = i.phase === "speak" || i.question >= part.questions.length - 1;
  const line = followup ?? lineOf(i, part);

  async function go(action: InterviewMove["action"]) {
    const next = await move.mutateAsync({ action, revision: revision.current });
    revision.current = next.revision;
    setFollowup(null);
    if (next.part !== part.part) moved.current = true;
    else requestAnimationFrame(() => heading.current?.focus());
    return next;
  }
  const quietly = (p: Promise<unknown>) => void p.catch(() => {});
  const partOf = (n: Interview) => n.parts.find((p) => p.part === n.part) ?? part;

  const begin = () =>
    quietly(
      go("begin").then((n) => voice.say(n.phase === "prepare" ? cueLines(partOf(n).cue).join(". ") : lineOf(n, partOf(n)))),
    );
  const nextQuestion = () => {
    const wasRecording = take.kind === "recording";
    recorder.pause();
    quietly(
      go("next").then(async (n) => {
        await voice.say(lineOf(n, partOf(n)));
        // The learner started this recording; in a mock interview it goes on after the question. Guided practice leaves time to think.
        if (wasRecording && !guided) recorder.resume();
      }),
    );
  };
  const ready = () => quietly(go("ready").then(() => voice.say(START_TALKING)));
  const askFollowup = (text: string) => {
    recorder.pause();
    setFollowup(text);
    void voice.say(text);
  };
  // One take in a mock interview: save it as soon as it stops. A failed upload waits for the learner.
  const save = useRef(recorder.save);
  save.current = recorder.save;
  useEffect(() => {
    if (!guided && take.kind === "taken" && take.why !== "hidden") void save.current();
  }, [guided, take]);

  const intro = i.phase === "intro";
  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <header className="cover">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-2 py-2 sm:px-4">
          {recorder.unsaved ? (
            <button type="button" onClick={() => setLeaving(true)} className={coverButton}>
              <ChevronLeft aria-hidden className="size-4" /> Leave
            </button>
          ) : (
            <Link href="/speaking/examiner" className={coverButton}>
              <ChevronLeft aria-hidden className="size-4" /> Leave
            </Link>
          )}
          <p className="order-last min-w-0 basis-full truncate px-3 pb-1 text-sm text-on-cover-muted sm:order-none sm:flex-1 sm:basis-0 sm:p-0">
            <span className="font-bold text-on-cover">{i.topic}</span> · {MODE[i.mode]}
          </p>
          <ol aria-label="Parts of the interview" data-tour="room-parts" className="ml-auto flex gap-1 text-sm">
            {i.parts.map((p) => (
              <li key={p.part} aria-current={p.part === i.part ? "step" : undefined} className={cx("rounded-md px-2.5 py-1 font-bold tabular-nums", p.part === i.part ? "bg-passport-speaking-label text-cover" : p.part < i.part ? "text-on-cover" : "text-on-cover-muted")}>
                Part {p.part}
                {p.recording ? <span className="font-normal"> recorded</span> : null}
              </li>
            ))}
          </ol>
          {voice.available ? (
            <button type="button" onClick={voice.toggle} aria-pressed={voice.on} className={coverButton}>
              {voice.on ? <Volume2 aria-hidden className="size-4" /> : <VolumeX aria-hidden className="size-4" />} Voice {voice.on ? "on" : "off"}
            </button>
          ) : null}
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        <section aria-label="The examiner" data-tour="room-question" className="cover">
          <div className="mx-auto grid grid-cols-1 max-w-6xl items-center gap-x-10 gap-y-5 px-4 pt-6 pb-10 sm:px-6 sm:pt-10 sm:pb-14 md:grid-cols-[auto_minmax(0,1fr)]">
            <ExaminerSeal state={voice.state} className="size-24 sm:size-32 lg:size-40" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-passport-speaking-label tabular-nums">
                {intro ? PART_NAME[part.part] : i.phase === "ask" ? (followup ? "Follow-up question" : `Question ${i.question + 1} of ${part.questions.length}`) : i.phase === "prepare" ? "Prepare your talk" : "Your talk"}
              </p>
              <h1 ref={heading} tabIndex={-1} className="mt-2 max-w-[36ch] font-serif text-[1.625rem] leading-snug text-on-cover outline-none sm:text-[2rem]">
                {line}
              </h1>
              {i.phase === "prepare" || i.phase === "speak" ? (
                <ul className="mt-4 max-w-prose space-y-1 text-[1.0625rem] text-on-cover">
                  {cueLines(part.cue).slice(1).map((l) => (
                    <li key={l} className={cx(/^[-•*]/.test(l) && "ml-1 list-inside list-disc")}>
                      {l.replace(/^[-•*]\s*/, "")}
                    </li>
                  ))}
                </ul>
              ) : null}
              <VoiceControls voice={voice} text={intro ? OPENING[part.part] : i.phase === "prepare" || i.phase === "speak" ? cueLines(part.cue).join(". ") : line} blocked={take.kind === "recording"} />
            </div>
          </div>
        </section>

        <div className="mx-auto grid grid-cols-1 w-full max-w-6xl items-start gap-x-12 gap-y-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <section aria-label="Your answer" data-tour="room-answer" className="space-y-4">
            {move.error ? (
              <p role="alert" className="text-sm text-wrong">
                {said(move.error)}
              </p>
            ) : null}
            {intro ? (
              <div className="space-y-4">
                <p className="max-w-prose text-ink">{PART_HOW[part.part]}</p>
                <Button variant="primary" busy={move.isPending} onClick={begin}>
                  Begin Part {part.part}
                </Button>
                {part.part === 1 ? <p className="max-w-prose text-sm text-ink-muted">The microphone stays off until you press “Start recording”. {voice.available ? "Questions are read out by your device and shown on the screen." : "Your browser has no English voice of its own, so questions are shown as text only."}</p> : null}
              </div>
            ) : i.phase === "prepare" ? (
              <Preparation left={i.prepareLeft ?? 0} revision={i.revision} busy={move.isPending} onReady={ready} />
            ) : (
              <Controls recorder={recorder} max={part.seconds} saved={saved} guided={guided} talk={i.phase === "speak"} last={lastQuestion} busy={move.isPending} speaking={voice.state !== "idle" && voice.state !== "none"} part={part.part} onNext={nextQuestion} onContinue={() => quietly(go("finish_part"))} onSkip={() => quietly(go("skip_part"))} onAgain={() => { recorder.discard(); if (i.phase === "ask") quietly(go("restart_part")); }} />
            )}
          </section>
          <div className="space-y-8">
            {i.phase === "prepare" || i.phase === "speak" ? <Notes id={i.id} /> : null}
            {part.coaching ? <Coaching part={part} question={i.phase === "ask" ? i.question : null} onFollowup={i.phase === "ask" && take.kind !== "taken" ? askFollowup : undefined} /> : null}
          </div>
        </div>
        <div className="mx-auto w-full max-w-6xl px-4 pb-8 sm:px-6">
          <Button variant="quiet" size="sm" onClick={() => setEnding(true)}>
            End the interview here
          </Button>
        </div>
      </main>
      <ConfirmDialog open={ending} title="End this interview?" confirm="End interview" cancel="Keep going" busy={move.isPending} onConfirm={() => { voice.stop(); recorder.pause(); move.mutate("end", { onSuccess: () => recorder.discard() }); }} onClose={() => setEnding(false)}>
        <p>Parts you have saved are kept and can get feedback. A recording you have not saved is lost.</p>
        {move.error ? <p role="alert" className="mt-3 text-sm text-wrong">{said(move.error)}</p> : null}
      </ConfirmDialog>
      <ConfirmDialog open={leaving} title="Leave without saving?" confirm="Leave" cancel="Stay" onConfirm={() => { recorder.discard(); window.location.assign("/speaking/examiner"); }} onClose={() => setLeaving(false)}>
        <p>The recording of this part has not been saved and would be lost. The interview keeps its place.</p>
      </ConfirmDialog>
    </div>
  );
}

function VoiceControls({ voice, text, blocked }: { voice: ExaminerVoice; text: string; blocked: boolean }) {
  if (!voice.available) return null;
  const active = voice.state === "speaking" || voice.state === "paused";
  return (
    <div className="mt-4 -ml-3 flex flex-wrap items-center gap-1">
      {active ? (
        <>
          <button type="button" onClick={voice.state === "speaking" ? voice.pause : voice.resume} className={coverButton}>
            {voice.state === "speaking" ? <Pause aria-hidden className="size-4" /> : <Play aria-hidden className="size-4" />} {voice.state === "speaking" ? "Pause voice" : "Continue voice"}
          </button>
          <button type="button" onClick={voice.stop} className={coverButton}>
            <Square aria-hidden className="size-3.5" /> Stop voice
          </button>
        </>
      ) : (
        <button type="button" disabled={blocked} title={blocked ? "Not while you are recording" : undefined} onClick={() => void voice.say(text, true)} className={cx(coverButton, "disabled:cursor-not-allowed disabled:opacity-50")}>
          <Volume2 aria-hidden className="size-4" /> Hear it again
        </button>
      )}
      <p role="status" className="px-2 text-sm text-on-cover-muted">
        {voice.state === "speaking" ? "The examiner is speaking" : voice.state === "paused" ? "Voice paused" : ""}
      </p>
    </div>
  );
}

function Preparation({ left, revision, busy, onReady }: { left: number; revision: number; busy: boolean; onReady: () => void }) {
  const [ends] = useState(() => Date.now() + left * 1000);
  const [now, setNow] = useState(() => Date.now());
  const done = useRef(false);
  const go = useRef(onReady);
  go.current = onReady;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new revision is a new minute
  useEffect(() => {
    done.current = false;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= ends && !done.current) {
        done.current = true;
        clearInterval(t);
        go.current();
      }
    }, 250);
    return () => clearInterval(t);
  }, [ends, revision]);
  const s = Math.max(0, Math.ceil((ends - now) / 1000));
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-extrabold tracking-tight text-ink">Time to prepare</h2>
      <p role="timer" aria-label={`${s} seconds left to prepare`} className="text-5xl font-extrabold tracking-tight tabular-nums text-ink">
        {formatClock(s)}
      </p>
      <p className="max-w-prose text-sm text-ink-muted">Make a few notes. When the minute is over you can start your talk; nothing is recorded until you press the button.</p>
      <Button busy={busy} onClick={onReady}>
        I am ready now <ArrowRight aria-hidden className="size-4" />
      </Button>
    </div>
  );
}

function Controls({ recorder, max, saved, guided, talk, last, busy, speaking, part, onNext, onContinue, onSkip, onAgain }: {
  recorder: ReturnType<typeof useTake>;
  max: number;
  saved: boolean;
  guided: boolean;
  talk: boolean;
  last: boolean;
  busy: boolean;
  speaking: boolean;
  part: number;
  onNext: () => void;
  onContinue: () => void;
  onSkip: () => void;
  onAgain: () => void;
}) {
  const { take, seconds } = recorder;
  const next = part < 3 ? `Go to Part ${part + 1}` : "Finish the interview";
  if (saved)
    return (
      <div className="space-y-3">
        <p className="font-bold text-correct">The recording of Part {part} is saved.</p>
        <Button variant="primary" busy={busy} onClick={onContinue}>
          {next} <ArrowRight aria-hidden className="size-4" />
        </Button>
      </div>
    );
  const nextButton = (
    <Button variant={take.kind === "recording" ? "primary" : "secondary"} busy={busy} disabled={speaking} onClick={onNext}>
      Next question <ArrowRight aria-hidden className="size-4" />
    </Button>
  );
  const announce = { idle: "", asking: "Waiting for microphone permission.", blocked: "", recording: "Recording.", paused: "Recording paused.", taken: "Recording stopped.", saving: "Saving the recording.", failed: "" }[take.kind];
  return (
    <div className="space-y-4">
      <p role="status" className="sr-only">
        {announce}
      </p>
      {take.kind === "idle" || take.kind === "asking" || take.kind === "blocked" ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {take.kind !== "blocked" || canRecord() ? (
              <Button variant="primary" busy={take.kind === "asking"} disabled={speaking} onClick={recorder.start} className="min-h-14 px-6 text-base">
                <Mic aria-hidden className="size-5" /> {take.kind === "asking" ? "Waiting for permission" : "Start recording"}
              </Button>
            ) : null}
            {!last ? nextButton : null}
            {last ? (
              <Button variant="quiet" busy={busy} onClick={onSkip}>
                Go on without a recording
              </Button>
            ) : null}
          </div>
          {take.kind === "blocked" ? (
            <p role="alert" className="max-w-prose text-sm text-wrong">
              {take.reason}
            </p>
          ) : (
            <p className="max-w-prose text-sm text-ink-muted">
              {talk ? `Up to ${formatClock(max)}.` : `Up to ${formatClock(max)} for the whole part. It pauses while a question is read out${guided ? ", and you continue when you are ready" : " and then goes on"}.`} Without a recording this part cannot get feedback.
            </p>
          )}
        </>
      ) : take.kind === "recording" || take.kind === "paused" ? (
        <>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <p className={cx("inline-flex items-center gap-2 text-lg font-extrabold", take.kind === "recording" ? "text-speaking-ink" : "text-ink-muted")}>
              <span aria-hidden className={cx("size-3 rounded-full", take.kind === "recording" ? "bg-speaking motion-safe:animate-pulse" : "border-2 border-current")} />
              {take.kind === "recording" ? "Recording" : speaking ? "Paused while the examiner speaks" : "Paused"}
            </p>
            <p role="timer" className="text-lg font-bold tabular-nums text-ink">
              {formatClock(Math.floor(seconds))} <span className="font-normal text-ink-muted">of {formatClock(max)}</span>
            </p>
          </div>
          {talk ? <p className="text-sm text-ink-muted">{seconds < 60 ? "Aim for at least one minute." : "You have passed one minute. You can go on to two, or stop when you have finished."}</p> : null}
          <div className="flex flex-wrap gap-2">
            {take.kind === "paused" ? (
              <Button variant="primary" disabled={speaking || busy} onClick={recorder.resume}>
                <Mic aria-hidden className="size-4" /> Continue recording
              </Button>
            ) : null}
            {last ? (
              <Button variant={take.kind === "recording" ? "primary" : "secondary"} onClick={recorder.finish}>
                <Square aria-hidden className="size-4" /> {talk ? "Finish my talk" : `Finish Part ${part}`}
              </Button>
            ) : (
              nextButton
            )}
            {take.kind === "recording" ? (
              <Button variant="quiet" onClick={recorder.pause}>
                <Pause aria-hidden className="size-4" /> Pause
              </Button>
            ) : null}
          </div>
        </>
      ) : (
        <div className="space-y-3">
          {take.kind === "taken" && take.why !== "stopped" ? <p className="text-sm text-ink">{take.why === "limit" ? "The time for this part is over, so the recording stopped." : "Recording stopped because this page was hidden. What you said until then is kept."}</p> : null}
          {/* biome-ignore lint/a11y/useMediaCaption: the learner's own recording, before any transcript exists */}
          <audio controls src={take.url} className="w-full max-w-xl" />
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" busy={take.kind === "saving" || busy} onClick={recorder.save}>
              {take.kind === "failed" ? "Try saving again" : "Save and go on"}
            </Button>
            {guided || (take.kind === "taken" && take.why === "hidden") ? (
              <Button disabled={take.kind === "saving" || busy} onClick={onAgain}>
                <RotateCcw aria-hidden className="size-4" /> Record this part again
              </Button>
            ) : null}
          </div>
          {take.kind === "failed" ? (
            <p role="alert" className="max-w-prose text-sm text-wrong">
              {take.reason} Your recording is still here; nothing is lost.
            </p>
          ) : (
            <p className="text-sm text-ink-muted">{guided ? "Listen back first if you like. Nothing is stored until you save." : take.kind === "taken" && take.why === "hidden" ? "It is not saved yet. Save it, or record this part again." : "Your answer is being saved."}</p>
          )}
        </div>
      )}
    </div>
  );
}

function Coaching({ part, question, onFollowup }: { part: InterviewPart; question: number | null; onFollowup?: (text: string) => void }) {
  const c = part.coaching;
  if (!c) return null;
  const followup = question === null ? null : c.followups[question];
  return (
    <section aria-label="Help for this part" data-tour="room-help" className="rounded-2xl border border-textbook-ink/30 bg-textbook-tint px-5 py-4 text-sm text-ink">
      <h2 className="text-base font-extrabold tracking-tight">Help for Part {part.part}</h2>
      <p className="mt-1">{c.aim}</p>
      <Disclosure summary="Tips and useful phrases" className="mt-1" ink="text-textbook-ink">
        <ul className="list-disc space-y-1 pl-5">
          {c.tips.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <ul className="mt-3 space-y-1 font-serif text-[1.0625rem]">
          {c.phrases.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </Disclosure>
      {c.modules.map((m) => (
        <Disclosure key={m.id} summary={m.title} className="border-t border-textbook-ink/20" ink="text-textbook-ink">
          <p>{m.guidance}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {m.practise.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <p className="mt-2 text-ink-muted">{m.caution}</p>
        </Disclosure>
      ))}
      {followup && onFollowup ? (
        <Button size="sm" className="mt-2" onClick={() => onFollowup(followup)}>
          Ask me a follow-up question
        </Button>
      ) : null}
      <p className="mt-3 text-xs text-ink-muted">Written by Atlas as a study aid. Nothing listens while you speak, so follow-up questions do not depend on what you said.{c.limit ? ` ${c.limit}` : ""}</p>
    </section>
  );
}

function Notes({ id }: { id: string }) {
  const key = `atlas-interview-notes-${id}`;
  const field = useId();
  const [text, setText] = useState("");
  useEffect(() => {
    try {
      setText(sessionStorage.getItem(key) ?? "");
    } catch {}
  }, [key]);
  return (
    <div>
      <label htmlFor={field} className="text-sm font-bold text-ink">
        Notes
      </label>
      <textarea
        id={field}
        value={text}
        rows={6}
        onChange={(e) => {
          setText(e.target.value);
          try {
            sessionStorage.setItem(key, e.target.value);
          } catch {}
        }}
        className="mt-1.5 w-full resize-y rounded-lg border border-rule-strong bg-surface-raised px-3.5 py-2.5 font-serif text-[1.0625rem] leading-relaxed text-ink focus-visible:border-primary"
      />
      <p className="mt-1 text-xs text-ink-muted">Notes stay in this browser tab. They are not saved or marked.</p>
    </div>
  );
}

/* ------------------------------------------------------------- afterwards */

function Finished({ interview: i }: { interview: Interview }) {
  const recorded = i.parts.filter((p) => p.recording);
  const open = recorded.filter((p) => !p.assessment);
  const [chosen, setChosen] = useState<number | null>(null);
  const part = open.find((p) => p.ordinal === chosen) ?? open[0];
  const group = useId();
  return (
    <main className="min-h-dvh bg-paper">
      <div className="cover">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-6 px-4 py-10 sm:px-6">
          <ExaminerSeal state="idle" className="size-20" />
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-on-cover">Interview finished</h1>
            <p className="mt-1 text-on-cover-muted">
              {i.topic} · {MODE[i.mode]}
            </p>
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-4xl space-y-10 px-4 py-8 sm:px-6">
        {recorded.length ? (
          <section aria-labelledby="your-recordings">
            <SectionTitle id="your-recordings">Your recordings</SectionTitle>
            <ul className="divide-y divide-rule">
              {i.parts.map((p) => (
                <li key={p.part} className="grid grid-cols-1 items-center gap-x-6 gap-y-2 py-4 sm:grid-cols-[11rem_minmax(0,1fr)_auto]">
                  <p className="font-bold text-ink">{PART_NAME[p.part]}</p>
                  {p.recording ? (
                    // biome-ignore lint/a11y/useMediaCaption: the learner's own recording
                    <audio controls preload="none" src={`/api/v1/recordings/${p.recording.id}`} className="w-full" aria-label={`Recording of Part ${p.part}`} />
                  ) : (
                    <p className="text-sm text-ink-muted">No recording, so no feedback for this part.</p>
                  )}
                  {p.assessment ? (
                    <LinkButton size="sm" href={`/assessments/${p.assessment.id}`}>
                      {/^(completed|partially)/.test(p.assessment.status) ? "Read the feedback" : "See its progress"}
                    </LinkButton>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <Notice title="Nothing was recorded">This interview is not counted as practice. Record at least one part to get feedback.</Notice>
        )}
        {part ? (
          <section aria-labelledby="feedback" className="space-y-4">
            <SectionTitle id="feedback">Get feedback</SectionTitle>
            <p className="max-w-prose text-sm text-ink-muted">Practice itself gives no band. Feedback is asked for one part at a time and runs in the background. A transcript alone cannot show pronunciation, so any estimate says what it is based on.</p>
            {open.length > 1 ? (
              <fieldset className="flex flex-wrap gap-2">
                <legend className="mb-2 text-sm font-bold text-ink">Which part?</legend>
                {open.map((p) => (
                  <label key={p.ordinal} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-rule-strong/60 bg-surface-raised px-4 text-sm font-bold has-checked:border-primary has-checked:bg-primary-tint has-focus-visible:outline-2 has-focus-visible:outline-focus">
                    <input type="radio" name={group} checked={part.ordinal === p.ordinal} onChange={() => setChosen(p.ordinal)} className="accent-primary" />
                    Part {p.part}
                  </label>
                ))}
              </fieldset>
            ) : null}
            <SpeakingAssessmentRequest key={part.ordinal} session={i.practice} ordinal={part.ordinal} />
          </section>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <LinkButton href="/speaking/examiner" variant={part ? "secondary" : "primary"}>
            Another interview
          </LinkButton>
          <AskTutor about={{ type: "interview", id: i.id }} label="Ask the tutor how to improve" />
          {recorded.length ? (
            <LinkButton variant="quiet" href={`/practice/${i.practice}`}>
              Open it in your history
            </LinkButton>
          ) : null}
        </div>
      </div>
    </main>
  );
}
