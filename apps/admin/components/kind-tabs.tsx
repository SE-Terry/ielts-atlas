"use client";
import Link from "next/link";
import { cx } from "./ui";

const kinds = [
  ["writing", "Writing"],
  ["speaking", "Speaking"],
  ["reading", "Reading"],
  ["listening", "Listening"],
  ["vocabulary", "Vocabulary"],
  ["revision", "Publish revision"],
] as const;

export function KindTabs({ active }: { active: string }) {
  return (
    <nav aria-label="Question bank sections" className="mb-4 flex flex-wrap gap-1 rounded-lg border border-rule bg-surface p-1">
      {kinds.map(([k, label]) => (
        <Link key={k} href={`/questions/${k}`} aria-current={active === k ? "page" : undefined} className={cx("min-h-9 rounded-md px-3 py-1.5 text-sm font-semibold", active === k ? "bg-primary text-on-primary" : "text-ink-muted hover:text-ink")}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

