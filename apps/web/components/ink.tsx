/** The skill a mark belongs to, so marks carry that skill's ink. */
export function inkFor(mark: string): "writing" | "speaking" | "reading" | "listening" | "vocabulary" | "textbook" | "ai" {
  if (mark==="WB") return "textbook";
  if (mark==="AI") return "ai";
  if (/^(AW|GW|W)/.test(mark)) return "writing";
  if (/^S/.test(mark)) return "speaking";
  if (/^R/.test(mark)) return "reading";
  if (/^L(?!IB)/.test(mark)) return "listening";
  if (/^(V|PHR)/.test(mark)) return "vocabulary";
  return "textbook";
}

export const inkClass = {
  writing: "border-writing-ink/55 bg-writing-tint text-writing-ink",
  speaking: "border-speaking-ink/55 bg-speaking-tint text-speaking-ink",
  reading: "border-reading-ink/55 bg-reading-tint text-reading-ink",
  listening: "border-listening-ink/55 bg-listening-tint text-listening-ink",
  vocabulary: "border-vocabulary-ink/55 bg-vocabulary-tint text-vocabulary-ink",
  textbook: "border-textbook-ink/55 bg-textbook-tint text-textbook-ink",
  ai: "border-ai-ink/55 bg-ai-tint text-ai-ink",
} as const;

/** A small inked stamp: the item's code in its skill's colour. */
export function ShelfMark({ mark, className }: { mark: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={[
        "inline-flex h-7 min-w-12 items-center justify-center rounded-md border-[1.5px] px-1.5 text-xs font-extrabold tracking-[0.04em] tabular-nums",
        inkClass[inkFor(mark)],
        className,
      ].filter(Boolean).join(" ")}
    >
      {mark}
    </span>
  );
}
