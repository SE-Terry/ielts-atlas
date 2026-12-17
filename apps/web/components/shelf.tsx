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

export function ShelfMark({ mark, className }: { mark: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cx(
        "inline-flex h-6 min-w-11 items-center justify-center rounded-sm border border-label-edge bg-surface px-1.5 text-xs font-bold tracking-[0.02em] text-shell tabular-nums dark:text-ink",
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
      className="group flex flex-col rounded-md border border-rule bg-drawer p-3 transition-colors duration-150 hover:border-label-edge"
    >
      <span className="rounded-sm border-[1.5px] border-label-edge bg-surface px-2 py-1.5 text-sm font-bold text-shell group-hover:text-primary-ink dark:text-ink">
        {label}
      </span>
      <span className="mt-3 text-2xl font-bold tabular-nums text-ink">
        {count}
        <span className="ml-1.5 text-xs font-normal text-ink-muted">{unit}</span>
      </span>
      {note ? <span className="mt-0.5 text-xs text-ochre-ink">{note}</span> : null}
    </Link>
  );
}
