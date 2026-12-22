import { ShelfMark } from "./ink";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { AlertTriangle, ChevronLeft, Info, RotateCw, SearchX, WifiOff } from "lucide-react";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

type Variant = "primary" | "secondary" | "quiet" | "danger";
const variants: Record<Variant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover border border-transparent shadow-[0_1px_0_rgb(255_255_255/0.18)_inset,0_6px_16px_-8px_rgb(16_128_95/0.7)]",
  secondary: "bg-surface-raised text-primary-ink border border-primary/70 hover:bg-primary-tint hover:border-primary",
  quiet: "text-primary-ink border border-transparent hover:bg-primary-tint",
  danger: "bg-surface text-wrong border border-wrong/60 hover:bg-wrong-tint",
};
const base =
  "inline-flex items-center justify-center gap-2 rounded-xl px-4 min-h-11 text-sm font-bold transition-[background-color,border-color,box-shadow] duration-150 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer select-none whitespace-nowrap";
const small = "min-h-9 px-3 pointer-coarse:min-h-11";

export function Button({
  variant = "secondary",
  size,
  className,
  busy,
  children,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: "sm"; busy?: boolean }) {
  return (
    <button
      type="button"
      aria-busy={busy || undefined}
      className={cx(base, variants[variant], size === "sm" && small, className)}
      {...props}
    >
      {busy ? <RotateCw aria-hidden className="size-4 animate-spin" /> : null}
      {children}
    </button>
  );
}

export function LinkButton({
  variant = "secondary",
  size,
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: "sm" }) {
  return <Link className={cx(base, variants[variant], size === "sm" && small, className)} {...props} />;
}

