"use client";
import type { CoachingStep } from "@atlas/contracts";
import { ArrowRight, CalendarPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { said, useCoaching, useCompanion, useDecide } from "@/lib/companion";
import { ShelfMark } from "@/components/shelf";
import { Button, SectionTitle, cx } from "@/components/ui";
import { Disclosure } from "@/components/companion/disclosure";
import { Standing } from "./standing";

const MARK: Record<CoachingStep["skill"], string> = { reading: "R", listening: "L", writing: "W", speaking: "S", language: "V" };
const TINT: Record<CoachingStep["skill"], string> = {
  reading: "border-reading-ink/35 bg-reading-tint",
  listening: "border-listening-ink/35 bg-listening-tint",
  writing: "border-writing-ink/35 bg-writing-tint",
  speaking: "border-speaking-ink/35 bg-speaking-tint",
  language: "border-vocabulary-ink/35 bg-vocabulary-tint",
};
const CONFIDENCE = { limited: "Based on little evidence so far, so treat it as a first guess.", moderate: "Based on a few results.", good: "Based on repeated results." } as const;

/** One suggestion with its reason and evidence. The learner decides; the plan changes only when asked. */
export function StepCard({ step, exam, hasPlan, onMessage, compact }: { step: CoachingStep; exam?: string; hasPlan: boolean; onMessage: (text: string) => void; compact?: boolean }) {
  const decide = useDecide(exam);
  const router = useRouter();
  const id = useId();
  const choose = (decision: "accepted" | "dismissed", schedule = false) =>
    decide.mutate({ key: step.key, decision, ...(schedule ? { schedule } : {}) }, {
      onSuccess: (r) => {
        onMessage(r.message);
        if (decision === "accepted" && !schedule) router.push(r.href ?? step.href);
      },
    });
  return (
    <article aria-labelledby={id} className={cx("rounded-2xl border px-5 py-4", TINT[step.skill])}>
      <div className="flex items-start gap-3">
        <ShelfMark mark={MARK[step.skill]} className="mt-0.5" />
        <div className="min-w-0">
          <h3 id={id} className={cx("leading-snug font-extrabold tracking-tight text-ink", compact ? "text-base" : "text-lg")}>
            {step.title}
          </h3>
          <p className="mt-1 text-sm text-ink">{step.why}</p>
          <p className="mt-1 text-xs text-ink-muted">
            About {step.minutes} minutes. {CONFIDENCE[step.confidence]}
          </p>
        </div>
      </div>
      {step.remediation?.standing ? (
        <p className="mt-2 text-sm text-ink">
          <span className="font-bold">{step.remediation.standing === "pattern" ? "A repeated pattern." : "An early sign."}</span> {step.remediation.basis}
        </p>
      ) : null}
      {step.evidence.length || step.resource || step.remediation ? (
        <Disclosure summary="Why this?" className="mt-2">
          <ul className="mt-1 space-y-2.5 text-sm">
            {step.evidence.map((e) => (
              <li key={`${e.label}${e.detail}`}>
                <Standing value={e.standing} />
                <p className="text-ink">
                  {e.href ? (
                    <Link href={e.href} className="font-bold underline underline-offset-4">
                      {e.label}
                    </Link>
                  ) : (
                    <span className="font-bold">{e.label}</span>
                  )}
                  : {e.detail}
                </p>
              </li>
            ))}
            {step.remediation ? (
              <li>
                <Standing value="teaching_note" />
                <p className="text-ink">{step.remediation.explanation}</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-ink">
                  {step.remediation.activities.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
                <p className="mt-1.5 text-ink">
                  <span className="font-bold">You will know it worked when:</span> {step.remediation.followUp}
                </p>
              </li>
            ) : null}
            {step.resource ? (
              <li>
                <Standing value="teaching_note" />
                <p>
                  <Link href={step.resource.href} className="font-bold underline underline-offset-4">
                    {step.resource.title}
                  </Link>
                </p>
              </li>
            ) : null}
          </ul>
        </Disclosure>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="primary" size={compact ? "sm" : undefined} busy={decide.isPending} onClick={() => choose("accepted")}>
          Start <ArrowRight aria-hidden className="size-4" />
        </Button>
        {hasPlan && step.plan ? (
          <Button size={compact ? "sm" : undefined} disabled={decide.isPending} onClick={() => choose("accepted", true)}>
            <CalendarPlus aria-hidden className="size-4" /> Add to my plan
          </Button>
        ) : null}
        <Button variant="quiet" size={compact ? "sm" : undefined} disabled={decide.isPending} onClick={() => choose("dismissed")}>
          Not now
        </Button>
      </div>
      {decide.error ? (
        <p role="alert" className="mt-2 text-sm text-wrong">
          {said(decide.error)}
        </p>
      ) : null}
    </article>
  );
}

/** `evidenceOnly`: where another first suggestion is already shown (Overview), speak only when there is something to base it on. */
export function NextStep({ evidenceOnly }: { evidenceOnly?: boolean }) {
  const { on, exam } = useCompanion();
  const c = useCoaching(on && !exam);
  const [message, setMessage] = useState("");
  if (!on || exam || c.isPending || c.error) return null;
  const { step, others, hasPlan, note } = c.data;
  if (evidenceOnly && !message && !step?.evidence.length) return null;
  return (
    <section aria-labelledby="next-step">
      <SectionTitle id="next-step">A good next step</SectionTitle>
      <p role="status" className={message ? "mb-3 text-sm text-ink-muted" : "sr-only"}>
        {message}
      </p>
      {step ? <StepCard key={step.key} step={step} hasPlan={hasPlan} onMessage={setMessage} /> : <p className="text-sm text-ink-muted">{note ?? "Nothing to suggest right now. Carry on with your plan."}</p>}
      {step && note ? <p className="mt-2 text-xs text-ink-muted">{note}</p> : null}
      {step && others.length ? (
        <Disclosure summary={`Other ideas (${others.length})`} className="mt-3">
          <div className="mt-2 space-y-3">
            {others.map((o) => (
              <StepCard key={o.key} step={o} hasPlan={hasPlan} onMessage={setMessage} compact />
            ))}
          </div>
        </Disclosure>
      ) : null}
    </section>
  );
}
