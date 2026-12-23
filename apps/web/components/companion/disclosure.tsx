import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "@/components/ui";

/** Extra detail that stays closed until it is wanted, with a visible sign that it opens. */
export function Disclosure({ summary, children, className, ink = "text-primary-ink" }: { summary: ReactNode; children: ReactNode; className?: string; ink?: string }) {
  return (
    <details className={cx("group/more", className)}>
      <summary className={cx("inline-flex min-h-9 cursor-pointer list-none items-center gap-1 py-1.5 text-sm font-bold pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden", ink)}>
        {summary}
        <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform duration-150 group-open/more:rotate-180" />
      </summary>
      {children}
    </details>
  );
}
