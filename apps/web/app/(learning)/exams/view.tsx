"use client";
import type { ExamCapacity, ExamKind, ExamMode, ExamModes, ExamSkill, ExamSummary, ExamTier } from "@atlas/contracts/exams";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { examMessage, useCreateExam, useExamModes, useExams } from "@/lib/exams";
import { messageOf } from "@/lib/api";
import { useLearningProfile, useSaveLearningProfile } from "@/lib/learning";
import { capacityNotes, FILL, hours, MARK, SHAPE, SKILL, TIMING } from "@/components/exams/shared";
import { FiledRow } from "@/components/shelf";
import { Button, Failure, Label, LinkButton, Notice, PageHeader, RowsSkeleton, SectionTitle, Select, Tag, cx } from "@/components/ui";

const ORDER: ExamSkill[] = ["listening", "reading", "writing", "speaking"];
const PLANNED: Record<ExamSkill, number> = { listening: 32, reading: 60, writing: 60, speaking: 14 };
type Make = (o: { kind: ExamKind; tier?: ExamTier; timing?: "timed" | "untimed"; skills?: ExamSkill[]; skill?: "reading" | "listening"; type?: ExamModes["types"][number]["type"] }) => void;

export function Exams({ kind, skill, type }: { kind?: string; skill?: string; type?: string }) {
  const modes = useExamModes();
  const exams = useExams();
  const create = useCreateExam();
  const router = useRouter();
  const [chosen, setTier] = useState<ExamTier | null>(null);
  const [asked, setAsked] = useState("");
  const data = modes.data;
  const anyExam = Boolean(data?.modes.some((m) => m.tier === "exam" && m.available));
  const tier: ExamTier = chosen ?? (anyExam ? "exam" : "practice");
  const find = (k: ExamKind, t: ExamTier = tier) => data?.modes.find((m) => m.kind === k && m.tier === t);
  const make: Make = ({ tier: t = tier, timing, ...o }) => {
    setAsked(`${o.kind}${o.skill ?? ""}${timing ?? ""}`);
    create.mutate({ ...o, tier: t, timing: t === "exam" ? "strict" : (timing ?? "timed") }, { onSuccess: (e) => router.push(`/exams/${e.id}`) });
  };
  const busy = (k: string) => create.isPending && asked === k;
  const open = (exams.data ?? []).filter((e) => e.status !== "completed");
  const done = (exams.data ?? []).filter((e) => e.status === "completed");

  // A link from the study plan or a result page points at one part of this page.
  useEffect(() => {
    if (data && type) document.getElementById("question-types")?.scrollIntoView({ block: "start" });
  }, [data, type]);

  return (
    <>
      <PageHeader title="Exams" lede="IELTS Academic, in the order and with the timing of the computer-delivered test." />
      <GeneralTraining />
      {open.map((e) => (
        <div key={e.id} className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border border-primary/50 bg-primary-tint/60 px-5 py-4">
          <div className="min-w-0 flex-1 basis-60">
            <p className="font-bold text-ink">{e.title}</p>
            <p className="text-sm text-ink-muted">{resumeText(e)}</p>
          </div>
          <LinkButton variant="primary" href={`/exams/${e.id}`}>
            {e.status === "ready" ? "Open" : "Continue"}
          </LinkButton>
        </div>
      ))}
      {modes.error ? (
        <Failure message={messageOf(modes.error)} retry={() => modes.refetch()} />
      ) : !data ? (
        <RowsSkeleton label="Loading exams" />
      ) : (
        <div className="space-y-12">
          <Full tier={tier} setTier={setTier} mode={find("full")} capacity={data.capacity} anyExam={anyExam} highlighted={kind === "full"} busy={busy("full")} make={make} />
          {create.error ? (
            <p role="alert" className="-mt-6 rounded-xl border border-wrong/40 bg-wrong-tint px-4 py-3 text-ink">
              {examMessage(create.error)}
            </p>
          ) : null}
          <section aria-labelledby="one-skill" data-tour="exam-one">
            <SectionTitle id="one-skill">One skill</SectionTitle>
            <ul className="divide-y divide-rule">
              {ORDER.map((s) => {
                const m = find(s);
                return (
                  <FiledRow
                    key={s}
                    mark={MARK[s]}
                    title={s === "reading" || s === "writing" ? `Academic ${SKILL[s]}` : SKILL[s]}
                    detail={m?.available ? `${tier === "exam" ? SHAPE[s] : "Practice set"} · ${hours(m.minutes ?? PLANNED[s])}` : m?.reason}
                    state={kind === s ? <Tag tone="accent">From your plan</Tag> : null}
                    action={
                      <Button size="sm" variant={kind === s ? "primary" : "secondary"} disabled={!m?.available || create.isPending} busy={busy(s)} onClick={() => make({ kind: s })} aria-label={`Set up ${SKILL[s]}`}>
                        Set up
                      </Button>
                    }
                  />
                );
              })}
            </ul>
          </section>
          <Combine can={data.combine[tier]} tier={tier} busy={busy("combination")} disabled={create.isPending} make={make} />
          <Types data={data} skill={skill} type={type} pending={create.isPending} make={make} />
          <Adaptive mode={find("adaptive", "practice")} busy={busy("adaptive")} disabled={create.isPending} make={make} />
          <section aria-labelledby="taken" data-tour="exam-taken">
            <SectionTitle id="taken">Taken before</SectionTitle>
            {exams.error ? (
              <Failure message={messageOf(exams.error)} retry={() => exams.refetch()} />
            ) : done.length ? (
              <ul className="divide-y divide-rule">
                {done.map((e) => (
                  <FiledRow
                    key={e.id}
                    mark={e.components.length === 1 ? MARK[e.components[0].skill] : "EX"}
                    href={`/exams/${e.id}`}
                    title={e.title}
                    detail={`${TIMING[e.timing]} · ${new Date(e.finished ?? e.created).toLocaleDateString(undefined, { dateStyle: "medium" })}`}
                    state={e.components.some((x) => x.status === "skipped") ? <Tag>Ended early</Tag> : null}
                  />
                ))}
              </ul>
            ) : (
              <p className="text-ink-muted">{exams.isPending ? "Loading…" : "Finished exams and their results are kept here."}</p>
            )}
          </section>
        </div>
      )}
    </>
  );
}

