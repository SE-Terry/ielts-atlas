"use client";
import type { AIPreferences } from "@atlas/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { messageOf } from "@/lib/api";
import { useAIPreferences, useSaveAIPreferences, useSaveAudioConsent, useStartAssessment } from "@/lib/queries";
import { geminiBack } from "@/lib/gemini";
import { Button, Notice } from "@/components/ui";

/** While Gemini rests: when it is back, and that the AI on this server goes ahead. */
function GeminiRests({ pause, work }: { pause: NonNullable<AIPreferences["geminiPause"]>; work: string }) {
  return (
    <div className="mt-4">
      <Notice>
        {geminiBack(pause)} Qwen, the AI on this server, reviews your {work} now. Once Gemini is back you can add its review: open the report and
        press &ldquo;Retry unfinished reviews&rdquo;.
      </Notice>
    </div>
  );
}

/** What a learner agrees to before their work is sent to Google (shown here and in Settings). */
export function CloudDisclosure() {
  return (
    <div className="space-y-2 text-sm text-ink">
      <p>
        With two reviewers, your answer is reviewed by a local AI model on this server <strong>and</strong> by Google Gemini. For Gemini, we
        send: your answer, the question, and official IELTS criteria with public reference material. For Academic Task 1 we also send the
        task&apos;s picture (its chart, map or diagram), if Atlas drew it or it is one of a few official samples.
      </p>
      <p>We never send your name, email address, password, or private study material.</p>
      <p className="text-ink-muted">
        Google&apos;s paid API terms say prompts and responses are not used to train its products, but Google may keep them for a limited
        time to detect abuse. This is not fully local processing. You can switch back to the local reviewer at any time in Settings.
      </p>
    </div>
  );
}

/** The part of the notice about the tutor. Agreeing to send Writing answers under the earlier notice did not cover it. */
export function TutorDisclosure() {
  return (
    <p className="text-sm text-ink">
      Ordinary tutor questions can also be answered by Google Gemini, usually within seconds. We send your question, the earlier part of that conversation, the
      reference passages, and what you ask about, for example a practice result, a report or your study plan. Questions about textbooks and other private material stay on this
      server, whatever you choose. Without your agreement the AI on this server answers everything, which usually takes 3 to 15 minutes.
    </p>
  );
}

