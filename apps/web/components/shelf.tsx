import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "./ui";

/**
 * Shelf marks: the short drawer code a catalogue card carries in its corner.
 * They make mixed lists (Overview, History, Saved) scannable at a glance.
 */
export function markFor(areaOrKind: string, extra?: string | null): string {
  const a = areaOrKind;
  if (/^Academic Writing Task (\d)/.test(a)) return `AW${/(\d)/.exec(a)?.[1]}`;
  if (/^General Training Writing Task (\d)/.test(a)) return `GW${/(\d)/.exec(a)?.[1]}`;
  if (/^Speaking Part (\d)/.test(a)) return `S${/(\d)/.exec(a)?.[1]}`;
  if (/^Academic Reading/.test(a)) return "R·AC";
  if (/^General Training Reading/.test(a)) return "R·GT";
  if (/Listening/i.test(a)) return "L";
  const kinds: Record<string, string> = {
    vocabulary: extra ? `V·${extra}` : "V",
    writing: "W",
    speaking: "S",
    reading: "R",
    papers: "R",
    listening: "L",
    assessment: "LIB",
    supplement: "LIB",
    phrases: "PHR",
    topic: "S·T",
  };
  return kinds[a] ?? a.slice(0, 3).toUpperCase();
}

/** The skill a mark belongs to, so marks carry that skill's ink. */
export function inkFor(mark: string): "writing" | "speaking" | "reading" | "listening" | "vocabulary" | "textbook" | "ai" {
  if (/^(AW|GW|W)/.test(mark)) return "writing";
  if (/^S/.test(mark)) return "speaking";
  if (/^R/.test(mark)) return "reading";
  if (/^L(?!IB)/.test(mark)) return "listening";
  if (/^(V|PHR)/.test(mark)) return "vocabulary";
  return "textbook";
}

export const inkClass = {
  writing: "border-writing-ink/55 bg-writing-tint text-writing-ink",
  speaking: "border-speaking-ink/55 bg-speaking-tint text-speaking-ink",
  reading: "border-reading-ink/55 bg-reading-tint text-reading-ink",
  listening: "border-listening-ink/55 bg-listening-tint text-listening-ink",
  vocabulary: "border-vocabulary-ink/55 bg-vocabulary-tint text-vocabulary-ink",
  textbook: "border-textbook-ink/55 bg-textbook-tint text-textbook-ink",
  ai: "border-ai-ink/55 bg-ai-tint text-ai-ink",
} as const;

/** A small inked stamp: the item's code in its skill's colour. */
export function ShelfMark({ mark, className }: { mark: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cx(
        "inline-flex h-7 min-w-12 items-center justify-center rounded-md border-[1.5px] px-1.5 text-xs font-extrabold tracking-[0.04em] tabular-nums",
        inkClass[inkFor(mark)],
        className,
      )}
    >
      {mark}
    </span>
  );
}

/**
 * A filed row: shelf mark, title and detail, state, and one action. Used for
 * lists of mixed things where each row is a destination.
 */
export function FiledRow({
  mark,
  title,
  detail,
  state,
  action,
  href,
}: {
  mark: string;
  title: ReactNode;
  detail?: ReactNode;
  state?: ReactNode;
  action?: ReactNode;
  href?: string;
}) {
  const body = (
    <>
      <span className="text-base font-bold text-ink group-hover:text-primary-ink">{title}</span>
      {detail ? <span className="mt-0.5 block text-sm text-ink-muted">{detail}</span> : null}
    </>
  );
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 py-3.5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]">
      <ShelfMark mark={mark} />
      {href ? (
        <Link href={href} className="group min-w-0 rounded-sm">
          {body}
        </Link>
      ) : (
        <div className="min-w-0">{body}</div>
      )}
      {state ? <div className="col-start-2 text-sm text-ink-muted sm:col-start-auto sm:text-right">{state}</div> : null}
      {action ? <div className="col-start-2 sm:col-start-auto">{action}</div> : null}
    </li>
  );
}

/** A catalogue drawer: brass label holder, live count, and the drawer opens its filtered list. */
export function Drawer({
  href,
  label,
  count,
  unit,
  note,
}: {
  href: string;
  label: string;
  count: ReactNode;
  unit: string;
  note?: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="group flex flex-col rounded-2xl border border-rule bg-surface p-4 shadow-1 transition-[box-shadow,border-color] duration-150 hover:border-rule-strong hover:shadow-2"
    >
      <span className="text-base font-bold text-ink group-hover:text-primary-ink">
        {label}
      </span>
      <span className="mt-3 text-2xl font-bold tabular-nums text-ink">
        {count}
        <span className="ml-1.5 text-xs font-normal text-ink-muted">{unit}</span>
      </span>
      {note ? <span className="mt-0.5 text-xs text-warn">{note}</span> : null}
    </Link>
  );
}
