"use client";
import type { ContextRef } from "@atlas/contracts";
import { MessagesSquare } from "lucide-react";
import Link from "next/link";
import { tutorHref, useCompanion } from "@/lib/companion";
import { LinkButton, cx } from "@/components/ui";

/** Opens the tutor on this record. Absent while the companion is off or an exam section is running. */
export function AskTutor({ about, label = "Ask the tutor about this", size, className }: { about: ContextRef; label?: string; size?: "sm"; className?: string }) {
  const { tutor, exam } = useCompanion();
  if (!tutor || exam) return null;
  return (
    <LinkButton href={tutorHref(about)} size={size} className={className}>
      <MessagesSquare aria-hidden className="size-4" /> {label}
    </LinkButton>
  );
}
/** The same, as a quiet link for rows and tables. `of` completes the name for screen readers. */
export function AskLink({ about, children, of, className }: { about: ContextRef; children: string; of?: string; className?: string }) {
  const { tutor, exam } = useCompanion();
  if (!tutor || exam) return null;
  return (
    <Link href={tutorHref(about)} className={cx("inline-flex min-h-9 items-center text-sm font-bold text-primary-ink underline underline-offset-4 pointer-coarse:min-h-11", className)}>
      {children}
      {of ? <span className="sr-only">&nbsp;{of}</span> : null}
    </Link>
  );
}
