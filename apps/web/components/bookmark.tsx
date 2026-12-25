"use client";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { useBookmarks, useToggleBookmark } from "@/lib/queries";
import { cx } from "./ui";

export function useSaved() {
  const all = useBookmarks();
  return new Set((all.data ?? []).filter((b) => b.active).map((b) => b.id));
}

/** Save / unsave toggle. Reflects the server state; optimistic, rolls back on failure. */
export function SaveButton({ id, label, compact, saved: known }: { id: string; label: string; compact?: boolean; saved?: boolean }) {
  const all = useBookmarks();
  const toggle = useToggleBookmark();
  const saved = known ?? !!all.data?.some((b) => b.id === id && b.active);
  const Icon = saved ? BookmarkCheck : Bookmark;
  return (
    <button
      data-tour="save"
      type="button"
      aria-busy={all.isPending || toggle.isPending}
      aria-pressed={all.isPending ? undefined : saved}
      aria-label={all.isPending ? "Loading saved status" : compact ? `${saved ? "Remove" : "Save"} ${label}` : undefined}
      title={compact ? (saved ? "Saved. Click to remove" : "Save for later") : undefined}
      disabled={toggle.isPending || !all.data}
      onClick={() => toggle.mutate({ id, saved })}
      className={cx(
        "inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 border text-sm font-bold transition-colors duration-150 disabled:opacity-60",
        compact ? "size-11 rounded-lg" : "rounded-xl px-4",
        saved
          ? "border-writing-ink/50 bg-writing-tint text-writing-ink"
          : "border-rule-strong/60 bg-surface text-ink-muted hover:border-primary hover:text-primary-ink",
      )}
    >
      <Icon aria-hidden className={cx("size-[1.125rem]", saved && "fill-current")} />
      {compact ? null : saved ? "Saved" : "Save"}
      {toggle.isError ? <span className="sr-only">Saving failed, try again</span> : null}
    </button>
  );
}
