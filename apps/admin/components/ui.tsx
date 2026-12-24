"use client";
import Link from "next/link";
import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, LoaderCircle, X } from "lucide-react";
import type { ApiError } from "@/lib/api";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

type Variant = "primary" | "secondary" | "quiet" | "danger";
const variants: Record<Variant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover border border-transparent",
  secondary: "bg-surface-raised text-ink border border-rule-strong/60 hover:border-primary hover:text-primary-ink",
  quiet: "text-primary-ink border border-transparent hover:bg-primary-tint",
  danger: "bg-surface-raised text-wrong border border-wrong/60 hover:bg-wrong-tint",
};
const base =
  "inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 min-h-9 text-sm font-semibold transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap pointer-coarse:min-h-11";

export function Button({ variant = "secondary", busy, className, children, onClick, ...props }: ComponentProps<"button"> & { variant?: Variant; busy?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      // While busy it keeps keyboard focus but ignores presses, so one action cannot be sent twice.
      aria-busy={busy || undefined}
      aria-disabled={busy || props["aria-disabled"]}
      onClick={busy ? (e) => e.preventDefault() : onClick}
      className={cx(base, variants[variant], busy && "opacity-60 cursor-progress", className)}
    >
      {busy ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : null}
      {children}
    </button>
  );
}
export function LinkButton({ variant = "secondary", className, ...props }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={cx(base, variants[variant], className)} {...props} />;
}

