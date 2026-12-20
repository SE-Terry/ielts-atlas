"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useVocabularyProgress } from "@/lib/queries";
import { cx } from "./ui";

const tabs = [
  { href: "/vocabulary", label: "Explorer" },
  { href: "/vocabulary/review", label: "Review" },
  { href: "/vocabulary/deck", label: "Your deck" },
  { href: "/vocabulary/dictionary", label: "Dictionary" },
];

export function VocabNav() {
  const path = usePathname();
  const progress = useVocabularyProgress();
  return (
    <nav aria-label="Vocabulary" className="mb-6 flex gap-1 overflow-x-auto border-b border-rule">
      {tabs.map((t) => {
        const active = t.href === "/vocabulary" ? path === t.href : path.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "-mb-px inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-bold",
              active ? "border-primary text-ink" : "border-transparent text-ink-muted hover:text-ink",
            )}
          >
            {t.label}
            {t.label === "Review" && progress.data?.due ? (
              <span className="rounded-full bg-vocabulary px-1.5 text-xs font-extrabold leading-5 tabular-nums text-cover">{progress.data.due}</span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

export const matchLabel: Record<string, string> = {
  exact_match: "Dictionary match",
  probable_match: "Probable match",
  multiple_candidates: "Several possible senses",
  unmatched: "No dictionary sense",
  requires_review: "Needs review",
};