export function AssessmentRequest({ session, ordinal = 0 }: { session: string; ordinal?: number }) {
  const prefs = useAIPreferences();
  const save = useSaveAIPreferences();
  const start = useStartAssessment();
  const router = useRouter();
  const [agree, setAgree] = useState(false);
  // The button stays enabled: pressing it without the box ticked says what is missing, beside the box.
  const [missing, setMissing] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const ask = () => {
    setMissing(true);
    box.current?.focus();
  };
  const id = useId();
  // Without AI on this server the practice review stays as it is: no AI prompt at all.
  if (prefs.isPending || prefs.error || !prefs.data?.enabled) return null;
  const p = prefs.data;
  const go = () =>
    start.mutate({ session, ordinal }, { onSuccess: (a) => router.push(`/assessments/${a.id}`) });
  const both = p.providers.gemini && p.providers.local;
  const rests = both && !(p.cloudConsent && p.mode !== "dual") ? p.geminiPause : null;
  return (
    <section aria-labelledby={`${id}-title`} className="rounded-2xl border border-rule bg-surface-raised shadow-1 px-5 py-4">
      <h2 id={`${id}-title`} className="font-bold text-ink">
        Get AI feedback on this answer
      </h2>
      <p className="mt-1 max-w-prose text-sm text-ink-muted">
        An estimated band for each criterion, corrections and next steps, checked against the official IELTS criteria. It takes about{" "}
        {p.expectedMinutes[0]}–{p.expectedMinutes[1]} minutes and runs in the background. Estimates are for practice, not official scores.
      </p>
      {rests ? <GeminiRests pause={rests} work="answer" /> : null}
      {p.cloudConsent && p.mode !== "local" && p.providers.gemini && <div className="mt-4"><CloudDisclosure /></div>}
      {p.cloudConsent || !both ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="primary" busy={start.isPending} onClick={go}>
            {rests ? "Get feedback from Qwen now" : p.cloudConsent && p.mode === "dual" && both ? "Get feedback from two reviewers" : "Get feedback"}
          </Button>
          <span className="text-sm text-ink-muted">
            {rests ? "Google Gemini's review can follow later." : p.cloudConsent && p.mode === "dual" && both ? "Local AI and Google Gemini review independently." : p.cloudConsent && p.mode === "cloud" ? "Google Gemini reviews this answer." : "Reviewed by the local AI model only."}{" "}
            <Link href="/settings#ai" className="text-primary-ink underline underline-offset-4">
              Change
            </Link>
          </span>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <CloudDisclosure />
          <TutorDisclosure />
          <ConsentCheck checked={agree} onChange={setAgree} missing={missing} inputRef={box} id={id}>
            I agree to send my Writing answers and my tutor questions to Google Gemini.
          </ConsentCheck>
          <div className="flex flex-wrap gap-3">
            <Button
              variant="primary"
              busy={save.isPending || start.isPending}
              onClick={() => (agree ? save.mutate({ mode: "dual", cloudConsent: true }, { onSuccess: go }) : ask())}
            >
              Use two reviewers
            </Button>
            <Button busy={start.isPending} onClick={go}>
              Local reviewer only
            </Button>
          </div>
        </div>
      )}
      {start.error || save.error ? (
        <p role="alert" className="mt-3 text-sm text-wrong">
          {messageOf(start.error ?? save.error)}
        </p>
      ) : null}
    </section>
  );
}

/** What a learner agrees to before a voice recording is sent to Google (shown here and in Settings). */
export function AudioDisclosure() {
  return (
    <div className="space-y-2 text-sm text-ink">
      <p>
        With two reviewers, your recording is transcribed on this server and reviewed by a local AI model <strong>and</strong> by Google Gemini,
        which listens to the recording itself. For Gemini, we send: the audio of this recording, the question, and the official IELTS Speaking
        criteria.
      </p>
      <p>
        A voice recording can identify you. We never send your name, email address, password, other recordings or private study material.
      </p>
      <p className="text-ink-muted">
        Google&apos;s paid API terms say prompts and responses are not used to train its products, but Google may keep them for a limited time to
        detect abuse. Agreeing to send Writing answers does not cover recordings. You can withdraw this at any time in Settings, or keep any
        single recording on this server.
      </p>
    </div>
  );
}

