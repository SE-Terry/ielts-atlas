import { BookOpen, Check, ChevronLeft, ChevronRight, Circle, CircleDot, Lock } from "lucide-react";
import Link from "next/link";
import { cx } from "@/components/ui";
import type { CourseUnit, ReaderOutlineItem, ReaderPage, SkillInk, TextbookSummary } from "./types";

/* Presentational only: everything comes in through props (see ./types.ts). */

const spine: Record<SkillInk, string> = {
  writing: "from-[#e8a33f] to-[#b8741c]",
  speaking: "from-[#ec7a6f] to-[#b94a40]",
  reading: "from-[#1fae83] to-[#0d6f51]",
  listening: "from-[#4f95d4] to-[#215f96]",
  vocabulary: "from-[#a3c955] to-[#5f7d1c]",
  textbook: "from-[#d4a656] to-[#8a5f1c]",
};
const tint: Record<SkillInk, string> = {
  writing: "bg-writing-tint text-writing-ink",
  speaking: "bg-speaking-tint text-speaking-ink",
  reading: "bg-reading-tint text-reading-ink",
  listening: "bg-listening-tint text-listening-ink",
  vocabulary: "bg-vocabulary-tint text-vocabulary-ink",
  textbook: "bg-textbook-tint text-textbook-ink",
};

/**
 * A book cover. With a real cover URL it shows that image; without one it draws a plain typographic
 * jacket from the title, clearly not an imitation of the publisher's artwork.
 */
export function BookCover({ book, className }: { book: TextbookSummary; className?: string }) {
  const ink = book.ink ?? "textbook";
  return (
    <div
      className={cx(
        "relative aspect-[3/4] overflow-hidden rounded-r-lg rounded-l-sm shadow-[0_18px_30px_-16px_rgb(6_18_14/0.55),0_2px_4px_rgb(6_18_14/0.2)]",
        className,
      )}
    >
      {book.coverUrl ? (
        // biome-ignore lint/performance/noImgElement: authenticated media URL from the protected asset API
        <img src={book.coverUrl} alt="" className="size-full object-cover" loading="lazy" decoding="async" />
      ) : (
        <div className={cx("flex size-full flex-col justify-between bg-gradient-to-br p-3.5 text-white", spine[ink])}>
          <span className="text-[0.625rem] font-extrabold tracking-[0.14em] uppercase opacity-80">{book.series ?? "Textbook"}</span>
          <span className="text-[0.9375rem] leading-tight font-extrabold tracking-tight [text-wrap:balance]">{book.title}</span>
          <span className="text-[0.625rem] font-bold opacity-80">{[book.module, book.level].filter(Boolean).join(" · ")}</span>
        </div>
      )}
      <span aria-hidden className="absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-black/30 to-transparent" />
    </div>
  );
}

export function TextbookCard({ book, href }: { book: TextbookSummary; href: string }) {
  const done = book.progress?.completedUnits ?? 0;
  return (
    <Link href={href} className="group flex flex-col gap-3 rounded-2xl p-2 transition-colors duration-150 hover:bg-surface-hover">
      <BookCover book={book} className="transition-transform duration-300 group-hover:-translate-y-1 group-hover:-rotate-1 motion-reduce:transform-none" />
      <span className="min-w-0 px-1">
        <span className="line-clamp-2 font-bold text-ink group-hover:text-primary-ink">{book.title}</span>
        <span className="mt-0.5 block text-[0.8125rem] text-ink-muted">
          {book.units} units{book.readyUnits !== undefined ? ` · ${book.readyUnits} ready to practise` : ""}
        </span>
        {book.progress ? (
          <span className="mt-2 block">
            <span role="img" aria-label={`${done} of ${book.units} units completed`} className="block h-1.5 overflow-hidden rounded-full bg-surface-sunk">
              <span className="block h-full rounded-full bg-textbook" style={{ width: `${(done / Math.max(1, book.units)) * 100}%` }} />
            </span>
            <span className="mt-1 block text-xs text-ink-muted tabular-nums">
              {done} of {book.units} completed
            </span>
          </span>
        ) : null}
      </span>
    </Link>
  );
}

