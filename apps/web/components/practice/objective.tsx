"use client";
import { tabKeys } from "@/lib/tab-keys";
import { AskLink } from "@/components/companion/ask";
import type { PracticeDetail, PracticeSection } from "@atlas/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { BookOpenText, Check, FileText, X as Cross } from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { api, messageOf } from "@/lib/api";
import { type Answers, type Control, controlFor, fromSubmission, groupLabel, inOrder, suggestedMinutes, toSubmission } from "@/lib/practice";
import { useDraft } from "@/lib/use-draft";
import { SourcePages } from "@/components/source-pages";
import { Button, Notice, Tag, cx, WideTable } from "@/components/ui";
import { ExamClock, type ExamMode, ExamHeader, Divider, ExamScreen, FinishButton, PartBanner, QuestionNavigator, VolumeControl } from "@/components/exam/frame";
import { Markable, MarksProvider, NotesButton } from "@/components/exam/highlight";
import { AudioPlayer, OnceAudio } from "./audio";
import { ConfirmDialog, SaveStatus } from "./chrome";

type Item = { id: string; number: number; group: PracticeSection["groups"][number]; section: PracticeSection };

export function flatten(sections: PracticeSection[]) {
  const items: Item[] = [];
  for (const section of sections)
    for (const group of section.groups) for (const it of group.items) items.push({ ...it, group, section });
  return items.sort((a, b) => a.number - b.number);
}

/**
 * Reflow PDF text for reading: single line breaks inside a paragraph become spaces,
 * short title-like lines keep their break. Words are never changed; the original
 * layout is one toggle away.
 */
