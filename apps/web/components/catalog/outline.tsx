"use client";
import type { PracticeSection } from "@atlas/contracts";
import type { ReactNode } from "react";
import { groupLabel } from "@/lib/practice";
import { SectionTitle } from "@/components/ui";

/** What a section contains, without its passage text or answers: question ranges and kinds. */
export function Outline({ section, title, start }: { section: PracticeSection; title?: string; start?: ReactNode }) {
  const total = section.groups.reduce((n, g) => n + g.items.length, 0);
  return (
    <section aria-label={title ?? "Questions"} data-tour="outline">
      <SectionTitle aside={`${total} questions`}>{title ?? "What is in it"}</SectionTitle>
      <ul className="divide-y divide-rule border-b border-rule">
        {section.groups.map((g) => (
          <li key={g.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-sm">
            <span className="font-bold tabular-nums">
              Questions {g.first}
              {g.last !== g.first ? `–${g.last}` : ""}
            </span>
            <span className="text-ink-muted">{groupLabel(g)}</span>
          </li>
        ))}
      </ul>
      {start ? <div className="mt-3">{start}</div> : null}
    </section>
  );
}
