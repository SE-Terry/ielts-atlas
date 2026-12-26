"use client";
import { ArrowLeft, ArrowRight, Check, CircleHelp, EyeOff, Eye, LogOut, Settings2, Volume2 } from "lucide-react";
import Link from "next/link";
import { type ReactNode, createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { cx } from "@/components/ui";

/*
 * The test frame. Practice screens copy the layout of the computer-delivered IELTS test so
 * learners meet the real exam's furniture every time they practise: a fixed header with the
 * time left and the test tools (help, hide, settings, volume), a grey instructions banner for
 * each part, and a question navigator along the bottom (parts, numbered questions, a Review
 * flag, previous and next arrows, and a finish button). Styling stays deliberately plain and
 * exam-like; the Immersive Learning identity lives outside the test frame.
 */

export type ExamMode = "practice" | "test";
type Size = "standard" | "large" | "xlarge";
type Contrast = "standard" | "white-on-black" | "yellow-on-black";
type Settings = { size: Size; contrast: Contrast };
const KEY = "atlas-exam-settings";
const SIZE_LABEL: Record<Size, string> = { standard: "Standard", large: "Large", xlarge: "Extra large" };
const CONTRAST_LABEL: Record<Contrast, string> = {
  standard: "Black on white",
  "white-on-black": "White on black",
  "yellow-on-black": "Yellow on black",
};

const SettingsContext = createContext<{ settings: Settings; set: (s: Partial<Settings>) => void } | null>(null);

function readSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return {
      size: raw.size in SIZE_LABEL ? raw.size : "standard",
      contrast: raw.contrast in CONTRAST_LABEL ? raw.contrast : "standard",
    };
  } catch {
    return { size: "standard", contrast: "standard" };
  }
}