/** A shelf of textbooks: wraps on wide screens, scrolls sideways on phones. */
export function TextbookShelf({ books, hrefFor, title, aside }: { books: TextbookSummary[]; hrefFor: (b: TextbookSummary) => string; title: string; aside?: string }) {
  const id = `shelf-${title.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <section aria-labelledby={id}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className="text-xl font-extrabold tracking-tight text-ink">
          {title}
        </h2>
        {aside ? <span className="text-sm text-ink-muted">{aside}</span> : null}
      </div>
      {books.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-rule-strong/60 px-5 py-6 text-sm text-ink-muted">No textbooks have been imported yet.</p>
      ) : (
        <ul className="-mx-2 flex snap-x gap-3 overflow-x-auto pb-2 sm:grid sm:grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] sm:overflow-visible">
          {books.map((b) => (
            <li key={b.id} className="w-40 shrink-0 snap-start sm:w-auto">
              <TextbookCard book={b} href={hrefFor(b)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Reader frame: outline on the left, one page at a time, previous and next. */
export function ReaderFrame({
  title,
  outline,
  page,
  pages,
  hrefForPage,
}: {
  title: string;
  outline: ReaderOutlineItem[];
  page: ReaderPage;
  pages: number;
  hrefForPage: (n: number) => string;
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <nav aria-label={`${title} contents`} className="rounded-2xl border border-rule bg-surface p-3 shadow-1 lg:sticky lg:top-24 lg:self-start">
        <p className="px-2 pb-2 text-xs font-bold tracking-[0.12em] text-ink-faint uppercase">Contents</p>
        <ol className="max-h-[60dvh] overflow-y-auto">
          {outline.map((o) => {
            const current = o.page <= page.number && !outline.some((x) => x.page > o.page && x.page <= page.number);
            return (
              <li key={o.id}>
                <Link
                  href={hrefForPage(o.page)}
                  aria-current={current ? "location" : undefined}
                  className={cx(
                    "flex min-h-10 items-center justify-between gap-3 rounded-lg px-2 text-sm",
                    o.depth ? "pl-5 text-ink-muted" : "font-bold text-ink",
                    current ? "bg-textbook-tint text-textbook-ink" : "hover:bg-surface-hover",
                  )}
                >
                  <span className="min-w-0 truncate">{o.label}</span>
                  <span className="text-xs tabular-nums opacity-70">{o.page}</span>
                </Link>
              </li>
            );
          })}
        </ol>
      </nav>
      <div>
        <figure className="mx-auto max-w-3xl rounded-2xl border border-rule bg-surface-raised p-4 shadow-2 sm:p-8">
          {page.imageUrl ? (
            // biome-ignore lint/performance/noImgElement: authenticated page image from the protected asset API
            <img src={page.imageUrl} alt={page.alt ?? `Page ${page.number}`} className="mx-auto w-full" loading="lazy" decoding="async" />
          ) : (
            <div className="prose-reading font-serif whitespace-pre-wrap text-[1.0625rem] leading-relaxed">{page.text}</div>
          )}
          <figcaption className="mt-4 text-center text-xs text-ink-muted tabular-nums">
            Page {page.number} of {pages}
          </figcaption>
        </figure>
        <nav aria-label="Pages" className="mx-auto mt-4 flex max-w-3xl items-center justify-between">
          {page.number > 1 ? (
            <Link href={hrefForPage(page.number - 1)} className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 font-bold text-primary-ink hover:bg-primary-tint">
              <ChevronLeft aria-hidden className="size-4" /> Previous page
            </Link>
          ) : (
            <span />
          )}
          {page.number < pages ? (
            <Link href={hrefForPage(page.number + 1)} className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 font-bold text-primary-ink hover:bg-primary-tint">
              Next page <ChevronRight aria-hidden className="size-4" />
            </Link>
          ) : null}
        </nav>
      </div>
    </div>
  );
}

const lessonState = {
  not_started: { icon: Circle, label: "Not started", tone: "text-ink-faint" },
  in_progress: { icon: CircleDot, label: "In progress", tone: "text-warn" },
  completed: { icon: Check, label: "Completed", tone: "text-correct" },
  unavailable: { icon: Lock, label: "Not available yet", tone: "text-ink-faint" },
} as const;

/** A course: units as stamped sections, lessons as rows with their real status. */
export function CourseOutline({ units }: { units: CourseUnit[] }) {
  return (
    <ol className="space-y-5">
      {units.map((u, ui) => {
        const done = u.lessons.filter((l) => l.status === "completed").length;
        return (
          <li key={u.id} className="overflow-hidden rounded-2xl border border-rule bg-surface shadow-1">
            <div className="flex items-center justify-between gap-4 border-b border-rule bg-surface-sunk/60 px-4 py-3 sm:px-5">
              <h3 className="font-extrabold tracking-tight">
                <span className="mr-2 text-textbook-ink tabular-nums">Unit {ui + 1}</span>
                {u.title}
              </h3>
              <span className="text-xs text-ink-muted tabular-nums">
                {done} of {u.lessons.length} done
              </span>
            </div>
            <ul className="divide-y divide-rule">
              {u.lessons.map((l) => {
                const s = lessonState[l.status];
                const Icon = s.icon;
                const body = (
                  <>
                    <Icon aria-hidden className={cx("size-5 shrink-0", s.tone)} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">{l.title}</span>
                      <span className="text-xs text-ink-muted">
                        {s.label}
                        {l.minutes ? ` · about ${l.minutes} min` : ""}
                      </span>
                    </span>
                    <span className={cx("rounded-md px-2 py-0.5 text-xs font-bold capitalize", tint[l.skill])}>{l.skill}</span>
                  </>
                );
                return (
                  <li key={l.id}>
                    {l.href && l.status !== "unavailable" ? (
                      <Link href={l.href} className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-surface-hover sm:px-5">
                        {body}
                      </Link>
                    ) : (
                      <div className="flex min-h-14 items-center gap-3 px-4 py-2.5 opacity-75 sm:px-5">{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}

export function EmptyShelf() {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-rule-strong/60 bg-surface/60 px-5 py-6 text-center sm:flex-row sm:text-left">
      {/* biome-ignore lint/performance/noImgElement: static decorative WebP */}
      <img src="/illustrations/book-stack.webp" alt="" width={640} height={480} loading="lazy" decoding="async" className="w-44 shrink-0" />
      <div>
        <BookOpen aria-hidden className="mb-1 hidden size-5 text-textbook-ink sm:block" />
        <p className="font-bold">Textbooks are on the way</p>
        <p className="mt-1 max-w-prose text-sm text-ink-muted">Imported textbooks appear here with their units and any practice that is ready.</p>
      </div>
    </div>
  );
}
