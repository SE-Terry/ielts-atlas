"use client";
import type { ComponentSummary, ExamDetail, ExamSkill } from "@atlas/contracts/exams";
import { Check, Volume2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { examMessage, useExamAction } from "@/lib/exams";
import { ConfirmDialog } from "@/components/practice/chrome";
import { ShelfMark } from "@/components/shelf";
import { Button, Notice, PageHeader, SectionTitle, Tag } from "@/components/ui";
import { MARK, PROVENANCE, SKILL, TIMING } from "./shared";

const RULES: Record<ExamSkill, { strict: string[]; practice: string[] }> = {
  listening: {
    strict: ["The recording plays once. You cannot pause or go back.", "Type your answers while you listen. You get 2 minutes to check them at the end.", "Use headphones if you can."],
    practice: ["You can pause and replay the recording.", "The transcript opens after you hand in."],
  },
  reading: {
    strict: ["60 minutes for 40 questions. There is no extra time to copy answers.", "Move between the passages in any order.", "Unanswered questions count as incorrect, so a guess never costs a mark."],
    practice: ["Move between the passages in any order.", "Answers and explanations open after you hand in."],
  },
  writing: {
    strict: ["60 minutes for two tasks. Plan about 20 minutes for Task 1 and 40 for Task 2.", "Write at least 150 words for Task 1 and 250 for Task 2.", "Task 2 counts twice as much as Task 1. Spell checking is off."],
    practice: ["Two tasks: at least 150 words and at least 250 words.", "Task 2 counts twice as much as Task 1."],
  },
  speaking: {
    strict: ["Three recordings, one for each part, about 14 minutes in all.", "Part 2 gives you a minute to prepare. Each part is recorded once.", "There is no live examiner: questions appear on the screen. Your browser will ask to use the microphone."],
    practice: ["Three recordings, one for each part. You can listen back and record again.", "There is no live examiner: questions appear on the screen."],
  },
};

const STATUS: Record<ComponentSummary["status"], string> = { waiting: "Not started", in_progress: "Open", submitted: "Handed in", expired: "Time ran out, saved answers handed in", skipped: "Left out", withdrawn: "Material withdrawn" };

/** Before the first section and between sections: the running order, the rules for what comes next, one action. */
export function Lobby({ exam }: { exam: ExamDetail }) {
  const router = useRouter();
  const action = useExamAction(exam.id);
  const [ending, setEnding] = useState(false);
  const next = exam.components.find((x) => x.status === "waiting");
  const strict = exam.timing === "strict";
  const begun = exam.status === "in_progress";
  const synthetic = exam.components.some((x) => x.provenance === "synthetic");
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <PageHeader back={{ href: "/exams", label: "Exams" }} title={exam.title} lede={`Academic · ${TIMING[exam.timing]}`} />
      <div className="space-y-4">
        {synthetic ? <Notice tone="warn" title="Synthetic test material">This exam uses invented material made for testing the software. It is not for study.</Notice> : null}
        {exam.notes.map((n) => (
          <Notice key={n}>{n}</Notice>
        ))}
      </div>
      <section className="mt-8" aria-labelledby="order" data-tour="order">
        <SectionTitle id="order">{exam.components.length > 1 ? "Running order" : "What you will take"}</SectionTitle>
        <ol className="divide-y divide-rule">
          {exam.components.map((x) => (
            <li key={x.position} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1 py-3.5 sm:grid-cols-[auto_minmax(0,1fr)_auto]" aria-current={x === next ? "step" : undefined}>
              <ShelfMark mark={MARK[x.skill]} />
              <div className="min-w-0">
                <p className="font-bold text-ink">{SKILL[x.skill]}</p>
                <p className="text-sm text-ink-muted">
                  {x.detail} · {PROVENANCE[x.provenance]}
                  {x.repeat ? " · you have seen this before" : ""}
                </p>
              </div>
              <div className="col-start-2 text-sm text-ink-muted sm:col-start-auto">
                {x.status === "submitted" ? (
                  <Tag tone="ready">
                    <Check aria-hidden className="size-3.5" /> {STATUS[x.status]}
                  </Tag>
                ) : x === next ? (
                  <Tag tone="accent">Next</Tag>
                ) : (
                  STATUS[x.status]
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>
      {next ? (
        <section className="mt-8 rounded-2xl border border-rule bg-surface-raised px-5 py-5 shadow-1 sm:px-6" aria-labelledby="next">
          <h2 id="next" className="text-xl font-extrabold tracking-tight text-ink">
            {begun ? `Next: ${SKILL[next.skill]}` : `First: ${SKILL[next.skill]}`}
          </h2>
          <ul data-tour="exam-rules" className="mt-3 max-w-prose list-disc space-y-1.5 pl-5 text-ink">
            {RULES[next.skill][strict ? "strict" : "practice"].map((r) => (
              <li key={r}>{r}</li>
            ))}
            {next.seconds === null ? <li>There is no time limit.</li> : <li>The clock runs on the server from the moment you start. Closing the page does not stop it.</li>}
          </ul>
          <div data-tour="exam-start" className="mt-5 flex flex-wrap items-center gap-3">
            <Button variant="primary" busy={action.isPending && !ending} disabled={action.isPending} onClick={() => action.mutate({ path: `sections/${next.position}/start` })}>
              Start {SKILL[next.skill]}
            </Button>
            {next.skill === "listening" ? <SoundCheck /> : null}
            <Button variant="quiet" disabled={action.isPending} onClick={() => setEnding(true)}>
              {begun ? "End the exam here" : "Cancel this exam"}
            </Button>
          </div>
          {action.error ? (
            <p role="alert" className="mt-3 text-sm text-wrong">
              {examMessage(action.error)}
            </p>
          ) : null}
        </section>
      ) : null}
      <ConfirmDialog
        open={ending}
        title={begun ? "End the exam here?" : "Cancel this exam?"}
        confirm={begun ? "End exam" : "Cancel exam"}
        busy={action.isPending}
        onConfirm={() =>
          action.mutate({ path: "end" }, { onSuccess: (e) => (e.status === "cancelled" ? router.push("/exams") : undefined), onSettled: () => setEnding(false) })
        }
        onClose={() => setEnding(false)}
      >
        <p>{begun ? "The sections you handed in are scored. The others are left out, so there is no overall estimate." : "Nothing has been started, so nothing is lost."}</p>
      </ConfirmDialog>
    </main>
  );
}

/** A short tone, so volume problems show up before a recording that plays once. */
function SoundCheck() {
  const [state, setState] = useState<"idle" | "played" | "failed">("idle");
  const play = () => {
    try {
      const ctx = new AudioContext();
      const gain = ctx.createGain();
      gain.gain.value = 0.15;
      gain.connect(ctx.destination);
      for (const [i, hz] of [440, 554, 659].entries()) {
        const o = ctx.createOscillator();
        o.frequency.value = hz;
        o.connect(gain);
        o.start(ctx.currentTime + i * 0.25);
        o.stop(ctx.currentTime + i * 0.25 + 0.2);
      }
      setTimeout(() => void ctx.close(), 1500);
      setState("played");
    } catch {
      setState("failed");
    }
  };
  return (
    <>
      <Button onClick={play}>
        <Volume2 aria-hidden className="size-4" /> Check your sound
      </Button>
      <span role="status" className="text-sm text-ink-muted">
        {state === "played" ? "You should have heard three notes." : state === "failed" ? "This browser could not play a sound." : ""}
      </span>
    </>
  );
}