/** Root of a test screen: owns the text size and colour settings (kept on this device). */
export function ExamScreen({ children, label }: { children: ReactNode; label: string }) {
  const [settings, setSettings] = useState<Settings>({ size: "standard", contrast: "standard" });
  useEffect(() => setSettings(readSettings()), []);
  const set = (s: Partial<Settings>) =>
    setSettings((prev) => {
      const next = { ...prev, ...s };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  return (
    <SettingsContext.Provider value={{ settings, set }}>
      <main className="exam relative flex h-dvh flex-col overflow-clip" data-size={settings.size} data-contrast={settings.contrast} data-screen={label}>
        {children}
      </main>
    </SettingsContext.Provider>
  );
}

const iconButton =
  "inline-flex min-h-10 items-center gap-1.5 rounded-[3px] border border-exam-rule bg-exam-surface px-2.5 text-[0.8125rem] font-bold text-exam-ink hover:bg-exam-bar pointer-coarse:min-h-11";

/**
 * The fixed header: who and what on the left, time left in the middle, test tools on the right.
 * `clock` is an <ExamClock>; `tools` adds screen-specific tools (volume, notes).
 */
export function ExamHeader({
  context,
  detail,
  clock,
  tools,
  exitHref,
  mode,
  modeLabel,
  leaveLabel = "Leave practice (your answers are kept)",
}: {
  context: string;
  detail?: string;
  clock?: ReactNode;
  tools?: ReactNode;
  exitHref: string;
  mode: ExamMode;
  /** Replaces "Test conditions" / "Practice mode" where another wording is accurate. */
  modeLabel?: string;
  leaveLabel?: string;
}) {
  return (
    <header className="z-20 grid min-h-14 shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-exam-rule bg-exam-surface px-3 py-1.5 sm:grid-cols-[minmax(7rem,1fr)_auto_minmax(0,auto)] sm:px-4 xl:grid-cols-[minmax(7rem,1fr)_auto_minmax(0,1fr)]">
      <div className="col-start-1 row-start-1 min-w-0">
        <h1 className="truncate text-[0.875rem] font-bold text-exam-ink">{context}</h1>
        <p className="truncate text-xs text-exam-muted">
          {modeLabel ?? (mode === "test" ? "Test conditions" : "Practice mode")}
          {detail ? ` · ${detail}` : ""}
        </p>
      </div>
      <div className="col-span-2 row-start-2 flex justify-center sm:col-span-1 sm:col-start-2 sm:row-start-1">{clock}</div>
      <div data-tour="exam-tools" className="col-start-2 row-start-1 flex items-center justify-end gap-1.5 sm:col-start-3 sm:flex-wrap">
        {tools}
        <HelpButton />
        <SettingsButton />
        <Link href={exitHref} className={iconButton} aria-label={leaveLabel} title={leaveLabel}>
          <LogOut aria-hidden className="size-4" />
          <span className="hidden md:inline">Leave</span>
        </Link>
      </div>
    </header>
  );
}

function minutesText(seconds: number) {
  if (seconds >= 60) {
    const m = Math.ceil(seconds / 60);
    return `${m} ${m === 1 ? "minute" : "minutes"} left`;
  }
  const s = Math.max(0, Math.ceil(seconds));
  return `${s} ${s === 1 ? "second" : "seconds"} left`;
}

/**
 * Time left, worded as the test words it ("38 minutes left"). In test conditions the clock
 * ends the section: `onExpire` fires once, a few seconds early so the answers reach the server
 * before it closes the session. In practice mode it keeps counting past zero. The learner can
 * hide it, as in the test; the last ten and five minutes are announced.
 */
export function ExamClock({
  started,
  seconds,
  mode,
  onExpire,
}: {
  started: string;
  seconds: number | null;
  mode: ExamMode;
  onExpire?: () => void;
}) {
  const [now, setNow] = useState<number | null>(null);
  const [hidden, setHidden] = useState(false);
  const fired = useRef(false);
  const [announce, setAnnounce] = useState("");
  const said = useRef(new Set<number>());
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const remaining = now === null || seconds === null ? null : seconds - (now - Date.parse(started)) / 1000;
  useEffect(() => {
    if (remaining === null) return;
    for (const mark of [600, 300, 60])
      if (remaining <= mark && remaining > mark - 5 && !said.current.has(mark)) {
        said.current.add(mark);
        setAnnounce(minutesText(mark));
      }
    if (mode === "test" && remaining <= 4 && !fired.current) {
      fired.current = true;
      onExpire?.();
    }
  }, [remaining, mode, onExpire]);
  if (now === null) return <span className="h-8 w-40" />;
  const elapsed = Math.max(0, (now - Date.parse(started)) / 1000);
  const warn = remaining !== null && remaining <= 600 && remaining > 0;
  const over = remaining !== null && remaining <= 0;
  const text =
    remaining === null
      ? `${Math.floor(elapsed / 60)} min elapsed`
      : over
        ? mode === "test"
          ? "Time is up"
          : `Time is up · ${Math.ceil(-remaining / 60)} min over`
        : minutesText(remaining);
  return (
    <div data-tour="exam-clock" className="flex items-center gap-2">
      <span
        role="timer"
        aria-label={hidden ? "Time hidden" : text}
        className={cx(
          "inline-flex min-h-9 items-center rounded-[3px] px-3 text-[0.9375rem] font-bold tabular-nums",
          hidden ? "text-exam-muted" : warn || over ? "bg-exam-warn-bg text-exam-warn" : "text-exam-ink",
        )}
      >
        {hidden ? "Time hidden" : text}
      </span>
      <button type="button" className={iconButton} onClick={() => setHidden((h) => !h)} aria-pressed={hidden} aria-label={hidden ? "Show time" : "Hide time"}>
        {hidden ? <Eye aria-hidden className="size-4" /> : <EyeOff aria-hidden className="size-4" />}
        <span className="hidden lg:inline">{hidden ? "Show" : "Hide"}</span>
      </button>
      <span className="sr-only" role="status" aria-live="assertive">
        {announce}
      </span>
    </div>
  );
}

function Popover({ id, label, children, wide }: { id: string; label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div
      id={id}
      popover="auto"
      role="dialog"
      aria-label={label}
      className={cx(
        "exam-pop m-0 rounded-[4px] border border-exam-rule-strong bg-exam-surface p-4 text-exam-ink shadow-[0_8px_24px_rgb(0_0_0/0.18)]",
        wide ? "w-[min(30rem,calc(100vw-1.5rem))]" : "w-[min(20rem,calc(100vw-1.5rem))]",
      )}
    >
      {children}
    </div>
  );
}

function SettingsButton() {
  const ctx = useContext(SettingsContext);
  const id = useId();
  if (!ctx) return null;
  return (
    <>
      <button type="button" popoverTarget={id} className={iconButton} aria-label="Settings: text size and colours">
        <Settings2 aria-hidden className="size-4" />
        <span className="hidden md:inline">Settings</span>
      </button>
      <Popover id={id} label="Settings">
        <fieldset>
          <legend className="mb-2 text-sm font-bold">Text size</legend>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(SIZE_LABEL) as Size[]).map((s) => (
              <Choice key={s} on={ctx.settings.size === s} onClick={() => ctx.set({ size: s })}>
                {SIZE_LABEL[s]}
              </Choice>
            ))}
          </div>
        </fieldset>
        <fieldset className="mt-4">
          <legend className="mb-2 text-sm font-bold">Colours</legend>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(CONTRAST_LABEL) as Contrast[]).map((c) => (
              <Choice key={c} on={ctx.settings.contrast === c} onClick={() => ctx.set({ contrast: c })}>
                {CONTRAST_LABEL[c]}
              </Choice>
            ))}
          </div>
        </fieldset>
        <p className="mt-4 text-xs text-exam-muted">The computer-delivered test offers the same text sizes and colour options.</p>
      </Popover>
    </>
  );
}

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "min-h-10 rounded-[3px] border px-3 text-sm font-bold",
        on ? "border-exam-accent bg-exam-accent text-exam-on-accent" : "border-exam-rule-strong bg-exam-surface text-exam-ink hover:bg-exam-bar",
      )}
    >
      {children}
    </button>
  );
}

