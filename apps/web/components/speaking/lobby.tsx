"use client";
import { ArrowRight, Lock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { ApiError } from "@/lib/api";
import { said, useCompanion, useInterviewLobby, useStartInterview } from "@/lib/companion";
import { useAIPreferences } from "@/lib/queries";
import { Button, Failure, Label, LinkButton, Notice, PageHeader, SectionTitle, Select, Skeleton, cx } from "@/components/ui";

const MODES = [
  { id: "guided", name: "Guided practice", text: "Help is on the page: what each part asks for, useful phrases and follow-up questions. Record a part again if you want to." },
  { id: "interview", name: "Mock interview", text: "The three parts in order, without help and with one recording for each part. No band is given until you ask for feedback." },
] as const;

export function ExaminerLobby() {
  const { exam } = useCompanion();
  const lobby = useInterviewLobby(true);
  const start = useStartInterview();
  const router = useRouter();
  const id = useId();
  const [mode, setMode] = useState<"guided" | "interview">("guided");
  const [topic, setTopic] = useState("");
  const header = <PageHeader back={{ href: "/speaking", label: "Speaking" }} title="Speaking examiner" lede="The whole Speaking test, question by question, with an examiner who keeps the time." />;
  if (lobby.isPending) return <>{header}<Skeleton className="h-72" /></>;
  if (lobby.error)
    return (
      <>
        {header}
        {lobby.error instanceof ApiError && (lobby.error.status === 409 || lobby.error.status === 503) ? <Notice title={exam || lobby.error.status === 409 ? "Closed during your mock exam" : "Not switched on yet"}>{said(lobby.error)}</Notice> : <Failure message={said(lobby.error)} retry={() => lobby.refetch()} />}
      </>
    );
  const { topics, recording, strict, recent } = lobby.data;
  const open = recent.filter((r) => r.phase !== "done");
  const past = recent.filter((r) => r.phase === "done");
  return (
    <>
      {header}
      <div className="grid grid-cols-1 gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-8">
          {open[0] ? (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-speaking-ink/35 bg-speaking-tint px-5 py-4">
              <p className="min-w-0 flex-1 basis-56 text-ink">
                <span className="font-bold">You are in Part {open[0].part} of an interview.</span> {open[0].topic}, {open[0].mode === "guided" ? "guided practice" : "mock interview"}.
              </p>
              <LinkButton variant="primary" href={`/speaking/examiner/${open[0].id}`}>
                Continue
              </LinkButton>
            </div>
          ) : null}
          {recording ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                start.mutate({ mode, ...(topic ? { topic } : {}) }, { onSuccess: (i) => router.push(`/speaking/examiner/${i.id}`) });
              }}
              className="space-y-6"
            >
              <fieldset data-tour="examiner-modes">
                <legend className="mb-2 text-lg font-extrabold tracking-tight text-ink">How do you want to practise?</legend>
                <div className="divide-y divide-rule overflow-hidden rounded-2xl border border-rule bg-surface-raised shadow-1">
                  {MODES.map((m) => (
                    <label key={m.id} className={cx("flex cursor-pointer gap-3.5 px-5 py-4 transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-focus", mode === m.id ? "bg-primary-tint" : "hover:bg-surface-hover")}>
                      <input type="radio" name={`${id}-mode`} value={m.id} checked={mode === m.id} onChange={() => setMode(m.id)} className="mt-1.5 size-4 shrink-0 accent-primary outline-none" />
                      <span>
                        <span className="block font-bold text-ink">{m.name}</span>
                        <span className="block max-w-prose text-sm text-ink-muted">{m.text}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div data-tour="examiner-topic" className="max-w-md">
                <Label htmlFor={`${id}-topic`}>Topic</Label>
                <Select id={`${id}-topic`} value={topic} onChange={(e) => setTopic(e.target.value)}>
                  <option value="">Let the examiner choose</option>
                  {topics.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </Select>
              </div>
              <div data-tour="examiner-start" className="flex flex-wrap items-center gap-4">
                <Button type="submit" variant="primary" busy={start.isPending} disabled={!topics.length} className="min-h-12 px-6 text-base">
                  Start the interview <ArrowRight aria-hidden className="size-4" />
                </Button>
                <p className="text-sm text-ink-muted">About 11 to 14 minutes. You can leave and continue later.</p>
              </div>
              {start.error ? (
                <p role="alert" className="text-sm text-wrong">
                  {said(start.error)}
                </p>
              ) : null}
            </form>
          ) : (
            <Notice title="Recording is not switched on for your account">You can practise single questions with written notes on the Speaking page.</Notice>
          )}
          <section aria-labelledby={`${id}-strict`} className="border-t border-rule pt-6">
            <h2 id={`${id}-strict`} className="font-bold text-ink">
              Under exam conditions
            </h2>
            {strict.available ? (
              <>
                <p className="mt-1 max-w-prose text-sm text-ink-muted">A Speaking exam uses approved material, one take for each part and no help. It is part of Exams and has its own rules.</p>
                <LinkButton href="/exams" className="mt-3">
                  Go to Exams
                </LinkButton>
              </>
            ) : (
              <p className="mt-1 flex max-w-prose items-start gap-2 text-sm text-ink-muted">
                <Lock aria-hidden className="mt-0.5 size-4 shrink-0" /> {strict.reason}
              </p>
            )}
          </section>
        </div>
        <aside className="space-y-10">
          <section aria-labelledby={`${id}-know`} data-tour="examiner-know">
            <SectionTitle id={`${id}-know`}>Good to know</SectionTitle>
            <ul className="space-y-3 text-sm text-ink">
              <li>The microphone is off until you press “Start recording”, and you see when it is on.</li>
              <li>Recordings are private to you. You can delete them, and they are removed after the storage time shown in Settings.</li>
              <li>Questions are read out by a voice on your own device, if it has one. They are always shown as text.</li>
              <li>The examiner does not listen or react. It keeps the order and the time, as in the test.</li>
            </ul>
            <Phones />
          </section>
          {past.length ? (
            <section aria-labelledby={`${id}-past`} data-tour="examiner-past">
              <SectionTitle id={`${id}-past`}>Your last interviews</SectionTitle>
              <ul className="divide-y divide-rule text-sm">
                {past.map((r) => (
                  <li key={r.id}>
                    <Link href={`/speaking/examiner/${r.id}`} className="flex min-h-12 items-center justify-between gap-4 py-2 hover:text-primary-ink">
                      <span className="min-w-0">
                        <span className="block truncate font-bold">{r.topic}</span>
                        <span className="text-ink-muted">{r.mode === "guided" ? "Guided practice" : "Mock interview"}, {r.recorded} of 3 parts recorded</span>
                      </span>
                      <time dateTime={r.created} className="shrink-0 text-xs text-ink-muted">
                        {new Date(r.created).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                      </time>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}

function Phones() {
  const prefs = useAIPreferences();
  if (!prefs.data?.speakingAudio) return null;
  return <p className="mt-3 text-xs text-ink-muted">Recording on phones and tablets has not been tried on every device. If it does not work, use a computer.</p>;
}

/** On the Speaking page: the way in, present only when the examiner is switched on. */
export function ExaminerInvite() {
  const { on, exam, pending } = useCompanion();
  const prefs = useAIPreferences();
  // Until it is known, its place is kept empty: the questions below must not jump when it appears.
  const waiting = pending || prefs.isPending;
  if (!waiting && (!on || exam || !prefs.data?.speakingAudio)) return null;
  return (
    <section aria-labelledby="examiner-invite" data-tour="examiner-invite" className={cx(waiting && "invisible", "cover mb-8 flex flex-wrap items-center gap-x-8 gap-y-4 rounded-2xl px-5 py-5 sm:px-7")}>
      <div className="min-w-0 flex-1 basis-72">
        <h2 id="examiner-invite" className="text-xl font-extrabold tracking-tight text-on-cover">
          Practise with an examiner
        </h2>
        <p className="mt-1 max-w-prose text-sm text-on-cover-muted">All three parts in order: questions read aloud, a minute to prepare your talk, and your answers recorded for feedback.</p>
      </div>
      <Link href="/speaking/examiner" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-passport-speaking-label px-5 font-extrabold text-cover transition-colors duration-150 hover:bg-passport-speaking">
        Open the examiner <ArrowRight aria-hidden className="size-4" />
      </Link>
    </section>
  );
}
