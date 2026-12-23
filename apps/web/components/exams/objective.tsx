"use client";
import { tabKeys } from "@/lib/tab-keys";
import type { PracticeSection } from "@atlas/contracts";
import { useMemo, useRef, useState } from "react";
import { type Answers, type Control, controlFor, fromSubmission, inOrder, toSubmission } from "@/lib/practice";
import { useExamDraft, useHandIn } from "@/lib/exams";
import { cx } from "@/components/ui";
import { Divider, ExamClock, ExamHeader, ExamScreen, FinishButton, PartBanner, QuestionNavigator, VolumeControl } from "@/components/exam/frame";
import { MarksProvider, NotesButton } from "@/components/exam/highlight";
import { AudioPlayer } from "@/components/practice/audio";
import { ConfirmDialog } from "@/components/practice/chrome";
import { flatten, Passage, QuestionGroup } from "@/components/practice/objective";
import { ExamRecording } from "./recording";
import { DraftNotices, SaveLine, TIMING, type Workspace } from "./shared";

type Part = { key: string; label: string; section: PracticeSection; groups: PracticeSection["groups"] };
/** A Reading part is a passage. A complete Listening test in one recording is shown as its four parts of ten. */
function partsOf(sections: PracticeSection[], listening: boolean): Part[] {
  const out: Part[] = [];
  for (const section of sections) {
    const whole = listening && section.groups.length > 0 && section.groups[0].first === 1 && (section.groups.at(-1)?.last ?? 0) === 40;
    if (!whole) out.push({ key: section.id, label: "", section, groups: section.groups });
    else
      for (let n = 0; n < 4; n++) {
        const groups = section.groups.filter((g) => Math.floor((g.first - 1) / 10) === n);
        if (groups.length) out.push({ key: `${section.id}:${n}`, label: "", section, groups });
      }
  }
  return out.map((p, i) => ({ ...p, label: `Part ${i + 1}` }));
}

const CHECK = 120;
/** When the recording ended on this device, so a reload does not restart the checking time. */
const checkKey = (practice: string) => `atlas-exam-check:${practice}`;
function readCheck(practice: string): number | null {
  try {
    return Number(localStorage.getItem(checkKey(practice))) || null;
  } catch {
    return null;
  }
}