/** Speaking: ask for feedback on one saved recording, with recording-specific consent for Gemini. */
export function SpeakingAssessmentRequest({ session, ordinal = 0 }: { session: string; ordinal?: number }) {
  const prefs = useAIPreferences();
  const consent = useSaveAudioConsent();
  const start = useStartAssessment();
  const router = useRouter();
  const [agree, setAgree] = useState(false);
  // The button stays enabled: pressing it without the box ticked says what is missing, beside the box.
  const [missing, setMissing] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const ask = () => {
    setMissing(true);
    box.current?.focus();
  };
  const id = useId();
  if (prefs.isPending || prefs.error || !prefs.data?.speakingAudio) return null;
  const p = prefs.data;
  const { cloudAudio, localOnly, expectedMinutes } = p.speaking;
  const rests = cloudAudio && localOnly ? p.geminiPause : null;
  const go = (local: boolean) =>
    start.mutate({ session, ordinal, ...(local ? { localOnly: true } : {}) }, { onSuccess: (a) => router.push(`/assessments/${a.id}`) });
  const busy = start.isPending || consent.isPending;
  return (
    <section aria-labelledby={`${id}-title`} className="rounded-2xl border border-rule bg-surface-raised shadow-1 px-5 py-4">
      <h2 id={`${id}-title`} className="font-bold text-ink">
        Get AI feedback on this recording
      </h2>
      <p className="mt-1 max-w-prose text-sm text-ink-muted">
        A machine transcript, feedback on fluency, vocabulary and grammar, and an experimental band estimate where the evidence allows. It takes
        about {expectedMinutes[0]}–{expectedMinutes[1]} minutes and runs in the background.
      </p>
      {rests ? <GeminiRests pause={rests} work="recording" /> : null}
      {cloudAudio && p.audioConsent && <div className="mt-4"><AudioDisclosure /></div>}
      {cloudAudio && p.audioConsent ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="primary" busy={busy} onClick={() => go(false)}>
            {rests ? "Get feedback from Qwen now" : localOnly ? "Get feedback from two reviewers" : "Get feedback"}
          </Button>
          {localOnly ? (
            <Button busy={busy} onClick={() => go(true)}>
              Keep this recording local
            </Button>
          ) : null}
          <span className="text-sm text-ink-muted">
            {rests ? "Google Gemini can listen to the recording later." : localOnly ? "Google Gemini listens to the recording; the local model reads the transcript." : "Google Gemini listens to the recording."}{" "}
            <Link href="/settings#ai" className="text-primary-ink underline underline-offset-4">
              Change
            </Link>
          </span>
        </div>
      ) : cloudAudio ? (
        <div className="mt-4 space-y-4">
          <AudioDisclosure />
          <ConsentCheck checked={agree} onChange={setAgree} missing={missing} inputRef={box} id={id}>
            I agree to send my Speaking recordings to Google Gemini for review.
          </ConsentCheck>
          <div className="flex flex-wrap gap-3">
            <Button variant="primary" busy={busy} onClick={() => (agree ? consent.mutate(true, { onSuccess: () => go(false) }) : ask())}>
              Use two reviewers
            </Button>
            {localOnly ? (
              <Button busy={busy} onClick={() => go(true)}>
                Local reviewer only
              </Button>
            ) : null}
          </div>
          {localOnly ? (
            <p className="max-w-prose text-xs text-ink-muted">
              Local reviewer only: the recording stays on this server. You get a transcript and feedback on fluency, vocabulary and grammar, but no
              pronunciation estimate and no overall band.
            </p>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 space-y-2">
          <Button variant="primary" busy={busy} onClick={() => go(true)}>
            Get local feedback
          </Button>
          <p className="max-w-prose text-xs text-ink-muted">
            Your recording stays on this server. One local reviewer reads the machine transcript, so pronunciation is not assessed and no overall
            band is given.
          </p>
        </div>
      )}
      {start.error || consent.error ? (
        <p role="alert" className="mt-3 text-sm text-wrong">
          {messageOf(start.error ?? consent.error)}
        </p>
      ) : null}
    </section>
  );
}

/** The consent checkbox, with the message shown when a learner asks for two reviewers without ticking it. */
function ConsentCheck(props: {
  checked: boolean;
  onChange: (v: boolean) => void;
  missing: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  id: string;
  children: ReactNode;
}) {
  const show = props.missing && !props.checked;
  return (
    <div>
      <label className="flex max-w-prose cursor-pointer items-start gap-3 text-sm">
        <input
          ref={props.inputRef}
          type="checkbox"
          checked={props.checked}
          onChange={(e) => props.onChange(e.target.checked)}
          aria-invalid={show || undefined}
          aria-describedby={show ? `${props.id}-consent` : undefined}
          className="mt-1 size-4 accent-[var(--primary)]"
        />
        {props.children}
      </label>
      {show ? (
        <p id={`${props.id}-consent`} role="alert" className="mt-2 ml-7 max-w-prose text-sm text-warn">
          Tick the box to agree first, or choose the local reviewer only.
        </p>
      ) : null}
    </div>
  );
}