function resumeText(e: ExamSummary) {
  const now = e.components.find((x) => x.status === "in_progress");
  if (now) return now.remaining !== null ? `${SKILL[now.skill]} is open, about ${Math.max(1, Math.round(now.remaining / 60))} min left. The clock is running.` : `${SKILL[now.skill]} is open.`;
  const next = e.components.find((x) => x.status === "waiting");
  const left = e.components.filter((x) => x.status === "waiting").length;
  return e.status === "ready" ? "Set up, not started." : next ? `Next: ${SKILL[next.skill]}. ${left} ${left === 1 ? "section" : "sections"} left.` : "";
}

/** The full test drawn to time: each section is as wide as it is long. */
function Full({ tier, setTier, mode, capacity, anyExam, highlighted, busy, make }: { tier: ExamTier; setTier: (t: ExamTier) => void; mode?: ExamMode; capacity: ExamCapacity; anyExam: boolean; highlighted: boolean; busy: boolean; make: Make }) {
  const notes = capacityNotes(capacity, { writing: 2, speaking: 3 });
  const total = [0, 1].map((i) => 2 * capacity.minutes.writing[i] + 3 * capacity.minutes.speaking[i]);
  return (
    <section aria-labelledby="full" data-tour="exam-full" className="cover overflow-hidden rounded-2xl px-5 py-6 text-on-cover shadow-raised sm:px-8 sm:py-8">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div>
          <h2 id="full" className="text-2xl font-extrabold tracking-tight">
            Full Academic mock
          </h2>
          <p className="mt-1 text-on-cover-muted">
            {tier === "exam" ? "Four sections in one sitting, about 2 h 45 min." : "The same four sections, made from practice material."}
            {highlighted ? " Suggested by your study plan." : ""}
          </p>
        </div>
        <fieldset data-tour="exam-tier" className="inline-flex max-w-full flex-wrap gap-1 rounded-2xl border border-cover-line bg-black/20 p-1">
          <legend className="sr-only">Kind of attempt</legend>
          {(["exam", "practice"] as const).map((t) => (
            <label key={t} className={cx("inline-flex min-h-10 cursor-pointer items-center rounded-xl px-4 text-sm font-bold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-foil pointer-coarse:min-h-11", tier === t ? "bg-foil text-cover" : "text-on-cover-muted hover:text-on-cover")}>
              <input type="radio" name="tier" value={t} checked={tier === t} onChange={() => setTier(t)} className="sr-only" />
              {t === "exam" ? "Test conditions" : "Practice"}
            </label>
          ))}
        </fieldset>
      </div>
      <ol className="mt-7 grid grid-cols-1 gap-3 md:grid-cols-[minmax(6.5rem,32fr)_minmax(0,60fr)_minmax(0,60fr)_minmax(6rem,14fr)] md:gap-1.5" aria-label="Sections in test order">
        {ORDER.map((s) => (
          <li key={s} className="grid grid-cols-[minmax(0,1fr)_minmax(min-content,1.6fr)] items-center gap-x-4 md:block">
            <span aria-hidden className={cx("block h-3 rounded-sm md:!w-full", FILL[s])} style={{ width: `${(100 * PLANNED[s]) / 60}%` }} />
            <span className="block md:mt-3">
              <span className="block font-bold">{SKILL[s]}</span>
              <span className="block text-sm tabular-nums text-on-cover-muted">
                {PLANNED[s]} min<span className="hidden xl:inline">{s === "speaking" || s === "listening" ? "" : ` · ${SHAPE[s]}`}</span>
              </span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3">
        <button
          type="button"
          disabled={!mode?.available || busy}
          aria-busy={busy || undefined}
          onClick={() => make({ kind: "full" })}
          className="inline-flex min-h-12 items-center rounded-xl bg-foil px-5 text-sm font-bold text-cover transition-[filter] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-cover disabled:cursor-not-allowed disabled:opacity-45"
        >
          {busy ? "Setting up…" : tier === "exam" ? "Set up the mock" : "Set up a practice run"}
        </button>
        <p className="max-w-[60ch] text-sm text-on-cover-muted">
          {mode?.available
            ? tier === "exam"
              ? "Nothing starts yet: you see the sections and the rules first. Results include band estimates."
              : "Marked answers and AI feedback, but no bands: this material is not a checked exam."
            : tier === "exam" && !anyExam
              ? "Test conditions open once complete papers have been checked by an editor: answers, recordings and images. Until then, use Practice."
              : (mode?.reason ?? "Not available at the moment.")}
        </p>
      </div>
      {mode?.available ? (
        <div className="mt-5 max-w-[75ch] border-t border-cover-line pt-4 text-sm text-on-cover-muted">
          <p>
            Reading and Listening are marked as soon as you hand them in. Writing and Speaking are assessed by AI afterwards, about {total[0]}–{total[1]} minutes for all five answers.
          </p>
          {notes.lines.map((n) => (
            <p key={n} className={cx("mt-1", notes.short && "text-on-cover")}>
              {n}
            </p>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function Combine({ can, tier, busy, disabled, make }: { can: ExamSkill[]; tier: ExamTier; busy: boolean; disabled: boolean; make: Make }) {
  const [picked, setPicked] = useState<ExamSkill[]>([]);
  const skills = ORDER.filter((s) => picked.includes(s) && can.includes(s));
  const minutes = skills.reduce((n, s) => n + PLANNED[s], 0);
  return (
    <section aria-labelledby="combine" data-tour="exam-combine">
      <SectionTitle id="combine">Your own combination</SectionTitle>
      {can.length < 2 ? (
        <p className="max-w-prose text-ink-muted">Needs at least two skills with {tier === "exam" ? "checked exam" : "practice"} material. {can.length ? `Only ${SKILL[can[0]]} has it now.` : "None has it now."}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-2 text-sm text-ink-muted">Pick two or three skills. They run in test order.</legend>
            {ORDER.map((s) => {
              const on = skills.includes(s);
              const off = !can.includes(s) || (!on && skills.length >= 3);
              return (
                <label key={s} className={cx("inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-bold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus", on ? "border-primary bg-primary-tint text-ink" : "border-rule-strong/70 bg-surface-raised text-ink", off ? "cursor-not-allowed opacity-50" : "cursor-pointer")}>
                  <input type="checkbox" checked={on} disabled={off} onChange={() => setPicked(on ? picked.filter((x) => x !== s) : [...picked, s])} className="size-4 accent-[var(--primary)]" />
                  {SKILL[s]}
                </label>
              );
            })}
          </fieldset>
          <Button className="self-end" disabled={skills.length < 2 || disabled} busy={busy} onClick={() => make({ kind: "combination", skills })}>
            {skills.length < 2 ? "Set up" : `Set up${tier === "exam" ? `, about ${hours(minutes)}` : ""}`}
          </Button>
        </div>
      )}
    </section>
  );
}

function Types({ data, skill, type, pending, make }: { data: ExamModes; skill?: string; type?: string; pending: boolean; make: Make }) {
  const id = useId();
  const [value, setValue] = useState(data.types.some((t) => t.skill === skill && t.type === type) ? `${skill}.${type}` : "");
  const picked = data.types.find((t) => `${t.skill}.${t.type}` === value);
  return (
    <section aria-labelledby="question-types" data-tour="exam-types" className="scroll-mt-24">
      <SectionTitle id="question-types" aside="Practice only">
        One question type
      </SectionTitle>
      {data.types.length ? (
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-72 sm:max-w-md">
            <Label htmlFor={id}>Question type</Label>
            <Select id={id} value={value} onChange={(e) => setValue(e.target.value)}>
              <option value="">Choose one</option>
              {(["reading", "listening"] as const).map((s) => (
                <optgroup key={s} label={SKILL[s]}>
                  {data.types.filter((t) => t.skill === s).map((t) => (
                    <option key={t.type} value={`${s}.${t.type}`}>
                      {t.name} ({t.questions} questions)
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </div>
          <Button variant={picked && type ? "primary" : "secondary"} disabled={!picked || pending} onClick={() => picked && make({ kind: "question_type", tier: "practice", timing: "timed", skill: picked.skill, type: picked.type })}>
            With a time limit
          </Button>
          <Button disabled={!picked || pending} onClick={() => picked && make({ kind: "question_type", tier: "practice", timing: "untimed", skill: picked.skill, type: picked.type })}>
            Without a limit
          </Button>
        </div>
      ) : (
        <p className="text-ink-muted">No question groups are available.</p>
      )}
    </section>
  );
}

function Adaptive({ mode, busy, disabled, make }: { mode?: ExamMode; busy: boolean; disabled: boolean; make: Make }) {
  return (
    <section aria-labelledby="adaptive">
      <SectionTitle id="adaptive" aside="Practice only">
        Chosen from your results
      </SectionTitle>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <p className="max-w-prose min-w-0 flex-1 basis-72 text-ink-muted">
          {mode?.available ? `Listening and Reading sections with the question types you miss most, and one Writing task${mode.minutes ? `: ${hours(mode.minutes)} in all` : ""}. It changes from one set to the next as your results change, not while you answer.` : (mode?.reason ?? "Not available at the moment.")}
        </p>
        <Button disabled={!mode?.available || disabled} busy={busy} onClick={() => make({ kind: "adaptive", tier: "practice" })}>
          Set up a set for me
        </Button>
      </div>
    </section>
  );
}

/** Exams are Academic only. A General Training learner keeps their choice until they change it here or in Settings. */
function GeneralTraining() {
  const profile = useLearningProfile();
  const save = useSaveLearningProfile();
  if (profile.data?.module !== "General Training" && !save.isSuccess) return null;
  if (save.isSuccess)
    return (
      <div className="mb-6">
        <Notice title="Your study plan now follows IELTS Academic">Your General Training practice and history are unchanged. You can switch back in Settings.</Notice>
      </div>
    );
  return (
    <div className="mb-6">
      <Notice title="These exams are IELTS Academic">
        <p>Your study plan is set to General Training. Listening and Speaking are the same in both tests; Reading and Writing Task 1 are not.</p>
        <Button size="sm" className="mt-3" busy={save.isPending} disabled={save.isPending} onClick={() => save.mutate({ module: "Academic" })}>
          Switch my plan to Academic
        </Button>
        <p className="mt-2 text-ink-muted">Nothing is deleted: your General Training practice and history stay.</p>
        {save.error ? (
          <p role="alert" className="mt-2 text-wrong">
            {messageOf(save.error)}
          </p>
        ) : null}
      </Notice>
    </div>
  );
}