function HelpButton() {
  const id = useId();
  return (
    <>
      <button type="button" popoverTarget={id} className={iconButton} aria-label="Help">
        <CircleHelp aria-hidden className="size-4" />
        <span className="hidden md:inline">Help</span>
      </button>
      <Popover id={id} label="Help" wide>
        <h2 className="text-base font-bold">How this screen works</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm">
          <li>Use the numbers along the bottom to go to any question. A line under a number means it is answered.</li>
          <li>Tick <strong>Review</strong> to mark a question you want to come back to. Its number turns round.</li>
          <li>Select words in the text, then choose <strong>Highlight</strong> or <strong>Note</strong> (or right-click). Right-click a highlight to clear it.</li>
          <li>The arrows at the bottom right move to the previous or next question.</li>
          <li>Settings changes the text size and colours.</li>
          <li>
            <strong>Practice mode</strong> lets you pause, replay and keep going after the time. <strong>Test conditions</strong> work like the
            real test: the time ends the section and Listening audio plays once.
          </li>
        </ul>
      </Popover>
    </>
  );
}

/** Volume, as in the Listening test header. Applies to every <audio> inside the test screen. */
export function VolumeControl({ onChange }: { onChange: (v: number) => void }) {
  const id = useId();
  const [v, setV] = useState(1);
  return (
    <>
      <button type="button" popoverTarget={id} className={iconButton} aria-label={`Volume ${Math.round(v * 100)}%`}>
        <Volume2 aria-hidden className="size-4" />
        <span className="hidden md:inline">Volume</span>
      </button>
      <Popover id={id} label="Volume">
        <label htmlFor={`${id}-r`} className="text-sm font-bold">
          Volume
        </label>
        <input
          id={`${id}-r`}
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={v}
          onChange={(e) => {
            const n = Number(e.target.value);
            setV(n);
            onChange(n);
          }}
          aria-valuetext={`${Math.round(v * 100)}%`}
          className="slider mt-2 w-full"
        />
      </Popover>
    </>
  );
}

/** Grey instructions banner at the top of each part ("Part 1 · Read the text below and answer questions 1–13."). */
export function PartBanner({ part, children }: { part: string; children: ReactNode }) {
  return (
    <div data-tour="exam-banner" className="shrink-0 border-b border-exam-rule bg-exam-bar px-4 py-2.5 sm:px-5">
      <p className="text-[0.9375rem] text-exam-ink">
        <strong className="mr-2">{part}</strong>
        {children}
      </p>
    </div>
  );
}

export type NavItem = { id: string; number: number; answered: boolean };
export type NavPart = { key: string; label: string; items: NavItem[] };

/**
 * The bottom question navigator. The current part shows every question number; other parts
 * collapse to "Part 2 · 3 of 13". Answered numbers are underlined, the current one is filled,
 * and numbers marked for review turn round (square to circle), as in the test.
 */
