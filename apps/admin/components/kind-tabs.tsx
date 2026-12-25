"use client";
import Link from "next/link";
import { cx, segments, showCurrent } from "./ui";

const kinds = [
  ["writing", "Writing"],
  ["speaking", "Speaking"],
  ["reading", "Reading"],
  ["listening", "Listening"],
  ["vocabulary", "Vocabulary"],
  ["hidden", "Coverage"],
  ["revision", "Publish revision"],
] as const;

export function KindTabs({ active }: { active: string }) {
  return (
    <nav aria-label="Question bank sections" ref={showCurrent} className={cx(segments.track, "mb-4")}>
      {kinds.map(([k, label]) => (
        <Link key={k} href={`/questions/${k}`} aria-current={active === k ? "page" : undefined} className={segments.item(active === k)}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