export function PageHeader({ title, lede, actions, back }: { title: ReactNode; lede?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 max-w-3xl">
        {back ? (
          <Link href={back.href} className="mb-1 -ml-1 inline-flex min-h-8 items-center gap-0.5 text-sm text-primary-ink pointer-coarse:min-h-11 pointer-coarse:pr-3 hover:underline">
            <ChevronLeft aria-hidden className="size-4" />
            {back.label}
          </Link>
        ) : null}
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">{title}</h1>
        {lede ? <div className="mt-1 text-sm text-ink-muted">{lede}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function Card({ title, actions, children, className, id }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  const h = useId();
  return (
    <section aria-labelledby={title ? h : undefined} id={id} className={cx("rounded-xl border border-rule bg-surface shadow-1", className)}>
      {title ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-2.5">
          <h2 id={h} className="text-sm font-bold text-ink">
            {title}
          </h2>
          {actions}
        </div>
      ) : null}
      <div className="p-4">{children}</div>
    </section>
  );
}

type Tone = "neutral" | "good" | "bad" | "warn" | "info" | "ai";
const tones: Record<Tone, string> = {
  neutral: "bg-surface-sunk text-ink-muted border-rule",
  good: "bg-correct-tint text-correct border-correct/30",
  bad: "bg-wrong-tint text-wrong border-wrong/30",
  warn: "bg-warn-tint text-ink border-warn/40",
  info: "bg-info-tint text-ink border-info/30",
  ai: "bg-ai-tint text-ai-ink border-ai-ink/30",
};
export function Pill({ tone = "neutral", children, dot }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={cx("inline-flex h-fit items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold", tones[tone])}>
      {dot ? <span aria-hidden className="size-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}
/** Status words to pill tones, shared by every list. */
export function statusTone(s: string | null | undefined): Tone {
  if (!s) return "neutral";
  if (/^(active|completed|verified|published|success|ok|settled)$/.test(s)) return "good";
  if (/^(failed|denied|archived|cancelled|rejected|bad)$/.test(s)) return "bad";
  if (/^(disabled|partially_completed|completed_with_uncertainty|probable|ambiguous|reviewing|withdrawn|pending|draft|retry_scheduled)$/.test(s)) return "warn";
  if (/^(queued|waiting|validating|storing|uploading|preparing|evaluating|reconciling|finalizing|running|unresolved)$/.test(s)) return "info";
  return "neutral";
}
export const label = (s: string) => s.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
export function Status({ value }: { value: string | null | undefined }) {
  return value ? <Pill tone={statusTone(value)} dot>{label(value)}</Pill> : <span className="text-ink-faint">—</span>;
}

export function Loading({ label: text = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 py-8 text-sm text-ink-muted">
      <LoaderCircle aria-hidden className="size-4 animate-spin" /> {text}…
    </div>
  );
}
export function ErrorBox({ error, retry }: { error: ApiError | Error | null | undefined; retry?: () => void }) {
  if (!error) return null;
  const detail = (error as ApiError).detail;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-wrong/40 bg-wrong-tint px-3 py-2.5 text-sm text-ink">
      <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-wrong" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{error.message}</p>
        {Array.isArray(detail) && detail.length ? (
          <ul className="mt-1 list-disc pl-4 text-ink-muted">
            {detail.slice(0, 8).map((d: { path: string; message: string }) => (
              <li key={`${d.path}-${d.message}`}>
                {d.path ? <code className="text-xs">{d.path}</code> : null} {d.message}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {retry ? <Button onClick={retry}>Try again</Button> : null}
    </div>
  );
}
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-rule-strong/50 px-6 py-10 text-center">
      <Inbox aria-hidden className="size-6 text-ink-faint" />
      <p className="font-semibold text-ink">{title}</p>
      {children ? <div className="max-w-md text-sm text-ink-muted">{children}</div> : null}
      {action}
    </div>
  );
}
export function Notice({ tone = "info", children }: { tone?: "info" | "warn"; children: ReactNode }) {
  return <div className={cx("rounded-lg border px-3 py-2.5 text-sm text-ink", tone === "warn" ? "border-warn/50 bg-warn-tint" : "border-info/30 bg-info-tint")}>{children}</div>;
}

/* ---------- Forms ---------- */
const control = "w-full rounded-lg border border-rule-strong/60 bg-surface-raised px-3 min-h-9 text-sm text-ink placeholder:text-ink-faint focus:border-primary disabled:opacity-60 pointer-coarse:min-h-11";
export function Field({ label: text, hint, error, children, id }: { label: string; hint?: ReactNode; error?: string; children: (id: string, describedBy?: string) => ReactNode; id?: string }) {
  const auto = useId();
  const fid = id ?? auto;
  const hintId = hint ? `${fid}-hint` : undefined;
  const errId = error ? `${fid}-error` : undefined;
  const by = [hintId, errId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={fid} className="text-sm font-semibold text-ink">
        {text}
      </label>
      {children(fid, by)}
      {hint ? <p id={hintId} className="text-xs text-ink-muted">{hint}</p> : null}
      {error ? <p id={errId} className="text-xs font-semibold text-wrong">{error}</p> : null}
    </div>
  );
}
export function Input({ className, ...p }: ComponentProps<"input">) {
  return <input className={cx(control, className)} {...p} />;
}
export function Textarea({ className, ...p }: ComponentProps<"textarea">) {
  return <textarea className={cx(control, "py-2 leading-relaxed", className)} {...p} />;
}
export function Select({ className, ...p }: ComponentProps<"select">) {
  return <select className={cx(control, "select-arrow cursor-pointer", className)} {...p} />;
}
export function Check({ label: text, ...p }: ComponentProps<"input"> & { label: ReactNode }) {
  return (
    <label className="inline-flex min-h-9 pointer-coarse:min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
      <input type="checkbox" className="size-4 accent-[var(--primary)]" {...p} />
      {text}
    </label>
  );
}

/** `ref` of a track that can scroll sideways: the page opens with the current item in view. */
export const showCurrent = (track: HTMLElement | null) => {
  const item = track?.querySelector<HTMLElement>("[aria-current],[aria-selected=true]");
  if (track && item && track.scrollWidth > track.clientWidth) track.scrollLeft += item.getBoundingClientRect().left - track.getBoundingClientRect().left - (track.clientWidth - item.offsetWidth) / 2;
};

/* ---------- Tables ---------- */
export function Table({ caption, children, className }: { caption: string; children: ReactNode; className?: string }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a wide table is scrolled with the arrow keys
    <div role="group" aria-label={caption} tabIndex={0} className={cx("scroll-fade-x relative rounded-xl border border-rule bg-surface shadow-1", className)}>
      <table className="admin-table w-full border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  );
}
export const th = "border-b border-rule bg-surface-sunk/60 px-3 py-2 font-bold text-ink-muted";
export const td = "border-b border-rule/70 px-3 py-2 align-top text-ink";

export function Pager({ total, limit, offset, onChange }: { total: number; limit: number; offset: number; onChange: (o: number) => void }) {
  if (total <= limit) return total ? <p className="mt-2 text-xs text-ink-muted">{total.toLocaleString()} shown</p> : null;
  return (
    <nav aria-label="Pages" className="mt-3 flex items-center justify-between gap-2 text-sm text-ink-muted">
      <span>
        {(offset + 1).toLocaleString()}–{Math.min(total, offset + limit).toLocaleString()} of {total.toLocaleString()}
      </span>
      <span className="flex gap-2">
        <Button disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))}>
          <ChevronLeft aria-hidden className="size-4" /> Previous
        </Button>
        <Button disabled={offset + limit >= total} onClick={() => onChange(offset + limit)}>
          Next <ChevronRight aria-hidden className="size-4" />
        </Button>
      </span>
    </nav>
  );
}

export function Stat({ label: text, value, sub, href }: { label: string; value: ReactNode; sub?: ReactNode; href?: string }) {
  const body = (
    <>
      <dt className="text-xs font-semibold text-ink-muted">{text}</dt>
      <dd className="mt-0.5 text-xl font-extrabold tabular-nums text-ink">{value}</dd>
      {sub ? <dd className="text-xs text-ink-muted">{sub}</dd> : null}
    </>
  );
  return href ? (
    <Link href={href} className="block rounded-lg px-2 py-1.5 hover:bg-surface-hover">
      <dl>{body}</dl>
    </Link>
  ) : (
    <dl className="px-2 py-1.5">{body}</dl>
  );
}

/* ---------- Dialog ---------- */
export function Dialog({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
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
      className={cx("m-auto w-[calc(100%-2rem)] rounded-xl border border-rule bg-surface p-0 text-ink shadow-3 backdrop:bg-black/50", wide ? "max-w-3xl" : "max-w-lg")}
    >
      {open ? (
        <div className="flex max-h-[85vh] flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-rule px-4 py-3">
            <h2 id={titleId} className="text-base font-bold">
              {title}
            </h2>
            <Button variant="quiet" aria-label="Close" onClick={onClose} className="px-2">
              <X aria-hidden className="size-4" />
            </Button>
          </div>
          <div className="overflow-y-auto px-4 py-4">{children}</div>
          {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-rule px-4 py-3">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}

/** Sections of one screen, as links or tabs. */
export const segments = {
  track: "scroll-fade-x flex w-fit max-w-full gap-1 rounded-xl border border-rule bg-surface-sunk p-1",
  item: (on: boolean) =>
    cx(
      "inline-flex min-h-9 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition-colors duration-150 pointer-coarse:min-h-11",
      on ? "bg-surface-raised text-ink shadow-1" : "text-ink-muted hover:text-ink",
    ),
};

/** Shows a generated one-time password once, with a copy button. */
export function OneTimeSecret({ value }: { value: string }) {
  return (
    <div className="rounded-lg border border-warn/50 bg-warn-tint p-3 text-sm">
      <p className="font-semibold">Temporary password (shown once)</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <code className="rounded bg-surface-raised px-2 py-1 font-mono text-base tracking-wide">{value}</code>
        <Button onClick={() => navigator.clipboard?.writeText(value)}>Copy</Button>
      </div>
      <p className="mt-2 text-ink-muted">Give it to the learner in person. It is not stored anywhere you can see it again.</p>
    </div>
  );
}

/** A danger button that asks first, naming exactly what happens, for actions that cannot be undone. */
export function ConfirmButton({ label, name, title, children, confirm, onConfirm, busy }: { label: string; /** Whom or what it is about, where the same button stands in several rows. */ name?: string; title: string; children: ReactNode; confirm: string; onConfirm: () => void; busy?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="danger" busy={busy} aria-label={name && `${label} ${name}`} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Keep it</Button>
            <Button
              variant="danger"
              busy={busy}
              onClick={() => {
                onConfirm();
                setOpen(false);
              }}
            >
              {confirm}
            </Button>
          </>
        }
      >
        <div className="text-sm">{children}</div>
      </Dialog>
    </>
  );
}