export function QuestionNavigator({
  parts,
  current,
  flagged,
  onJump,
  onToggleFlag,
  finish,
  status,
}: {
  parts: NavPart[];
  current: string | null;
  flagged: Set<string>;
  onJump: (id: string) => void;
  onToggleFlag: (id: string) => void;
  finish: ReactNode;
  status?: ReactNode;
}) {
  const all = parts.flatMap((p) => p.items);
  const at = all.findIndex((i) => i.id === current);
  const currentPart = parts.find((p) => p.items.some((i) => i.id === current)) ?? parts[0];
  const flagId = useId();
  return (
    <footer data-tour-floor className="z-20 shrink-0 border-t border-exam-rule-strong bg-exam-bar pb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-[auto_1fr_auto] items-stretch gap-2 px-2 py-1.5 sm:px-3 md:flex">
        <label
          data-tour="exam-flag"
          htmlFor={flagId}
          className="flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-[3px] border border-exam-rule-strong bg-exam-surface px-2.5 max-[22rem]:gap-1.5 max-[22rem]:px-1.5 text-[0.8125rem] font-bold text-exam-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-exam-accent"
        >
          <input
            id={flagId}
            type="checkbox"
            checked={current ? flagged.has(current) : false}
            disabled={!current}
            onChange={() => current && onToggleFlag(current)}
            className="size-4 accent-[var(--exam-accent)]"
          />
          Review
        </label>
        <nav aria-label="Questions" data-tour="exam-nav" className="col-span-3 row-start-2 flex min-w-0 flex-1 items-center gap-1 overflow-x-auto md:row-start-auto">
          {parts.map((p) => {
            const answered = p.items.filter((i) => i.answered).length;
            if (p.key !== currentPart?.key)
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => p.items[0] && onJump(p.items[0].id)}
                  className="min-h-11 shrink-0 rounded-[3px] px-2.5 text-left text-[0.8125rem] text-exam-ink hover:bg-exam-surface"
                >
                  <strong>{p.label}</strong> <span className="tabular-nums text-exam-muted">{answered} of {p.items.length}</span>
                </button>
              );
            return (
              <div key={p.key} className="flex shrink-0 items-center gap-1 rounded-[3px] bg-exam-surface px-1.5 py-1 shadow-[inset_0_0_0_1px_var(--exam-rule)]">
                <strong className="px-1 text-[0.8125rem] text-exam-ink">{p.label}</strong>
                {p.items.map((i) => {
                  const on = i.id === current;
                  const flag = flagged.has(i.id);
                  return (
                    <button
                      key={i.id}
                      type="button"
                      onClick={() => onJump(i.id)}
                      aria-current={on ? "true" : undefined}
                      aria-label={`Question ${i.number}, ${i.answered ? "answered" : "not answered"}${flag ? ", marked for review" : ""}`}
                      className={cx(
                        "relative inline-flex size-9 shrink-0 items-center justify-center border text-[0.8125rem] font-bold tabular-nums pointer-coarse:size-11",
                        flag ? "rounded-full" : "rounded-[2px]",
                        on ? "border-exam-accent bg-exam-accent text-exam-on-accent" : "border-exam-rule-strong bg-exam-surface text-exam-ink hover:border-exam-accent",
                      )}
                    >
                      {i.number}
                      {i.answered ? <span aria-hidden className={cx("absolute inset-x-2 bottom-1 h-[2px]", on ? "bg-exam-on-accent" : "bg-exam-ink")} /> : null}
                    </button>
                  );
                })}
                <span className="px-1 text-xs max-sm:hidden tabular-nums text-exam-muted">
                  {answered} of {p.items.length}
                </span>
              </div>
            );
          })}
        </nav>
        <div className="col-start-3 row-start-1 flex shrink-0 items-center justify-end gap-1">
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-[3px] border border-exam-rule-strong bg-exam-surface text-exam-ink disabled:opacity-40"
            disabled={at <= 0}
            onClick={() => at > 0 && onJump(all[at - 1].id)}
            aria-label="Previous question"
          >
            <ArrowLeft aria-hidden className="size-5" />
          </button>
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-[3px] border border-exam-rule-strong bg-exam-surface text-exam-ink disabled:opacity-40"
            disabled={at < 0 || at >= all.length - 1}
            onClick={() => at < all.length - 1 && onJump(all[at + 1].id)}
            aria-label="Next question"
          >
            <ArrowRight aria-hidden className="size-5" />
          </button>
          {finish}
        </div>
      </div>
      {status ? <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-exam-rule px-3 py-1 text-xs text-exam-muted">{status}</div> : null}
    </footer>
  );
}

/** The finish button at the bottom right of the navigator. */
export function FinishButton({ children = "Submit", ...props }: React.ComponentProps<"button">) {
  return (
    <button
      data-tour="exam-finish"
      type="button"
      className="inline-flex min-h-11 items-center gap-1.5 rounded-[3px] bg-exam-accent px-2.5 whitespace-nowrap max-[22rem]:px-1.5 max-[22rem]:text-[0.8125rem] max-[22rem]:[&>svg]:hidden sm:ml-1 sm:px-3.5 text-[0.875rem] font-bold text-exam-on-accent hover:brightness-110 disabled:opacity-50"
      {...props}
    >
      <Check aria-hidden className="size-4" />
      {children}
    </button>
  );
}

/** The draggable divider between passage and questions (keyboard: arrow keys). */
export function Divider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const clamp = (v: number) => Math.min(70, Math.max(30, v));
  return (
    // biome-ignore lint/a11y/useSemanticElements: a focusable splitter is the ARIA pattern for a resizable pane
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize passage and questions"
      aria-valuenow={Math.round(value)}
      aria-valuemin={30}
      aria-valuemax={70}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") onChange(clamp(value - 5));
        if (e.key === "ArrowRight") onChange(clamp(value + 5));
      }}
      onPointerDown={(e) => {
        const parent = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
        const move = (ev: PointerEvent) => onChange(clamp(((ev.clientX - parent.left) / parent.width) * 100));
        const up = () => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
      }}
      className="group relative hidden w-3 shrink-0 cursor-col-resize touch-none border-x border-exam-rule bg-exam-bar lg:block"
    >
      <span aria-hidden className="absolute top-1/2 left-1/2 h-10 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-exam-rule-strong group-hover:bg-exam-accent" />
    </div>
  );
}

