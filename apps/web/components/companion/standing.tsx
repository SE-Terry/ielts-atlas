import type { CoachingEvidence, TutorSource } from "@atlas/contracts";
import { BadgeCheck, NotebookPen, PenLine, Sparkles } from "lucide-react";
import { cx } from "@/components/ui";

/** What a reference is worth, in words and with an icon: colour never carries it alone. */
const STANDING = {
  verified_source: { label: "Checked source", icon: BadgeCheck, ink: "text-correct" },
  learner_record: { label: "Your own work", icon: PenLine, ink: "text-ink-muted" },
  ai_estimate: { label: "AI estimate", icon: Sparkles, ink: "text-ai-ink" },
  teaching_note: { label: "Atlas teaching note", icon: NotebookPen, ink: "text-textbook-ink" },
} as const;
export function Standing({ value }: { value: NonNullable<TutorSource["standing"]> | CoachingEvidence["standing"] }) {
  const s = STANDING[value];
  return (
    <span className={cx("inline-flex items-center gap-1 text-xs font-bold", s.ink)}>
      <s.icon aria-hidden className="size-3.5" /> {s.label}
    </span>
  );
}
