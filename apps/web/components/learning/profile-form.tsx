"use client";
import type { learning as L } from "@atlas/contracts";
import { ArrowLeft, ArrowRight, Check, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useId, useState } from "react";
import { Button, cx, Input, Label, Notice, Select } from "@/components/ui";
import { messageOf } from "@/lib/api";
import { usePlanRequest, useSaveLearningProfile } from "@/lib/learning";

type Draft = Omit<L.LearningProfile, "timezone" | "daysToExam">;
const bands = Array.from({ length: 11 }, (_, i) => 4 + i * 0.5);
const officialBands = Array.from({ length: 19 }, (_, i) => i * 0.5);
const days = [
  [1, "Mon"],
  [2, "Tue"],
  [3, "Wed"],
  [4, "Thu"],
  [5, "Fri"],
  [6, "Sat"],
  [7, "Sun"],
] as const;

function draftOf(p: L.LearningProfile): Draft {
  const { timezone: _t, daysToExam: _d, ...rest } = p;
  return rest;
}

/** Only the fields that changed are sent, so untouched answers stay unanswered. */
function diff(a: Draft, b: Draft): L.LearningProfileUpdate {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(b) as (keyof Draft)[]) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out[k] = b[k];
  // An official result needs its overall band; an incomplete one is not sent (the form says so).
  if (b.official && typeof b.official.overall !== "number") delete out.official;
  return out as L.LearningProfileUpdate;
}

export const STEPS = ["Your goal", "Where you are now", "Your week", "How you like to study", "Your starting point"] as const;