export function ObjectiveExam({ exam, active, clock, refresh }: Workspace) {
  const listening = active.skill === "listening";
  const strict = exam.timing === "strict";
  const sections = useMemo(() => (listening ? active.content.sections : inOrder(active.content.sections)), [active.content.sections, listening]);
  const items = useMemo(() => flatten(sections), [sections]);
  const controls = useMemo(() => new Map<string, Control>(items.map((i) => [i.id, controlFor(i.group)])), [items]);
  const parts = useMemo(() => partsOf(sections, listening), [sections, listening]);
  const draft = useExamDraft<Answers>({ exam: exam.id, active, initial: fromSubmission(active.payload), toPayload: (a) => toSubmission(a, controls), onClosed: refresh });
  const { handIn, busy, error } = useHandIn(exam.id, active, draft);

  const known = items.some((i) => i.id === draft.progress.current) ? (draft.progress.current as string) : (items[0]?.id ?? null);
  const [current, setCurrent] = useState<string | null>(known);
  const partOf = (id: string | null) => Math.max(0, parts.findIndex((p) => p.groups.some((g) => g.items.some((i) => i.id === id))));
  const [at, setAt] = useState(partOf(known));
  const [pane, setPane] = useState<"source" | "questions">(listening ? "questions" : "source");
  const [split, setSplit] = useState(50);
  const [volume, setVolume] = useState(1);
  const [confirming, setConfirming] = useState(false);
  const [checking, setChecking] = useState<number | null>(() => (strict && listening && active.progress.heard?.ended ? (readCheck(active.practice) ?? Date.now()) : null));
  const inputs = useRef(new Map<string, HTMLElement>());

  const flagged = new Set(draft.progress.flags ?? []);
  const has = (id: string) => Boolean(draft.value[id]?.trim());
  const answered = items.filter((i) => has(i.id)).length;
  const part = parts[at];
  const first = part.groups[0]?.first;
  const last = part.groups.at(-1)?.last;

  const focus = (id: string) => {
    setCurrent(id);
    if (id !== draft.progress.current) draft.move({ current: id });
  };
  function jump(id: string) {
    setAt(partOf(id));
    focus(id);
    setPane("questions");
    requestAnimationFrame(() => {
      const el = inputs.current.get(id);
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el?.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
      el?.focus({ preventScroll: true });
    });
  }
  const flag = (id: string) => draft.move({ flags: flagged.has(id) ? [...flagged].filter((x) => x !== id) : [...flagged, id] });

  // Listening: the recording sets the pace, then two minutes to check. The server's own limit still applies.
  const serverEnds = clock.seconds === null ? null : Date.parse(clock.started) + clock.seconds * 1000;
  const time =
    listening && strict
      ? checking !== null
        ? { started: new Date(checking).toISOString(), seconds: serverEnds ? Math.min(CHECK, (serverEnds - checking) / 1000) : CHECK }
        : null
      : clock;

  return (
    <MarksProvider session={active.practice}>
      <ExamScreen label={listening ? "Listening exam" : "Reading exam"}>
        <ExamHeader
          context={listening ? "Listening" : "Academic Reading"}
          detail={`${items.length} questions`}
          mode={strict ? "test" : "practice"}
          modeLabel={TIMING[exam.timing]}
          leaveLabel={clock.seconds === null ? "Leave (your answers are kept)" : "Leave (your answers are kept, the time keeps running)"}
          exitHref="/exams"
          clock={
            time ? (
              <ExamClock started={time.started} seconds={time.seconds} mode={clock.seconds === null ? "practice" : "test"} onExpire={() => void handIn(true)} />
            ) : (
              <span className="px-3 text-sm font-bold text-exam-ink">2 minutes to check after the recording</span>
            )
          }
          tools={
            <>
              {listening ? <VolumeControl onChange={setVolume} /> : null}
              <NotesButton />
            </>
          }
        />
        <PartBanner part={part.label}>
          {listening ? `Listen and answer questions ${first}–${last}.` : `Read the text and answer questions ${first}–${last}.`}
        </PartBanner>
        {listening ? (
          <div className="shrink-0 border-b border-exam-rule bg-exam-surface px-3 py-2 sm:px-4">
            {strict ? (
              <ExamRecording
                clips={active.content.recordings}
                heard={draft.progress.heard}
                volume={volume}
                onHeard={(heard, lazy) => draft.move({ heard }, lazy)}
                onEnded={() => {
                  const now = Date.now();
                  try {
                    localStorage.setItem(checkKey(active.practice), String(now));
                  } catch {}
                  setChecking(now);
                }}
              />
            ) : part.section.audio ? (
              <AudioPlayer key={part.section.audio} asset={part.section.audio} label={active.content.recordings.length > 1 ? part.label : "the recording"} volume={volume} />
            ) : null}
          </div>
        ) : null}
        <div role="tablist" onKeyDown={tabKeys} aria-label="Workspace panes" className="flex shrink-0 border-b border-exam-rule bg-exam-surface lg:hidden">
          {(["source", "questions"] as const).map((p) => (
            <button
              key={p}
              role="tab"
              type="button"
              aria-selected={pane === p} tabIndex={pane === p ? 0 : -1}
              onClick={() => setPane(p)}
              className={cx("min-h-11 flex-1 border-b-2 text-sm font-bold", pane === p ? "border-exam-accent text-exam-ink" : "border-transparent text-exam-muted")}
            >
              {p === "source" ? (listening ? "Question paper" : "Passage") : `Questions · ${answered}/${items.length}`}
            </button>
          ))}
        </div>
        <div className="exam-content flex min-h-0 flex-1" style={{ "--split": `${split}%` } as React.CSSProperties}>
          <section
            // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling pane must be reachable by keyboard
            tabIndex={0}
            aria-label={listening ? "Question paper" : "Passage"}
            className={cx("relative min-h-0 w-full overflow-y-auto px-4 py-5 sm:px-6 lg:block lg:w-[var(--split)] lg:shrink-0 lg:px-8", pane === "source" ? "block" : "hidden")}
          >
            <Passage key={part.section.id} section={part.section} />
          </section>
          <Divider value={split} onChange={setSplit} />
          <section
            aria-label="Questions"
            onFocusCapture={(e) => {
              const id = (e.target as HTMLElement).closest<HTMLElement>("[data-item]")?.dataset.item;
              if (id && id !== current) focus(id);
            }}
            className={cx("relative min-h-0 w-full overflow-y-auto px-4 py-5 sm:px-6 lg:block lg:flex-1 lg:px-8", pane === "questions" ? "block" : "hidden")}
          >
            <DraftNotices draft={draft} noun="answers" />
            <div className="space-y-8">
              {part.groups.map((group) => (
                <QuestionGroup
                  key={group.id}
                  group={group}
                  control={controlFor(group)}
                  answers={draft.value}
                  onChange={(id, v) => draft.update((prev) => ({ ...prev, [id]: v }))}
                  current={current}
                  register={(id, el) => (el ? inputs.current.set(id, el) : inputs.current.delete(id))}
                  collapsed={listening}
                />
              ))}
            </div>
          </section>
        </div>
        <QuestionNavigator
          parts={parts.map((p) => ({ key: p.key, label: p.label, items: p.groups.flatMap((g) => g.items).map((i) => ({ id: i.id, number: i.number, answered: has(i.id) })) }))}
          current={current}
          flagged={flagged}
          onJump={jump}
          onToggleFlag={flag}
          finish={
            <FinishButton disabled={busy} onClick={() => setConfirming(true)}>
              {busy ? "Handing in…" : "Hand in"}
            </FinishButton>
          }
          status={
            <>
              <span className="tabular-nums">
                <strong className="text-exam-ink">{answered}</strong> of {items.length} answered
              </span>
              {flagged.size ? <span className="tabular-nums">{flagged.size} marked for review</span> : null}
              <SaveLine draft={draft} error={error} />
            </>
          }
        />
        <ConfirmDialog open={confirming} title={`Hand in ${listening ? "Listening" : "Reading"}?`} confirm="Hand in section" busy={busy} onConfirm={() => void handIn().then(() => setConfirming(false))} onClose={() => setConfirming(false)}>
          <p>
            {answered === items.length ? `All ${items.length} questions are answered.` : `${items.length - answered} of ${items.length} questions have no answer. They will count as incorrect.`}
            {flagged.size ? ` ${flagged.size} still marked for review.` : ""} You cannot come back to this section.
          </p>
        </ConfirmDialog>
      </ExamScreen>
    </MarksProvider>
  );
}