const marks = new Map([["Writing","W"],["Speaking","S"],["Reading","R"],["Listening","L"],["Vocabulary","V"],["Textbooks","TB"],["Courses","CRS"],["Workbook history","WB"],["Progress","PRO"],["Assessments","AI"],["Exams","EX"]]);
export function PageHeader({
  title,
  lede,
  actions,
  back,
}: {
  title: ReactNode;
  lede?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 max-w-3xl">
        {back ? (
          <Link
            href={back.href}
            className="mb-2 -ml-1 inline-flex min-h-8 items-center gap-0.5 text-sm text-primary-ink underline-offset-4 hover:underline"
          >
            <ChevronLeft aria-hidden className="size-4" />
            {back.label}
          </Link>
        ) : null}
        <h1 className="flex flex-wrap items-center gap-3 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
          {typeof title==="string" && marks.has(title) && <ShelfMark mark={marks.get(title) ?? ""} className="rounded-full"/>}
          {title}
        </h1>
        {lede ? <div className="mt-1.5 text-base text-ink-muted">{lede}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function SectionTitle({ children, aside, id }: { children: ReactNode; aside?: ReactNode; id?: string }) {
  return (
    <div className="mb-4 flex items-baseline justify-between gap-4 border-b border-rule pb-2.5">
      <h2 id={id} className="text-lg font-extrabold tracking-tight text-ink">
        {children}
      </h2>
      {aside ? <div className="text-sm text-ink-muted">{aside}</div> : null}
    </div>
  );
}

/** Small factual label. Use sparingly: only where the distinction matters to the learner. */
export function Tag({
  tone = "plain",
  children,
  className,
}: {
  tone?: "plain" | "ready" | "warn" | "correct" | "wrong" | "accent";
  children: ReactNode;
  className?: string;
}) {
  const tones = {
    plain: "border-rule-strong/50 text-ink-muted",
    ready: "border-primary/50 text-primary-ink bg-primary-tint/60",
    warn: "border-warn/40 text-warn bg-warn-tint",
    accent: "border-textbook-ink/50 text-textbook-ink bg-textbook-tint",
    correct: "border-correct/40 text-correct bg-correct-tint",
    wrong: "border-wrong/40 text-wrong bg-wrong-tint",
  } as const;
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-px text-xs font-bold leading-5",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("animate-pulse rounded-md bg-surface-sunk", className)} />;
}

export function RowsSkeleton({ rows = 6, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="divide-y divide-rule rounded-2xl border border-rule bg-surface px-4 shadow-1 sm:px-5">
      {Array.from({ length: rows }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
        <div key={i} className="flex items-center gap-4 py-4">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="hidden h-4 w-24 sm:block" />
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** Empty state that teaches the next step instead of saying "nothing here". */
export function Empty({
  title,
  children,
  action,
  icon = "search",
  illustration,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  icon?: "search" | "info";
  /** A decorative file from /illustrations (see design/illustrations/PROVENANCE.md). */
  illustration?: "passport-desk" | "book-stack";
}) {
  const Icon = icon === "search" ? SearchX : Info;
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-rule-strong/60 bg-surface/60 px-5 py-6">
      {illustration ? (
        // biome-ignore lint/performance/noImgElement: static decorative WebP
        <img src={`/illustrations/${illustration}.webp`} alt="" width={640} height={480} loading="lazy" decoding="async" className="-my-2 w-48" />
      ) : (
        <Icon aria-hidden className="size-5 text-ink-muted" />
      )}
      <div>
        <p className="font-bold text-ink">{title}</p>
        {children ? <div className="mt-1 max-w-prose text-sm text-ink-muted">{children}</div> : null}
      </div>
      {action}
    </div>
  );
}

/** Error with a recovery action. Offline errors say so plainly. */
export function Failure({
  title = "This could not be loaded",
  message,
  retry,
  offline,
}: {
  title?: string;
  message?: string;
  retry?: () => void;
  offline?: boolean;
}) {
  const Icon = offline ? WifiOff : AlertTriangle;
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-wrong/40 bg-wrong-tint px-5 py-5">
      <div className="flex items-start gap-3">
        <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-wrong" />
        <div>
          <p className="font-bold text-ink">{title}</p>
          {message ? <p className="mt-1 text-sm text-ink">{message}</p> : null}
        </div>
      </div>
      {retry ? (
        <Button size="sm" onClick={retry}>
          <RotateCw aria-hidden className="size-4" /> Try again
        </Button>
      ) : null}
    </div>
  );
}

export function Notice({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "warn";
  title?: string;
  children: ReactNode;
}) {
  const Icon = tone === "warn" ? AlertTriangle : Info;
  return (
    <div
      className={cx(
        "flex gap-3 rounded-xl border px-4 py-3 text-sm",
        tone === "warn" ? "border-warn/30 bg-warn-tint text-ink" : "border-primary/30 bg-primary-tint/70 text-ink",
      )}
    >
      <Icon aria-hidden className={cx("mt-0.5 size-4 shrink-0", tone === "warn" ? "text-warn" : "text-primary-ink")} />
      <div>
        {title ? <p className="font-bold">{title}</p> : null}
        <div>{children}</div>
      </div>
    </div>
  );
}

const fieldBase =
  "min-h-11 w-full rounded-lg border border-rule-strong bg-surface-raised px-3 text-base text-ink placeholder:text-ink-muted/80 transition-colors focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-60";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cx(fieldBase, className)} {...props} />;
}

export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select className={cx(fieldBase, "cursor-pointer pr-8", className)} {...props}>
      {children}
    </select>
  );
}

export function Label({ children, htmlFor, hint }: { children: ReactNode; htmlFor: string; hint?: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-sm font-bold text-ink">
      {children}
      {hint ? <span className="ml-1 font-normal text-ink-muted">{hint}</span> : null}
    </label>
  );
}

/** Previous / next pagination for offset-paged lists. */
export function Pager({
  offset,
  limit,
  count,
  onChange,
  noun = "results",
}: {
  offset: number;
  limit: number;
  count: number;
  onChange: (offset: number) => void;
  noun?: string;
}) {
  const hasNext = count === limit;
  if (offset === 0 && !hasNext) return null;
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3 text-sm">
      <Button size="sm" disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))}>
        Previous
      </Button>
      <span className="text-ink-muted" data-num>
        {noun} {offset + 1}–{offset + count}
      </span>
      <Button size="sm" disabled={!hasNext} onClick={() => onChange(offset + limit)}>
        Next
      </Button>
    </nav>
  );
}