export function ProfileForm({ profile, mode }: { profile: L.LearningProfile; mode: "setup" | "settings" }) {
  const initial = draftOf(profile);
  const [d, setD] = useState<Draft>(initial);
  const [step, setStep] = useState(mode === "setup" ? Math.min(profile.onboarding.step, STEPS.length - 1) : 0);
  const [saved, setSaved] = useState<string | null>(null);
  const save = useSaveLearningProfile();
  const plan = usePlanRequest();
  const router = useRouter();
  const set = (x: Partial<Draft>) => {
    setSaved(null);
    setD((prev) => ({ ...prev, ...x }));
  };
  const headingId = useId();

  const sections: ReactNode[] = [
    <Goal key="goal" d={d} set={set} />,
    <Level key="level" d={d} set={set} />,
    <Week key="week" d={d} set={set} />,
    <Style key="style" d={d} set={set} />,
  ];

  if (mode === "settings")
    return (
      <form
        aria-labelledby={headingId}
        onSubmit={(e) => {
          e.preventDefault();
          const body = diff(initial, d);
          if (!Object.keys(body).length) return setSaved("Nothing changed.");
          save.mutate(body, { onSuccess: () => setSaved("Saved. If you have a plan, its upcoming days were revised and the changes are listed on the plan page.") });
        }}
        className="flex max-w-3xl flex-col gap-12"
      >
        <h2 id={headingId} className="sr-only">
          Plan settings
        </h2>
        {sections.map((s, i) => (
          <section key={STEPS[i]} aria-labelledby={`${headingId}-${i}`} data-tour={["plan-goal", undefined, "plan-hours"][i]}>
            <h3 id={`${headingId}-${i}`} className="mb-4 border-b border-rule pb-2.5 text-lg font-extrabold tracking-tight text-ink">
              {STEPS[i]}
            </h3>
            {s}
          </section>
        ))}
        <div data-tour="plan-save" className="flex flex-wrap items-center gap-3 rounded-2xl border border-rule bg-surface-raised/95 px-4 py-3 shadow-2 backdrop-blur-sm lg:sticky lg:bottom-4 lg:z-10">
          <Button type="submit" variant="primary" busy={save.isPending}>
            Save settings
          </Button>
          <p aria-live="polite" className={cx("text-sm", save.error ? "text-wrong" : "text-ink-muted")}>
            {save.error ? messageOf(save.error) : saved}
          </p>
        </div>
      </form>
    );

  const last = step === STEPS.length - 1;
  const persist = (next: number, extra: L.LearningProfileUpdate = {}) =>
    save.mutateAsync({ ...diff(initial, d), onboarding: { status: "in_progress", step: next }, ...extra });
  const finish = async (diagnostic: boolean) => {
    await persist(STEPS.length, { onboarding: { status: "completed", step: STEPS.length } });
    await plan.mutateAsync({});
    router.push(diagnostic ? "/learning/diagnostic" : "/learning");
  };
  return (
    <div className="max-w-3xl">
      <ol aria-label="Setup steps" data-tour="setup-steps" className="mb-8 flex flex-wrap gap-x-2 gap-y-2 text-sm">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined} className={cx("inline-flex items-center gap-2 rounded-full border px-3 py-1", i === step ? "border-primary bg-primary-tint/60 font-bold text-primary-ink" : i < step ? "border-rule text-ink" : "border-rule text-ink-muted")}>
            <span className="tabular-nums">{i < step ? <Check aria-label="answered" className="size-3.5" /> : i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
      <section aria-labelledby={headingId} data-tour="setup-question">
        <h2 id={headingId} className="mb-1 text-xl font-extrabold tracking-tight text-ink">
          {STEPS[step]}
        </h2>
        <p className="mb-6 text-sm text-ink-muted">
          {last ? "Optional. A short check shows which question types to practise. It never produces a band." : "Every question is optional. Skip anything you would rather not answer."}
        </p>
        {last ? <StartingPoint /> : sections[step]}
      </section>
      <div data-tour="setup-buttons" className="mt-10 flex flex-wrap items-center gap-3 border-t border-rule pt-5">
        {step > 0 ? (
          <Button variant="quiet" onClick={() => setStep(step - 1)}>
            <ArrowLeft aria-hidden className="size-4" /> Back
          </Button>
        ) : null}
        {last ? (
          <>
            <Button variant="primary" busy={save.isPending || plan.isPending} onClick={() => finish(true)}>
              Build my plan and take a check
            </Button>
            <Button busy={save.isPending || plan.isPending} onClick={() => finish(false)}>
              Build my plan without a check
            </Button>
          </>
        ) : (
          <>
            <Button variant="primary" busy={save.isPending} onClick={() => persist(step + 1).then(() => setStep(step + 1))}>
              Save and continue <ArrowRight aria-hidden className="size-4" />
            </Button>
            <Button variant="quiet" onClick={() => {
                setD(initial);
                setStep(step + 1);
              }}>
              Skip this step
            </Button>
          </>
        )}
        <button
          type="button"
          className="ml-auto min-h-11 shrink-0 whitespace-nowrap text-sm font-bold text-ink-muted underline-offset-4 hover:text-ink hover:underline"
          onClick={() => save.mutate({ onboarding: { status: "skipped", step } }, { onSuccess: () => router.push("/") })}
        >
          Not now
        </button>
      </div>
      {save.error || plan.error ? (
        <p role="alert" className="mt-3 text-sm text-wrong">
          {messageOf(save.error ?? plan.error)}
        </p>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------- pieces */

function Choice<T extends string>({
  legend,
  hint,
  value,
  options,
  onChange,
  columns = 1,
}: {
  legend: string;
  hint?: string;
  value: T | null;
  options: { value: T; label: string; detail?: string }[];
  onChange: (v: T) => void;
  columns?: 1 | 2 | 3;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-bold text-ink">{legend}</legend>
      {hint ? <p className="mb-2 text-sm text-ink-muted">{hint}</p> : null}
      <div className={cx("mt-2 grid gap-2", columns === 2 && "sm:grid-cols-2", columns === 3 && "sm:grid-cols-3")}>
        {options.map((o) => (
          <label
            key={o.value}
            className={cx(
              "flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus",
              value === o.value ? "border-primary bg-primary-tint/50" : "border-rule bg-surface hover:border-rule-strong hover:bg-surface-hover",
            )}
          >
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="mt-1 size-4 accent-[var(--color-primary)]" />
            <span>
              <span className="block font-bold text-ink">{o.label}</span>
              {o.detail ? <span className="mt-0.5 block text-sm text-ink-muted">{o.detail}</span> : null}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type Part = { d: Draft; set: (x: Partial<Draft>) => void };

function Goal({ d, set }: Part) {
  const id = useId();
  return (
    <div className="flex flex-col gap-7">
      <Choice
        legend="What are you studying for?"
        value={d.objective}
        onChange={(objective) => set({ objective })}
        options={[
          { value: "exam", label: "An IELTS exam", detail: "The plan moves towards timed, test-like practice as your date approaches." },
          { value: "proficiency", label: "Better English through IELTS skills", detail: "No exam date in mind; steady skill building." },
          { value: "general", label: "General study", detail: "A lighter mix of practice and reading." },
        ]}
      />
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${id}-m`}>Module</Label>
          <Select id={`${id}-m`} value={d.module ?? ""} onChange={(e) => set({ module: (e.target.value || null) as Draft["module"] })}>
            <option value="">Not sure yet (planned as Academic)</option>
            <option value="Academic">Academic</option>
            <option value="General Training">General Training</option>
          </Select>
        </div>
        <div>
          <Label htmlFor={`${id}-t`} hint="(optional)">
            Target band
          </Label>
          <Select id={`${id}-t`} value={d.target ?? ""} onChange={(e) => set({ target: e.target.value ? Number(e.target.value) : null })}>
            <option value="">No target</option>
            {bands.map((b) => (
              <option key={b} value={b}>
                {b.toFixed(1)}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <Choice
        legend="Exam date"
        value={d.examPlan}
        onChange={(examPlan) => set({ examPlan, ...(examPlan !== "booked" ? { exam: null } : {}) })}
        columns={3}
        options={[
          { value: "booked", label: "I have a date" },
          { value: "flexible", label: "Roughly, not booked" },
          { value: "none", label: "No date" },
        ]}
      />
      {d.examPlan === "booked" ? (
        <div className="max-w-xs">
          <Label htmlFor={`${id}-e`}>Date of your exam</Label>
          <Input id={`${id}-e`} type="date" value={d.exam ?? ""} min={new Date().toLocaleDateString("en-CA")} onChange={(e) => set({ exam: e.target.value || null })} />
        </div>
      ) : null}
    </div>
  );
}

function Level({ d, set }: Part) {
  const id = useId();
  const [has, setHas] = useState(Boolean(d.official));
  const o = d.official;
  const setScore = (k: keyof NonNullable<Draft["official"]>, v: string) => {
    const next: Record<string, unknown> = { ...(o ?? {}), [k]: v === "" ? undefined : k === "date" || k === "module" ? v : Number(v) };
    for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key];
    set({ official: next as Draft["official"] });
  };
  return (
    <div className="flex flex-col gap-7">
      <Choice
        legend="How would you describe your English for IELTS right now?"
        hint="Your own description, used only to choose where to start. It is never shown as a score."
        value={d.level}
        onChange={(level) => set({ level })}
        options={[
          { value: "starting", label: "Just starting", detail: "Everyday English is still a stretch; IELTS texts feel hard." },
          { value: "building", label: "Building up", detail: "I follow most everyday English; IELTS tasks take effort." },
          { value: "confident", label: "Fairly confident", detail: "I manage most IELTS tasks and want to improve accuracy." },
          { value: "advanced", label: "Advanced", detail: "I am polishing for a high score." },
          { value: "unsure", label: "I am not sure", detail: "That is fine; the plan starts broad and learns from your practice." },
        ]}
      />
      <div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 font-bold text-ink">
          <input type="checkbox" checked={has} onChange={(e) => {
              setHas(e.target.checked);
              if (!e.target.checked) set({ official: null });
            }} className="size-4 accent-[var(--color-primary)]" />I have an
          official IELTS result
        </label>
        {has ? (
          <div className="mt-3 rounded-2xl border border-rule bg-surface p-4">
            <p className="mb-4 text-sm text-ink-muted">Enter it exactly as it appears on your Test Report Form. Atlas never calculates an official band.</p>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {(["overall", "listening", "reading", "writing", "speaking"] as const).map((k) => (
                <div key={k}>
                  <Label htmlFor={`${id}-${k}`} hint={k === "overall" ? undefined : "(optional)"}>
                    {k[0].toUpperCase() + k.slice(1)}
                  </Label>
                  <Select id={`${id}-${k}`} value={o?.[k] ?? ""} onChange={(e) => setScore(k, e.target.value)}>
                    <option value="">{k === "overall" ? "Choose" : "Not given"}</option>
                    {officialBands.map((b) => (
                      <option key={b} value={b}>
                        {b.toFixed(1)}
                      </option>
                    ))}
                  </Select>
                </div>
              ))}
              <div>
                <Label htmlFor={`${id}-date`} hint="(optional)">
                  Test date
                </Label>
                <Input id={`${id}-date`} type="date" value={o?.date ?? ""} max={new Date().toLocaleDateString("en-CA")} onChange={(e) => setScore("date", e.target.value)} />
              </div>
            </div>
            {o && typeof o.overall !== "number" ? <p className="mt-3 text-sm text-warn">Choose your overall band, or untick the box.</p> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Week({ d, set }: Part) {
  const id = useId();
  const [date, setDate] = useState("");
  const toggle = (n: number) => set({ days: d.days.includes(n) ? d.days.filter((x) => x !== n) : [...d.days, n].sort() });
  return (
    <div className="flex flex-col gap-7">
      <fieldset>
        <legend className="mb-1 text-sm font-bold text-ink">Which days can you usually study?</legend>
        <p className="mb-3 text-sm text-ink-muted">Other days are rest days with nothing required. Leave all unticked to plan every day.</p>
        <div className="flex flex-wrap gap-2">
          {days.map(([n, label]) => (
            <label
              key={n}
              className={cx(
                "inline-flex min-h-11 min-w-14 cursor-pointer items-center justify-center rounded-xl border px-3 text-sm font-bold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus",
                d.days.includes(n) ? "border-primary bg-primary-tint/60 text-primary-ink" : "border-rule bg-surface text-ink hover:border-rule-strong",
              )}
            >
              <input type="checkbox" className="sr-only" checked={d.days.includes(n)} onChange={() => toggle(n)} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="max-w-xs">
        <Label htmlFor={`${id}-min`}>Time on a study day</Label>
        <Select id={`${id}-min`} value={d.minutes ?? ""} onChange={(e) => set({ minutes: e.target.value ? Number(e.target.value) : null })}>
          <option value="">Not sure (plan 30 minutes)</option>
          {[15, 20, 30, 45, 60, 90, 120, 180].map((m) => (
            <option key={m} value={m}>
              {m < 60 ? `${m} minutes` : `${m / 60} ${m === 60 ? "hour" : "hours"}`}
            </option>
          ))}
        </Select>
        <p className="mt-1.5 text-sm text-ink-muted">Required work fits inside this; anything extra is marked optional.</p>
      </div>
      <div>
        <Label htmlFor={`${id}-un`} hint="(optional)">
          Dates you cannot study
        </Label>
        <div className="flex max-w-sm gap-2">
          <Input id={`${id}-un`} type="date" value={date} min={new Date().toLocaleDateString("en-CA")} onChange={(e) => setDate(e.target.value)} />
          <Button
            disabled={!date || d.unavailable.includes(date) || d.unavailable.length >= 60}
            onClick={() => {
              set({ unavailable: [...d.unavailable, date].sort() });
              setDate("");
            }}
          >
            <Plus aria-hidden className="size-4" /> Add
          </Button>
        </div>
        {d.unavailable.length ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {d.unavailable.map((u) => (
              <li key={u} className="inline-flex items-center gap-1 rounded-lg border border-rule bg-surface pl-2.5 text-sm text-ink">
                {new Date(`${u}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}
                <button type="button" aria-label={`Remove ${u}`} className="grid size-9 place-items-center rounded-lg text-ink-muted hover:text-ink pointer-coarse:size-11" onClick={() => set({ unavailable: d.unavailable.filter((x) => x !== u) })}>
                  <X aria-hidden className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

function Style({ d, set }: Part) {
  const skills = ["reading", "listening", "writing", "speaking"] as const;
  return (
    <div className="flex flex-col gap-7">
      <fieldset>
        <legend className="mb-1 text-sm font-bold text-ink">Skills you want to focus on</legend>
        <p className="mb-3 text-sm text-ink-muted">Optional. These get more time. All four skills stay in the plan unless you choose "Only my focus skills" below.</p>
        <div className="flex flex-wrap gap-2">
          {skills.map((s) => (
            <label
              key={s}
              className={cx(
                "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm font-bold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus",
                d.focus.includes(s) ? "border-primary bg-primary-tint/60 text-primary-ink" : "border-rule bg-surface text-ink hover:border-rule-strong",
              )}
            >
              <input type="checkbox" className="sr-only" checked={d.focus.includes(s)} onChange={() => set({ focus: d.focus.includes(s) ? d.focus.filter((x) => x !== s) : [...d.focus, s] })} />
              {d.focus.includes(s) ? <Check aria-hidden className="size-4" /> : null}
              {s[0].toUpperCase() + s.slice(1)}
            </label>
          ))}
        </div>
      </fieldset>
      <Choice
        legend="How do you like to study?"
        value={d.style}
        onChange={(style) => set({ style })}
        columns={2}
        options={[
          { value: "mixed", label: "A mix", detail: "Lessons or book study plus practice." },
          { value: "textbook", label: "Mostly a book or course", detail: "A guided programme with practice alongside." },
          { value: "practice", label: "Mostly practice", detail: "Question bank tasks, with lessons when useful." },
        ]}
      />
      <Choice
        legend="What should get extra attention?"
        value={d.emphasis}
        onChange={(emphasis) => set({ emphasis })}
        columns={2}
        options={[
          { value: "balanced", label: "Keep it balanced" },
          { value: "vocabulary", label: "Vocabulary and grammar" },
          { value: "focus", label: "Only my focus skills", detail: "Other skills become optional extras." },
        ]}
      />
      <Choice
        legend="Preferred programme"
        hint="Atlas suggests a starting point; you can always choose another on the Roadmap page."
        value={d.series}
        onChange={(series) => set({ series, startingResource: null })}
        columns={2}
        options={[
          { value: "auto", label: "Suggest one for me" },
          { value: "mindset", label: "Mindset for IELTS" },
          { value: "complete", label: "Complete IELTS" },
          { value: "atlas", label: "Atlas courses" },
          { value: "practice", label: "No book; practice only" },
        ]}
      />
    </div>
  );
}

function StartingPoint() {
  return (
    <div className="flex flex-col gap-4">
      <Notice title="What a placement check is">
        One Reading passage or Listening recording, scored with its official answer key, shows which question types to practise. Writing and Speaking checks
        are single tasks; AI feedback on them is optional and is an estimate. No check is converted into an IELTS band.
      </Notice>
      <p className="text-sm text-ink-muted">
        Skipping is fine: the plan starts broad and adjusts as you practise. You can take checks later from{" "}
        <Link href="/learning/diagnostic" className="font-bold text-primary-ink underline underline-offset-4">
          Placement checks
        </Link>
        .
      </p>
    </div>
  );
}