export function reflow(text: string) {
  const paragraphs = text.replace(/\r/g, "").split(/\n\s*\n+/);
  return paragraphs
    .map((p) => {
      const lines = p.split("\n").map((l) => l.trim()).filter(Boolean);
      let out = "";
      lines.forEach((line, i) => {
        if (i === 0) out = line;
        else {
          const prev = lines[i - 1];
          const keep = prev.length < 48 && /^[A-Z0-9"“(]/.test(line) && !/[,;]$/.test(prev);
          out += keep ? `\n${line}` : ` ${line}`;
        }
      });
      return out.replace(/ {2,}/g, " ");
    })
    .filter(Boolean);
}

export function Passage({ section }: { section: PracticeSection }) {
  const [view, setView] = useState<"text" | "layout" | "pages">(section.passage && !section.source.startsWith("cambridge-") ? "text" : "pages");
  const pages = useMemo(() => {
    if (section.allowed_pages) return section.allowed_pages;
    const list: number[] = [];
    for (let p = section.page; p <= section.end_page; p++) list.push(p);
    return list;
  }, [section.page, section.end_page, section.allowed_pages]);
  return (
    // The pages fill the pane and scroll inside it; a text scrolls with the pane.
    <div className={view === "pages" ? "flex h-full min-h-88 flex-col [@media(max-height:30rem)]:h-auto [@media(max-height:30rem)]:min-h-0 [@media(max-height:30rem)]:flex-row [@media(max-height:30rem)]:flex-wrap [@media(max-height:30rem)]:items-start [@media(max-height:30rem)]:gap-x-3" : undefined}>
      {section.passage ? (
      <fieldset className="mb-4 flex shrink-0 w-fit max-w-full flex-wrap rounded-md border border-rule-strong/60 bg-surface p-0.5 text-sm">
        <legend className="sr-only">Passage view</legend>
        {section.passage ? (
          <>
            <ViewButton active={view === "text"} onClick={() => setView("text")}>
              <BookOpenText aria-hidden className="hidden size-4 sm:block" /> Reading view
            </ViewButton>
            <ViewButton active={view === "layout"} onClick={() => setView("layout")}>
              Original layout
            </ViewButton>
          </>
        ) : null}
        <ViewButton active={view === "pages"} onClick={() => setView("pages")}>
          <FileText aria-hidden className="hidden size-4 sm:block" /> Source pages
        </ViewButton>
      </fieldset>
      ) : null}
      {view === "text" && section.passage ? (
        <Markable block={`passage:${section.id}`}>
          <article className="exam-passage" lang="en">
            {reflow(section.passage).map((p, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: stable paragraph order
              <p key={i} className="whitespace-pre-line">
                {p}
              </p>
            ))}
          </article>
        </Markable>
      ) : null}
      {view === "layout" && section.passage ? <pre className="source-text text-ink">{section.passage}</pre> : null}
      {view === "pages" ? (
        <SourcePages asset={section.asset} pages={pages} label="Source pages" />
      ) : null}
    </div>
  );
}

function ViewButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cx(
        "inline-flex min-h-9 pointer-coarse:min-h-11 items-center gap-1.5 whitespace-nowrap rounded-[5px] px-2.5 text-[0.8125rem] font-bold sm:px-3 sm:text-sm",
        active ? "bg-primary text-on-primary" : "text-ink-muted hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

export function ObjectiveWorkspace({ session }: { session: PracticeDetail }) {
  const sections = useMemo(() => inOrder(session.content as PracticeSection[]), [session.content]);
  const listening = session.skill === "listening";
  const items = useMemo(() => flatten(sections), [sections]);
  const controls = useMemo(() => new Map<string, Control>(items.map((i) => [i.id, controlFor(i.group)])), [items]);
  const router = useRouter();
  const client = useQueryClient();
  const draft = useDraft<Answers>({
    session: session.id,
    initial: fromSubmission(session.submission?.payload),
    serverUpdated: session.submission?.updated ?? null,
    toSubmission: (a) => toSubmission(a, controls),
    enabled: true,
  });
  const mode: ExamMode = session.seconds ? "test" : "practice";
  const [active, setActive] = useState(0);
  const [current, setCurrent] = useState<string | null>(items[0]?.id ?? null);
  const [flagged, setFlagged] = useFlags(session.id);
  const [pane, setPane] = useState<"source" | "questions">(listening ? "questions" : "source");
  const [split, setSplit] = useState(50);
  const [volume, setVolume] = useState(1);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputs = useRef(new Map<string, HTMLElement>());
  const answered = items.filter((i) => draft.value[i.id]?.trim()).length;
  const section = sections[active];
  const area = sections[0]?.area ?? "";
  const exit = listening ? `/listening/${session.selection[0].id}` : `/reading/${session.selection[0].id}`;
  const suggested = listening ? null : suggestedMinutes(area, sections.length);

  function set(id: string, value: string) {
    draft.update((prev) => ({ ...prev, [id]: value }));
  }
  function jump(id: string) {
    const item = items.find((i) => i.id === id);
    if (!item) return;
    const idx = sections.indexOf(item.section);
    if (idx !== active) setActive(idx);
    setCurrent(id);
    setPane("questions");
    requestAnimationFrame(() => {
      const el = inputs.current.get(item.id);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
      el?.focus({ preventScroll: true });
    });
  }
  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await draft.flush().catch(() => undefined);
      await api(`practice/${session.id}/submit`, { method: "POST", body: toSubmission(draft.value, controls) });
      draft.clearBackup();
      await client.invalidateQueries({ queryKey: ["session", session.id] });
      client.invalidateQueries({ queryKey: ["history"] });
      client.invalidateQueries({ queryKey: ["progress"] });
      setConfirming(false);
      router.refresh();
    } catch (e) {
      setError(messageOf(e));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }
  // Test conditions: when the time ends the answers are handed in, as in the test.
  const expire = useRef<() => void>(() => {});
  expire.current = () => {
    if (answered > 0) void submit();
    else client.invalidateQueries({ queryKey: ["session", session.id] });
  };

  // One exercise on its own is not always part 1: in Listening its question numbers say which part it is.
  const partName = (s: (typeof sections)[number], i: number) =>
    sections.length > 1 ? `Part ${i + 1}` : listening ? `Part ${Math.max(1, Math.ceil(Number(s.groups[0]?.first ?? 1) / 10))}` : "Passage";
  const parts = sections.map((s, i) => ({
    key: s.id,
    label: partName(s, i),
    items: items.filter((it) => it.section === s).map((it) => ({ id: it.id, number: it.number, answered: !!draft.value[it.id]?.trim() })),
  }));
  const first = section?.groups[0]?.first;
  const last = section?.groups.at(-1)?.last;

  return (
    <MarksProvider session={session.id}>
      <ExamScreen label={listening ? "Listening test screen" : "Reading test screen"}>
        <ExamHeader
          context={listening ? "Listening" : area.replace(/ passage$/i, "") || "Reading"}
          detail={`${items.length} questions`}
          mode={mode}
          exitHref={exit}
          clock={
            <ExamClock
              started={session.started}
              seconds={session.seconds ?? (suggested ? suggested * 60 : null)}
              mode={mode}
              onExpire={() => expire.current()}
            />
          }
          tools={
            <>
              {listening ? <VolumeControl onChange={setVolume} /> : null}
              <NotesButton />
            </>
          }
        />
        <PartBanner part={section ? partName(section, active) : "Part 1"}>
          {listening
            ? `Listen and answer questions ${first}–${last}.`
            : `Read the text and answer questions ${first}–${last}.`}
        </PartBanner>
        {listening && section.audio ? (
          // One player for both panes, so switching panes on a phone never interrupts the recording.
          <div data-tour="exam-audio" className="shrink-0 border-b border-exam-rule bg-exam-surface px-3 py-2 sm:px-4">
            {mode === "test" ? (
              <OnceAudio key={section.audio} session={session.id} asset={section.audio} label={sections.length > 1 ? `Recording ${active + 1}` : "the recording"} volume={volume} />
            ) : (
              <AudioPlayer key={section.audio} asset={section.audio} label={sections.length > 1 ? `Recording ${active + 1}` : "the recording"} volume={volume} />
            )}
          </div>
        ) : null}
        <div role="tablist" onKeyDown={tabKeys} aria-label="Workspace panes" className="flex shrink-0 border-b border-exam-rule bg-exam-surface lg:hidden">
          {(["source", "questions"] as const).map((p) => (
            <button
              key={p}
              data-tour={p === "source" ? "exam-tab-source" : "exam-tab-questions"}
              role="tab"
              type="button"
              aria-selected={pane === p} tabIndex={pane === p ? 0 : -1}
              onClick={() => setPane(p)}
              className={cx("min-h-11 flex-1 border-b-2 text-sm font-bold", pane === p ? "border-exam-accent text-exam-ink" : "border-transparent text-exam-muted")}
            >
              {p === "source" ? (listening ? "Audio and pages" : "Passage") : `Questions · ${answered}/${items.length}`}
            </button>
          ))}
        </div>
        <div className="exam-content flex min-h-0 flex-1" style={{ "--split": `${split}%` } as React.CSSProperties}>
          <section
            aria-label={listening ? "Audio and source pages" : "Passage"}
            data-tour="exam-passage"
            className={cx(
              "relative min-h-0 w-full overflow-y-auto px-4 py-5 sm:px-6 lg:block lg:w-[var(--split)] lg:shrink-0 lg:px-8",
              pane === "source" ? "block" : "hidden",
            )}
          >
            <Passage key={section.id} section={section} />
          </section>
          <Divider value={split} onChange={setSplit} />
          <section
            aria-label="Questions"
            data-tour="exam-questions"
            onFocusCapture={(e) => {
              const id = (e.target as HTMLElement).closest<HTMLElement>("[data-item]")?.dataset.item;
              if (id) setCurrent(id);
            }}
            className={cx("relative min-h-0 w-full overflow-y-auto px-4 py-5 sm:px-6 lg:block lg:flex-1 lg:px-8", pane === "questions" ? "block" : "hidden")}
          >
            {draft.recovered ? (
              <div className="mb-4">
                <Notice tone="warn" title="Recovered unsaved answers">
                  This device had newer answers than the server. They have been restored and will be saved now.
                </Notice>
              </div>
            ) : null}
            <div className="space-y-8">
              {section.groups.map((group) => (
                <QuestionGroup
                  key={group.id}
                  group={group}
                  control={controlFor(group)}
                  answers={draft.value}
                  onChange={set}
                  current={current}
                  register={(id, el) => (el ? inputs.current.set(id, el) : inputs.current.delete(id))}
                  collapsed={listening}
                />
              ))}
            </div>
          </section>
        </div>
        <QuestionNavigator
          parts={parts}
          current={current}
          flagged={flagged}
          onJump={jump}
          onToggleFlag={(id) => setFlagged(id)}
          finish={
            <FinishButton disabled={answered === 0 || busy} onClick={() => setConfirming(true)}>
              Submit answers
            </FinishButton>
          }
          status={
            <>
              <span className="tabular-nums">
                <strong className="text-exam-ink">{answered}</strong> of {items.length} answered
              </span>
              {flagged.size ? <span className="tabular-nums">{flagged.size} marked for review</span> : null}
              <SaveStatus state={draft.state} savedAt={draft.savedAt} />
              {error ? (
                <span role="alert" className="text-wrong">
                  {error}
                </span>
              ) : null}
            </>
          }
        />
        <ConfirmDialog
          open={confirming}
          title="Submit your answers?"
          confirm="Submit and see results"
          busy={busy}
          onConfirm={submit}
          onClose={() => setConfirming(false)}
        >
          <p>
            {answered} of {items.length} questions answered.
            {answered < items.length ? ` ${items.length - answered} unanswered questions will count as incorrect.` : ""}
            {flagged.size ? ` ${flagged.size} still marked for review.` : ""} Answers are compared with the published keys after you submit.
          </p>
        </ConfirmDialog>
      </ExamScreen>
    </MarksProvider>
  );
}

/** Questions marked for review, kept on this device for the session. */
function useFlags(session: string): [Set<string>, (id: string) => void] {
  const key = `atlas-flags:${session}`;
  const [flags, setFlags] = useState<Set<string>>(new Set());
  useEffect(() => {
    try {
      setFlags(new Set(JSON.parse(localStorage.getItem(key) ?? "[]")));
    } catch {}
  }, [key]);
  const toggle = (id: string) =>
    setFlags((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        localStorage.setItem(key, JSON.stringify([...next]));
      } catch {}
      return next;
    });
  return [flags, toggle];
}

