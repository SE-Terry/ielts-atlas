"use client";
import { Expand, Minus, Plus, X } from "lucide-react";
import { memo, type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { assetUrl } from "@/lib/api";
import { useAsset } from "@/lib/queries";
import { Plate } from "./plate";
import { Button, Skeleton, cx } from "./ui";

/** A phone held sideways leaves no room for pages beside the test's own bars: a button opens them over the whole screen. */
const SHORT = { hides: "[@media(max-height:30rem)]:hidden", shows: "[@media(min-height:30.01rem)]:hidden" };
const tool = "w-11 px-0! focus-visible:outline-offset-[-3px]";
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
/** What is at the top edge: which page, how far down it (its height is 1), and which part of the width is in the middle. */
type Place = { page: number; down: number; across: number };

/**
 * The printed pages of a test or a document as one sheet to scroll, as in a PDF viewer. It fills a pane of the test screen, and is a
 * window of its own height on an ordinary page. The server draws each page when it is asked for: only those near are asked for.
 */
export function SourcePages({ asset, pages, label }: { asset: string; pages: number[]; label: string }) {
  const meta = useAsset(asset);
  const place = useRef<Place>({ page: 0, down: 0, across: 0.5 });
  const [full, setFull] = useState(false);
  if (meta.isPending) return <Skeleton className="h-96" />;
  const allowed = pages.filter((p) => meta.data?.pages.includes(p));
  // A picture, or nothing that may be shown: the plate says which.
  if (!allowed.length) return <Plate asset={asset} page={pages[0]} alt={label} caption={label} />;
  const sheet = { asset, pages: allowed, label, place };
  return (
    <>
      <Sheet
        {...sheet}
        resting={full}
        className={cx("max-h-[85dvh] min-h-0 flex-1 rounded-md border border-rule-strong/60", SHORT.hides)}
        button={
          <Button size="sm" variant="quiet" className={tool} aria-label="Full screen" onClick={() => setFull(true)}>
            <Expand aria-hidden className="size-4" />
          </Button>
        }
      />
      <Button size="sm" className={SHORT.shows} onClick={() => setFull(true)}>
        <Expand aria-hidden className="size-4" /> Open the {allowed.length === 1 ? "page" : `${allowed.length} pages`}
      </Button>
      {full ? <FullScreen {...sheet} onClose={() => setFull(false)} /> : null}
    </>
  );
}

type SheetProps = { asset: string; pages: number[]; label: string; /** Shared, so the full screen opens and closes at the same line. */ place: RefObject<Place> };

function FullScreen({ onClose, ...sheet }: SheetProps & { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    // On the pages, so that the arrow keys scroll them at once.
    ref.current?.querySelector("section")?.focus();
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={sheet.label} className="m-0 h-dvh max-h-none w-screen max-w-none bg-paper p-0 text-ink">
      <Sheet
        {...sheet}
        className="h-full"
        button={
          <Button size="sm" variant="quiet" className={tool} aria-label="Close full screen" onClick={() => ref.current?.close()}>
            <X aria-hidden className="size-5" />
          </Button>
        }
      />
    </dialog>
  );
}

function Sheet({ asset, pages, label, place, resting, button, className }: SheetProps & { /** Behind the full screen. */ resting?: boolean; button: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [at, setAt] = useState(place.current.page);
  // Until a page is there it keeps the room of one: A4 first, then as the first page that came.
  const [ratio, setRatio] = useState<number>();
  const sized = useCallback((r: number) => setRatio((first) => first ?? r), []);
  const step = ZOOMS.indexOf(zoom);

  /** The sizes `place` was read at. */
  const size = useRef("");
  const sizeNow = useCallback(() => [box.current?.clientWidth, box.current?.clientHeight, content.current?.offsetWidth, content.current?.offsetHeight].join(), []);

  const read = useCallback(() => {
    const el = box.current;
    // Not while the other pane is open on a phone, nor when the size has changed and the place is still to be restored.
    if (!el?.clientHeight || size.current !== sizeNow()) return;
    const all = [...el.querySelectorAll<HTMLElement>("[data-page]")];
    const under = (y: number) => all.reduce((found, p, i) => (p.offsetTop <= y ? i : found), 0);
    const page = under(el.scrollTop);
    place.current = { page, down: (el.scrollTop - all[page].offsetTop) / all[page].offsetHeight, across: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth };
    setAt(under(el.scrollTop + el.clientHeight / 2));
  }, [place, sizeNow]);

  // The same line stays in sight when a page arrives, the size changes, or the pane gets another width.
  useEffect(() => {
    if (resting || !box.current || !content.current) return;
    const el = box.current;
    const watch = new ResizeObserver(() => {
      const page = el.querySelectorAll<HTMLElement>("[data-page]")[place.current.page];
      if (!el.clientHeight || !page) return;
      size.current = sizeNow();
      const { down, across } = place.current;
      el.scrollTo({ top: page.offsetTop + down * page.offsetHeight, left: across * el.scrollWidth - el.clientWidth / 2, behavior: "instant" });
      read();
    });
    watch.observe(el);
    watch.observe(content.current);
    return () => watch.disconnect();
  }, [resting, place, read, sizeNow]);

  return (
    <div className={cx("flex flex-col overflow-hidden bg-surface-sunk", className)}>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-rule bg-surface py-1 pr-1 pl-3">
        <p className="text-sm font-bold whitespace-nowrap tabular-nums">
          <span className="max-[22rem]:sr-only">Page </span>
          {at + 1} of {pages.length}
        </p>
        <div className="flex items-center">
          <fieldset className="flex items-center">
            <legend className="sr-only">Page size</legend>
            <Button size="sm" variant="quiet" className={tool} aria-label="Smaller" disabled={step === 0} onClick={() => setZoom(ZOOMS[step - 1])}>
              <Minus aria-hidden className="size-4" />
            </Button>
            <output className="w-12 text-center text-sm tabular-nums max-[22rem]:w-10">{zoom * 100}%</output>
            <Button size="sm" variant="quiet" className={tool} aria-label="Larger" disabled={step === ZOOMS.length - 1} onClick={() => setZoom(ZOOMS[step + 1])}>
              <Plus aria-hidden className="size-4" />
            </Button>
          </fieldset>
          {button}
        </div>
      </div>
      <section
        ref={box}
        aria-label={label}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the pages are scrolled with the arrow keys
        tabIndex={0}
        onScroll={resting ? undefined : read}
        className="relative min-h-0 flex-1 overflow-auto overscroll-auto p-2 [overflow-anchor:none] focus-visible:outline-offset-[-3px]"
      >
        <div ref={content} className="mx-auto space-y-2" style={{ width: `calc(min(100%, 56rem) * ${zoom})` }}>
          {pages.map((p, i) => (
            <Page key={p} src={assetUrl(asset, p)} alt={`${label}, page ${i + 1} of ${pages.length}`} near={Math.abs(i - at) < 2} ratio={ratio ?? Math.SQRT2} onSize={sized} />
          ))}
        </div>
      </section>
    </div>
  );
}

/** One of up to several hundred: only those whose nearness changed are drawn anew. */
const Page = memo(function Page({ src, alt, near, ratio, onSize }: { src: string; alt: string; near: boolean; ratio: number; onSize: (ratio: number) => void }) {
  const [wanted, setWanted] = useState(near);
  // Those that only rush by on the way to a later page are not asked for.
  useEffect(() => {
    if (!near || wanted) return;
    const settled = setTimeout(() => setWanted(true), 150);
    return () => clearTimeout(settled);
  }, [near, wanted]);
  const [state, setState] = useState<"waiting" | "shown" | "failed">("waiting");
  const shown = state === "shown";
  return (
    <div data-page className={cx("relative overflow-hidden shadow-1", shown ? "bg-white" : "bg-surface")} style={shown ? undefined : { aspectRatio: `1 / ${ratio}` }}>
      {state === "failed" ? (
        <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center text-sm text-ink-muted">
          <p>This page could not be loaded.</p>
          <Button size="sm" onClick={() => setState("waiting")}>
            Try again
          </Button>
        </div>
      ) : (
        <>
          {near && !shown ? <Skeleton className="absolute inset-0" /> : null}
          {wanted ? (
            // biome-ignore lint/performance/noImgElement: authenticated, drawn by the server at its size
            <img
              src={src}
              alt={alt}
              decoding="async"
              onLoad={(e) => {
                onSize(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth);
                setState("shown");
              }}
              onError={() => setState("failed")}
              className={cx("block h-auto w-full", !shown && "opacity-0")}
            />
          ) : null}
        </>
      )}
    </div>
  );
});
