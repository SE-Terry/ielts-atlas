"use client";
import { AlertTriangle, Check, CloudOff, Loader2, Timer, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { formatClock } from "@/lib/practice";
import { Button, cx } from "@/components/ui";

/**
 * Informational timer. Counts down from a suggested length when one applies and
 * keeps counting past zero ("over by"), because practice is never cut off.
 */
export function StudyTimer({ started, minutes }: { started: string; minutes: number | null }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (now === null) return <span className="w-24" />;
  const elapsed = Math.max(0, (now - Date.parse(started)) / 1000);
  const remaining = minutes ? minutes * 60 - elapsed : null;
  const over = remaining !== null && remaining < 0;
  const label =
    remaining === null
      ? `${formatClock(elapsed)} elapsed`
      : over
        ? `Suggested time passed ${formatClock(-remaining)} ago`
        : `${formatClock(remaining)} left of a suggested ${minutes} minutes`;
  return (
    <span
      role="timer"
      aria-label={label}
      title={label}
      className={cx(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-bold tabular-nums",
        over ? "bg-warn-tint text-warn" : "text-ink",
      )}
    >
      <Timer aria-hidden className="size-4" />
      {remaining === null ? formatClock(elapsed) : over ? `+${formatClock(-remaining)}` : formatClock(remaining)}
      <span className="sr-only">{label}</span>
      {over ? <span className="hidden text-xs font-normal sm:inline">over suggested time</span> : null}
    </span>
  );
}

export type SaveState = "idle" | "dirty" | "saving" | "saved" | "error" | "offline";

export function SaveStatus({ state, savedAt }: { state: SaveState; savedAt: number | null }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  const ago = savedAt ? relative(savedAt) : null;
  const map: Record<SaveState, { icon: ReactNode; text: string; tone: string }> = {
    idle: { icon: null, text: ago ? `Saved ${ago}` : "No changes yet", tone: "text-ink-muted" },
    dirty: { icon: null, text: "Unsaved changes", tone: "text-ink-muted" },
    saving: { icon: <Loader2 aria-hidden className="size-4 animate-spin" />, text: "Saving…", tone: "text-ink-muted" },
    saved: { icon: <Check aria-hidden className="size-4" />, text: `Saved ${ago ?? "just now"}`, tone: "text-primary-ink" },
    error: {
      icon: <AlertTriangle aria-hidden className="size-4" />,
      text: "Not saved to the server. Kept on this device; retrying.",
      tone: "text-wrong",
    },
    offline: {
      icon: <CloudOff aria-hidden className="size-4" />,
      text: "Offline. Kept on this device until the connection returns.",
      tone: "text-warn",
    },
  };
  const s = map[state];
  return (
    <span role="status" aria-live="polite" className={cx("inline-flex items-center gap-1.5 text-sm", s.tone)}>
      {s.icon}
      {s.text}
    </span>
  );
}

function relative(at: number) {
  const s = Math.round((Date.now() - at) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  return new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** Header of a focused practice screen: what this is, the clock, and a way out. */
export function WorkspaceBar({
  title,
  detail,
  timer,
  exitHref,
  children,
}: {
  title: string;
  detail?: string;
  timer?: ReactNode;
  exitHref: string;
  children?: ReactNode;
}) {
  return (
    <div className="sticky top-0 z-20 border-b border-rule bg-surface/95 backdrop-blur-sm supports-[backdrop-filter]:bg-surface/85">
      <div className="mx-auto flex min-h-14 max-w-[1600px] items-center gap-3 px-3 sm:px-5">
        <Link
          href={exitHref}
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-surface-sunk hover:text-ink"
          aria-label="Leave practice (your draft is kept)"
          title="Leave practice (your draft is kept)"
        >
          <X aria-hidden className="size-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-ink">{title}</p>
          {detail ? <p className="truncate text-xs text-ink-muted">{detail}</p> : null}
        </div>
        {timer}
        {children}
      </div>
    </div>
  );
}

/** Native dialog for confirming a final submission. */
export function ConfirmDialog({
  open,
  title,
  children,
  confirm,
  cancel = "Keep working",
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirm: string;
  cancel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // A page can hold several of these: each needs its own name.
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby={titleId}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border border-rule bg-surface p-0 text-ink shadow-raised backdrop:bg-cover/60"
    >
      <div className="p-6">
        <h2 id={titleId} className=" text-xl font-extrabold tracking-tight">
          {title}
        </h2>
        <div className="mt-3 text-ink-muted">{children}</div>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button onClick={onClose} disabled={busy}>
            {cancel}
          </Button>
          <Button variant="primary" onClick={onConfirm} busy={busy} disabled={busy}>
            {confirm}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