export function QuestionGroup({
  group,
  control,
  answers,
  onChange,
  register,
  collapsed,
  current,
}: {
  collapsed?: boolean;
  group: PracticeSection["groups"][number];
  control: Control;
  answers: Answers;
  onChange: (id: string, value: string) => void;
  register: (id: string, el: HTMLElement | null) => void;
  current: string | null;
}) {
  return (
    <section aria-labelledby={`g-${group.id}`}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`g-${group.id}`} className="text-[1rem] font-bold text-exam-ink">
          Questions {group.first}
          {group.last !== group.first ? `–${group.last}` : ""}
        </h2>
        <span className="text-sm text-exam-muted">{groupLabel(group)}</span>
      </div>
      {/* Reading statements live in this text, so it opens by default there; for Listening the page images carry the form. */}
      <details className="group mb-3 border border-exam-rule bg-exam-surface" open={!collapsed}>
        <summary className="disclose min-h-10 cursor-pointer px-3 text-sm font-bold text-exam-muted">
          <span className="group-open:hidden">Show instructions and items</span>
          <span className="hidden group-open:inline">Instructions and questions</span>
        </summary>
        <Markable block={`group:${group.id}`} className="whitespace-pre-line border-t border-exam-rule px-3 py-3 text-[0.9375rem] leading-relaxed text-exam-ink">
          {tidySource(group.instructions_and_items)}
        </Markable>
      </details>
      {control.kind === "text" ? (
        <p className="mb-2 text-xs text-exam-muted">
          Type each answer as the source asks. If a list or option text is not shown above, use the Source pages view.
        </p>
      ) : null}
      <ol className="divide-y divide-exam-rule border-y border-exam-rule">
        {group.items.map((item) => (
          <li key={item.id} data-item={item.id} className={cx("flex flex-wrap items-center gap-x-4 gap-y-2 px-1 py-2.5", current === item.id && "bg-exam-bar/60")}>
            <span className={cx("inline-flex size-9 shrink-0 items-center justify-center border text-sm font-bold tabular-nums", current === item.id ? "border-exam-accent bg-exam-accent text-exam-on-accent" : "border-exam-rule-strong")}>
              {item.number}
            </span>
            {control.kind === "labels" ? (
              <fieldset className="flex flex-wrap gap-1.5">
                <legend className="sr-only">Question {item.number}</legend>
                {control.options.map((option, i) => {
                  const checked = (answers[item.id] ?? "").toUpperCase() === option;
                  return (
                    <label
                      key={option}
                      className={cx(
                        "inline-flex min-h-10 cursor-pointer items-center gap-2 border px-3 text-sm font-bold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-exam-accent",
                        checked ? "border-exam-accent bg-exam-accent text-exam-on-accent" : "border-exam-rule-strong bg-exam-surface text-exam-ink hover:border-exam-accent",
                      )}
                    >
                      <input
                        ref={i === 0 ? (el) => register(item.id, el) : undefined}
                        type="radio"
                        name={item.id}
                        value={option}
                        checked={checked}
                        onChange={() => onChange(item.id, option)}
                        className="sr-only"
                      />
                      {option}
                    </label>
                  );
                })}
                {answers[item.id] ? (
                  <button type="button" onClick={() => onChange(item.id, "")} className="min-h-10 px-2 text-sm text-exam-muted underline-offset-4 hover:underline">
                    Clear
                  </button>
                ) : null}
              </fieldset>
            ) : (
              <input
                ref={(el) => register(item.id, el)}
                aria-label={`Answer for question ${item.number}`}
                value={answers[item.id] ?? ""}
                onChange={(e) => onChange(item.id, e.target.value)}
                placeholder={control.hint}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                maxLength={256}
                className="min-h-10 min-w-0 flex-1 border border-exam-rule-strong bg-exam-surface px-3 text-base text-exam-ink placeholder:text-exam-muted/80 focus-visible:border-exam-accent"
              />
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Scored review of a completed objective session. */
export function ObjectiveReview({ session }: { session: PracticeDetail }) {
  const sections = inOrder(session.content as PracticeSection[]);
  const listening = session.skill === "listening";
  const items = flatten(sections);
  const result = session.submission?.result;
  const [active, setActive] = useState(0);
  if (!result) return <Notice tone="warn">This session has no scored submission.</Notice>;
  const byId = new Map(result.details.map((d) => [d.id, d]));
  const unanswered = result.details.filter((d) => !d.input).length;
  const wrong = result.details.filter((d) => d.input && !d.correct).length;
  const section = sections[active];
  return (
    <div className="space-y-8">
      <section aria-labelledby="score" data-tour="score" className="flex flex-wrap items-end gap-x-10 gap-y-4 rounded-2xl border border-rule bg-surface-raised px-5 py-5 shadow-1">
        <div>
          <h2 id="score" className="text-sm font-bold text-ink-muted">
            Raw score
          </h2>
          <p className=" text-4xl font-extrabold tracking-tight tabular-nums text-ink">
            {result.raw}
            <span className="text-2xl text-ink-muted"> / {result.maximum}</span>
          </p>
        </div>
        <dl className="grid grid-cols-3 gap-x-8 text-sm">
          <dt className="text-ink-muted">Correct</dt>
          <dt className="text-ink-muted">Incorrect</dt>
          <dt className="text-ink-muted">Unanswered</dt>
          <dd className="text-xl font-bold tabular-nums">{result.raw}</dd>
          <dd className="text-xl font-bold tabular-nums">{wrong}</dd>
          <dd className="text-xl font-bold tabular-nums">{unanswered}</dd>
        </dl>
        <p className="max-w-sm text-sm text-ink-muted">
          Compared with the published answer keys. IELTS Atlas does not convert raw scores into bands.
        </p>
      </section>
      <section aria-labelledby="positions" data-tour="answers">
        <h2 id="positions" className="mb-3 font-bold">
          Every answer
        </h2>
        <WideTable label="Your answers">
          <table className="w-full border-collapse text-sm [overflow-wrap:anywhere] sm:min-w-[36rem]">
            <thead>
              <tr className="border-b border-rule-strong/60 text-left text-xs text-ink-muted">
                <th scope="col" className="py-2 pr-3 font-bold whitespace-nowrap">No.</th>
                <th scope="col" className="py-2 pr-3 font-bold">Result</th>
                <th scope="col" className="py-2 pr-3 font-bold">Your answer</th>
                <th scope="col" className="py-2 pr-3 font-bold">Accepted answer</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const d = byId.get(item.id);
                const input = d?.input ? (Array.isArray(d.input.value) ? d.input.value.join(", ") : String(d.input.value)) : null;
                return (
                  <Fragment key={item.id}>
                    <tr className={cx("border-b border-rule align-top", d?.explanation && "border-b-0")}>
                      <td className="py-2.5 pr-3 font-bold tabular-nums">{item.number}</td>
                      <td className="py-2.5 pr-3">
                        {!input ? (
                          <Tag>Not answered</Tag>
                        ) : d?.correct ? (
                          <Tag tone="correct">
                            <Check aria-hidden className="size-3.5" /> Correct
                          </Tag>
                        ) : (
                          <Tag tone="wrong">
                            <Cross aria-hidden className="size-3.5" /> Incorrect
                          </Tag>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">{input ?? <span className="text-ink-muted">—</span>}</td>
                      <td className="py-2.5 pr-3">
                        <span className="whitespace-pre-line">{readableKey(d?.answer ?? "", controlFor(item.group))}</span>
                        {d && !d.correct && session.status === "completed" ? (
                          <AskLink about={{ type: "practice", id: session.id, item: item.id }} of={`${item.number}`} className="ml-3 -my-2">
                            Explain
                          </AskLink>
                        ) : null}
                      </td>
                    </tr>
                    {d?.explanation ? (
                      <tr data-tour="answer-why" className="border-b border-rule">
                        <td />
                        <td colSpan={3} className="pb-3 pr-3 text-ink-muted">
                          <span className="font-bold text-ink">Explanation: </span>
                          {d.explanation}
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </WideTable>
      </section>
      {listening && result.transcripts.length ? (
        <section aria-labelledby="transcripts">
          <h2 id="transcripts" className="mb-3 font-bold">
            Transcript
          </h2>
          {result.transcripts.map((t) => (
            <details key={t.id} className="rounded-md border border-rule bg-surface">
              <summary className="disclose min-h-11 cursor-pointer px-4 py-2.5 text-sm font-bold">Show the transcript</summary>
              <pre className="source-text border-t border-rule px-4 py-3">{t.transcript.trim()}</pre>
            </details>
          ))}
        </section>
      ) : null}
      <section aria-labelledby="source-review" data-tour="results-source">
        <h2 id="source-review" className="mb-3 font-bold">
          {listening ? "Recording and question pages" : "Passages"}
        </h2>
        {sections.length > 1 ? (
          <div className="mb-4 flex flex-wrap gap-1">
            {sections.map((s, i) => (
              <Button key={s.id} size="sm" variant={i === active ? "primary" : "secondary"} onClick={() => setActive(i)}>
                Passage {i + 1}
              </Button>
            ))}
          </div>
        ) : null}
        {listening && section.audio ? (
          <div className="mb-6">
            <AudioPlayer asset={section.audio} label="Recording" />
          </div>
        ) : null}
        <Passage key={section.id} section={section} />
      </section>
    </div>
  );
}

export const sessionMinutes = suggestedMinutes;

const keyLabels: Record<string, string> = { T: "TRUE", F: "FALSE", NG: "NOT GIVEN", Y: "YES", N: "NO" };
/** Answer keys abbreviate label answers (T, F, NG); show them as the options the learner saw. */
export function readableKey(answer: string, control: Control) {
  const a = answer.trim();
  if (control.kind !== "labels") return a;
  return keyLabels[a.toUpperCase()] ?? a;
}

/** PDF text keeps its column indentation; drop it and collapse blank runs without changing any words. */
function tidySource(text: string) {
  return text
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
