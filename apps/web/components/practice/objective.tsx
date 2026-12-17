"use client";
import type { PracticeDetail, PracticeSection } from "@atlas/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { BookOpenText, Check, FileText, X as Cross } from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useMemo, useRef, useState } from "react";
import { api, messageOf } from "@/lib/api";
import { type Answers, type Control, controlFor, fromSubmission, groupLabel, inOrder, suggestedMinutes, toSubmission } from "@/lib/practice";
import { useDraft } from "@/lib/use-draft";
import { Plate } from "@/components/plate";
import { Button, Notice, Tag, cx } from "@/components/ui";
import { AudioPlayer } from "./audio";
import { ConfirmDialog, SaveStatus, StudyTimer, WorkspaceBar } from "./chrome";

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
  const [view, setView] = useState<"text" | "layout" | "pages">(section.passage ? "text" : "pages");
  const pages = useMemo(() => {
    const list: number[] = [];
    for (let p = section.page; p <= section.end_page; p++) list.push(p);
    return list;
  }, [section.page, section.end_page]);
  return (
    <div>
      {section.passage ? (
      <fieldset className="mb-4 inline-flex rounded-md border border-rule-strong/60 bg-surface p-0.5 text-sm">
        <legend className="sr-only">Passage view</legend>
        {section.passage ? (
          <>
            <ViewButton active={view === "text"} onClick={() => setView("text")}>
              <BookOpenText aria-hidden className="size-4" /> Reading view
            </ViewButton>
            <ViewButton active={view === "layout"} onClick={() => setView("layout")}>
              Original layout
            </ViewButton>
          </>
        ) : null}
        <ViewButton active={view === "pages"} onClick={() => setView("pages")}>
          <FileText aria-hidden className="size-4" /> Source pages
        </ViewButton>
      </fieldset>
      ) : null}
      {view === "text" && section.passage ? (
        <article className="prose-reading text-ink" lang="en">
          {reflow(section.passage).map((p, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: stable paragraph order
            <p key={i} className="whitespace-pre-line">
              {p}
            </p>
          ))}
        </article>
      ) : null}
      {view === "layout" && section.passage ? <pre className="source-text text-ink">{section.passage}</pre> : null}
      {view === "pages" ? (
        <div className="space-y-4">
          {pages.map((p) => (
            <Plate key={p} asset={section.asset} page={p} alt={`Source page ${p}`} caption={`Source page ${p}`} />
          ))}
        </div>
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
        "inline-flex min-h-9 pointer-coarse:min-h-11 items-center gap-1.5 rounded-[5px] px-3 font-bold",
        active ? "bg-shell text-on-shell dark:bg-primary dark:text-on-primary" : "text-ink-muted hover:text-ink",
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
  const [active, setActive] = useState(0);
  const [pane, setPane] = useState<"source" | "questions">(listening ? "questions" : "source");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputs = useRef(new Map<string, HTMLElement>());
  const answered = items.filter((i) => draft.value[i.id]?.trim()).length;
  const section = sections[active];
  const area = sections[0]?.area ?? "";
  const exit = listening ? `/listening/${session.selection[0].id}` : `/reading/${session.selection[0].id}`;

  function set(id: string, value: string) {
    draft.update((prev) => ({ ...prev, [id]: value }));
  }
  function jump(item: Item) {
    const idx = sections.indexOf(item.section);
    if (idx !== active) setActive(idx);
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

  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <WorkspaceBar
        title={listening ? "Listening practice" : `${area} practice`}
        detail={`${items.length} answer positions · answers are scored after you submit`}
        exitHref={exit}
        timer={<StudyTimer started={session.started} minutes={listening ? null : suggestedMinutes(area, sections.length)} />}
      />
      {sections.length > 1 ? (
        <nav aria-label="Passages" className="border-b border-rule bg-surface">
          <div className="mx-auto flex max-w-[1600px] gap-1 overflow-x-auto px-3 sm:px-5">
            {sections.map((s, i) => (
              <button
                key={s.id}
                type="button"
                aria-current={i === active ? "true" : undefined}
                onClick={() => setActive(i)}
                className={cx(
                  "min-h-11 shrink-0 border-b-2 px-3 text-sm font-bold",
                  i === active ? "border-primary text-ink" : "border-transparent text-ink-muted hover:text-ink",
                )}
              >
                {listening ? "Recording" : "Passage"} {i + 1}{" "}
                <span className="font-normal text-ink-muted">
                  · {s.groups[0]?.first}–{s.groups.at(-1)?.last}
                </span>
              </button>
            ))}
          </div>
        </nav>
      ) : null}
      {listening && section.audio ? (
        // One player for both panes, so switching panes on a phone never interrupts the recording.
        <div className="border-b border-rule bg-paper">
          <div className="mx-auto max-w-[1600px] px-3 py-3 sm:px-5">
            <AudioPlayer key={section.audio} asset={section.audio} label={listening && sections.length > 1 ? `Recording ${active + 1}` : "the recording"} />
          </div>
        </div>
      ) : null}
      <div className="border-b border-rule bg-surface lg:hidden">
        <div role="tablist" aria-label="Workspace panes" className="flex">
          {(["source", "questions"] as const).map((p) => (
            <button
              key={p}
              role="tab"
              type="button"
              aria-selected={pane === p}
              onClick={() => setPane(p)}
              className={cx("min-h-11 flex-1 border-b-2 text-sm font-bold", pane === p ? "border-primary text-ink" : "border-transparent text-ink-muted")}
            >
              {p === "source" ? (listening ? "Audio and pages" : "Passage") : `Questions · ${answered}/${items.length}`}
            </button>
          ))}
        </div>
      </div>
      <div className="mx-auto grid w-full max-w-[1600px] flex-1 lg:grid-cols-2">
        <section
          aria-label={listening ? "Audio and source pages" : "Passage"}
          className={cx(
            "border-rule px-4 py-6 sm:px-6 lg:block lg:max-h-[calc(100dvh-10rem)] lg:overflow-y-auto lg:border-r lg:px-8",
            pane === "source" ? "block" : "hidden",
          )}
        >
          <Passage key={section.id} section={section} />
        </section>
        <section
          aria-label="Questions"
          className={cx("px-4 py-6 sm:px-6 lg:block lg:max-h-[calc(100dvh-10rem)] lg:overflow-y-auto lg:px-8", pane === "questions" ? "block" : "hidden")}
        >
          {draft.recovered ? (
            <div className="mb-4">
              <Notice tone="warn" title="Recovered unsaved answers">
                This device had newer answers than the server. They have been restored and will be saved now.
              </Notice>
            </div>
          ) : null}
          <div className="space-y-10">
            {section.groups.map((group) => (
              <QuestionGroup
                key={group.id}
                group={group}
                control={controlFor(group)}
                answers={draft.value}
                onChange={set}
                register={(id, el) => (el ? inputs.current.set(id, el) : inputs.current.delete(id))}
                collapsed={listening}
              />
            ))}
          </div>
        </section>
      </div>
      <footer className="sticky bottom-0 z-10 border-t border-rule bg-surface pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-[1600px] flex-col gap-2 px-3 py-2 sm:px-5 md:flex-row md:items-center">
          <nav aria-label="Question numbers" className="flex min-w-0 flex-1 gap-1 overflow-x-auto pb-1">
            {items.map((item) => {
              const done = !!draft.value[item.id]?.trim();
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => jump(item)}
                  aria-label={`Question ${item.number}, ${done ? "answered" : "not answered"}`}
                  className={cx(
                    "relative inline-flex size-9 pointer-coarse:size-11 shrink-0 items-center justify-center rounded-sm border text-xs font-bold tabular-nums",
                    done ? "border-primary bg-primary text-on-primary" : "border-rule-strong/70 bg-surface text-ink",
                  )}
                >
                  {item.number}
                  {done ? null : <span aria-hidden className="absolute inset-x-2 bottom-1 h-px bg-rule-strong/60" />}
                </button>
              );
            })}
          </nav>
          <div className="flex items-center gap-3">
            <span className="text-sm tabular-nums text-ink-muted">
              <strong className="text-ink">{answered}</strong> of {items.length} answered
            </span>
            <SaveStatus state={draft.state} savedAt={draft.savedAt} />
            {error ? (
              <span role="alert" className="text-sm text-wrong">
                {error}
              </span>
            ) : null}
            <Button variant="primary" className="ml-auto" disabled={answered === 0} onClick={() => setConfirming(true)}>
              Submit answers
            </Button>
          </div>
        </div>
      </footer>
      <ConfirmDialog
        open={confirming}
        title="Submit your answers?"
        confirm="Submit and see results"
        busy={busy}
        onConfirm={submit}
        onClose={() => setConfirming(false)}
      >
        <p>
          {answered} of {items.length} positions answered.
          {answered < items.length ? ` ${items.length - answered} unanswered positions will count as incorrect.` : ""}{" "}
          Answers are compared with the published keys after you submit.
        </p>
      </ConfirmDialog>
    </div>
  );
}

