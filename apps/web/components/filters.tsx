"use client";
import { SlidersHorizontal } from "lucide-react";
import { type ReactNode, useId, useState } from "react";

/**
 * Secondary filters: always laid out in the form's grid on wider screens; on phones they
 * sit behind one button so the results start near the top.
 */
export function MoreFilters({ active, children }: { active: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button
        data-tour="more-filters"
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-xl border border-rule-strong/60 bg-surface px-4 text-sm font-bold text-ink sm:hidden"
      >
        <SlidersHorizontal aria-hidden className="size-4" />
        Filters{active ? ` (${active})` : ""}
      </button>
      <div id={id} className={open ? "contents" : "hidden sm:contents"}>
        {children}
      </div>
    </>
  );
}