function QuestionGroup({
  group,
  control,
  answers,
  onChange,
  register,
  collapsed,
}: {
  collapsed?: boolean;
  group: PracticeSection["groups"][number];
  control: Control;
  answers: Answers;
  onChange: (id: string, value: string) => void;
  register: (id: string, el: HTMLElement | null) => void;
}) {
  return (
    <section aria-labelledby={`g-${group.id}`}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-shell/70 pb-2 dark:border-rule-strong">
        <h3 id={`g-${group.id}`} className="font-bold text-ink">
          Questions {group.first}
          {group.last !== group.first ? `–${group.last}` : ""}
        </h3>
        <span className="text-sm text-ink-muted">{groupLabel(group)}</span>
      </div>
      {/* Reading statements live in this text, so it opens by default there; for Listening the page images carry the form. */}
      <details className="group mb-4 rounded-md border border-rule bg-surface" open={!collapsed}>
        <summary className="flex min-h-10 cursor-pointer items-center px-3 text-sm font-bold text-ink-muted marker:content-none">
          <span className="group-open:hidden">Show instructions and items</span>
          <span className="hidden group-open:inline">Instructions and items, as printed in the source</span>
        </summary>
        <div className="whitespace-pre-line border-t border-rule px-3 py-3 text-[0.9375rem] leading-relaxed text-ink">{tidySource(group.instructions_and_items)}</div>
      </details>
      {control.kind === "text" ? (
        <p className="mb-2 text-xs text-ink-muted">
          Type each answer as the source asks. If a list or option text is not shown above, use the Source pages view.
        </p>
      ) : null}
      <ol className="divide-y divide-rule border-y border-rule">
        {group.items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-sm border border-shell/80 text-sm font-bold tabular-nums dark:border-rule-strong">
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
                        "inline-flex min-h-10 cursor-pointer items-center rounded-md border px-3 text-sm font-bold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus",
                        checked ? "border-primary bg-primary text-on-primary" : "border-rule-strong/70 bg-surface text-ink hover:border-primary",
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
                  <button type="button" onClick={() => onChange(item.id, "")} className="min-h-10 px-2 text-sm text-ink-muted underline-offset-4 hover:underline">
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
                className="min-h-10 min-w-0 flex-1 rounded-md border border-rule-strong bg-surface px-3 text-base text-ink placeholder:text-ink-muted/70 focus-visible:border-primary"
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
      <section aria-labelledby="score" className="flex flex-wrap items-end gap-x-10 gap-y-4 border-y border-shell/70 py-5 dark:border-rule-strong">
        <div>
          <h2 id="score" className="text-sm font-bold text-ink-muted">
            Raw score
          </h2>
          <p className="font-serif text-4xl font-semibold tabular-nums text-ink">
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
      <section aria-labelledby="positions">
        <h2 id="positions" className="mb-3 font-bold">
          Every position
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-rule-strong/60 text-left text-xs text-ink-muted">
                <th scope="col" className="py-2 pr-3 font-bold">No.</th>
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
                      <td className="whitespace-pre-line py-2.5 pr-3">{readableKey(d?.answer ?? "", controlFor(item.group))}</td>
                    </tr>
                    {d?.explanation ? (
                      <tr className="border-b border-rule">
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
        </div>
      </section>
      {listening && result.transcripts.length ? (
        <section aria-labelledby="transcripts">
          <h2 id="transcripts" className="mb-3 font-bold">
            Transcript
          </h2>
          {result.transcripts.map((t) => (
            <details key={t.id} className="rounded-md border border-rule bg-surface">
              <summary className="min-h-11 cursor-pointer px-4 py-2.5 text-sm font-bold">Show the transcript</summary>
              <pre className="source-text border-t border-rule px-4 py-3">{t.transcript.trim()}</pre>
            </details>
          ))}
        </section>
      ) : null}
      <section aria-labelledby="source-review">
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
function readableKey(answer: string, control: Control) {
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
