"use client";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Button, cx, Tag } from "@/components/ui";
import { cardAt, lit, PHONE } from "@/lib/walkthrough/place";
import type { Step, Tour } from "@/lib/walkthrough/tours";

/** The sticky top bar, with a little air. */
const HEADER = 76;
const GAP = 12;
const PATIENCE = 8000;

const seen = (el: Element) => el.getClientRects().length > 0 && el.getBoundingClientRect().height > 0 && getComputedStyle(el).visibility !== "hidden";
const all = (name: string) => [...document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)];
const find = (name: string) => all(name).find(seen);

type Shown = { at: string; title: string; text: string; press?: string };
/** The steps of this tour that this page has, with the words that fit the element that was found. */
function present(steps: Step[]): Shown[] {
  return steps.flatMap((s) => {
    const target = [{ at: s.at }, ...(s.or ?? [])].find((t) => find(t.at) || (s.press && find(s.press) && all(t.at).length));
    return target ? [{ press: s.press, title: s.title, text: s.text, ...target }] : [];
  });
}

/** A fixed bar never moves, and a sticky one that can be seen is already in place. */
function stays(el: HTMLElement) {
  for (let e: HTMLElement | null = el; e; e = e.parentElement) {
    const { position } = getComputedStyle(e);
    if (position === "fixed") return true;
    if (position === "sticky") {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= window.innerHeight;
    }
  }
  return false;
}

/** The scroll areas around an element, which cut off what is outside them. */
function around(el: HTMLElement) {
  const areas: HTMLElement[] = [];
  for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).overflowY !== "visible") areas.push(e);
  return areas;
}

/** The part of the element that the learner can see: not what is scrolled away, or behind the bar at the bottom. */
function inSight(el: HTMLElement, areas: HTMLElement[]) {
  let { left, top, right, bottom } = el.getBoundingClientRect();
  for (const area of areas) {
    const r = area.getBoundingClientRect();
    [left, top, right, bottom] = [Math.max(left, r.left), Math.max(top, r.top), Math.min(right, r.right), Math.min(bottom, r.bottom)];
  }
  bottom = Math.min(bottom, floorOf(el));
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : undefined;
}

/** Where the page ends for the eye: above the bar at the bottom, on the screens that have one. */
function floorOf(el: HTMLElement) {
  const bar = [...document.querySelectorAll<HTMLElement>("[data-tour-floor]")].find(seen);
  return bar && !bar.contains(el) ? bar.getBoundingClientRect().top - 10 : window.innerHeight;
}

function bringIntoView(el: HTMLElement, card: HTMLElement) {
  if (stays(el)) return;
  // The nearest scroll area first: the panes of the practice screens scroll by themselves.
  el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  const r = el.getBoundingClientRect();
  const phone = window.innerWidth < PHONE;
  const room = (phone ? window.innerHeight : floorOf(el)) - HEADER - (phone || r.width > window.innerWidth - 2 * card.offsetWidth ? card.offsetHeight + 2 * GAP : GAP);
  const top = HEADER + (r.height < room ? (room - r.height) / 2 : GAP);
  window.scrollBy({ top: r.top - top, behavior: "instant" });
}

/**
 * One tour over the page it explains: the page is dimmed, one element is lit, a card says what it is for.
 * It is a modal dialog, so the page behind can be seen and scrolled but not pressed.
 */
export function Spotlight({ tour, skip, example, finish, onDone, onClose }: { tour: Tour; skip: boolean; example: boolean; finish: string; onDone: () => void; onClose: () => void }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const light = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const forward = useRef<HTMLButtonElement>(null);
  const placed = useRef(false);
  /** Null until the page has finished loading. */
  const [steps, setSteps] = useState<Shown[] | null>(null);
  const [n, setN] = useState(0);
  const step = steps?.[n];
  const end = steps !== null && n >= steps.length - 1;

  useLayoutEffect(() => {
    const before = document.activeElement;
    dialog.current?.showModal();
    forward.current?.focus();
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  // Wait until the page has its content: the first moment without placeholders in which something can be lit.
  useEffect(() => {
    const began = performance.now();
    let quiet = 0;
    const timer = setInterval(() => {
      const found = present(tour.steps);
      const loading = [...document.querySelectorAll("main .animate-pulse")].some(seen);
      quiet = found.length && !loading ? quiet + 1 : 0;
      if (quiet < 3 && performance.now() - began < PATIENCE) return;
      clearInterval(timer);
      setSteps(found);
    }, 100);
    return () => clearInterval(timer);
  }, [tour]);

  const go = useCallback(
    (to: number) => {
      if (!steps || to < 0) return;
      if (to >= steps.length) onDone();
      else setN(to);
      forward.current?.focus();
    },
    [steps, onDone],
  );

  // Show the element, then keep the light on it while the page scrolls, loads or changes its size.
  useLayoutEffect(() => {
    const glow = light.current;
    const box = card.current;
    if (!glow || !box) return;
    let frame = 0;
    let last = "";
    const began = performance.now();
    if (step && !find(step.at) && step.press) find(step.press)?.click();
    let el: HTMLElement | undefined;
    let areas: HTMLElement[] = [];
    let brought = false;
    const follow = () => {
      if (!el?.isConnected || !seen(el)) {
        el = step && find(step.at);
        areas = el ? around(el) : [];
      }
      if (el && !brought) {
        bringIntoView(el, box);
        brought = true;
      }
      const view = { width: window.innerWidth, height: window.innerHeight };
      const size = { width: box.offsetWidth, height: box.offsetHeight };
      const r = el && inSight(el, areas);
      const now = [r?.left, r?.top, r?.width, r?.height, view.width, view.height, size.width, size.height].join();
      if (now !== last) {
        last = now;
        // It glides to a new step, and stays on its element without delay while the page moves.
        const glide = String(placed.current && performance.now() - began < 60);
        glow.dataset.glide = glide;
        box.dataset.glide = glide;
        placed.current ||= Boolean(step);
        if (r) {
          const area = lit(r, view);
          const at = cardAt(area, size, view);
          // On a phone the lit area ends where the card begins, above it or below it.
          if (view.width < PHONE) {
            const end = area.top + area.height;
            const top = at.top > area.top ? area.top : Math.max(area.top, at.top + size.height + 8);
            Object.assign(area, { top, height: Math.max(24, (at.top > area.top ? Math.min(end, at.top - 8) : end) - top) });
          }
          Object.assign(glow.style, { left: `${area.left}px`, top: `${area.top}px`, width: `${area.width}px`, height: `${area.height}px` });
          Object.assign(box.style, { left: `${at.left}px`, top: `${at.top}px` });
        } else {
          Object.assign(glow.style, { left: "50%", top: "50%", width: "0px", height: "0px" });
          Object.assign(box.style, { left: `${(view.width - size.width) / 2}px`, top: `${(view.height - size.height) / 2}px` });
        }
        glow.dataset.on = String(Boolean(r));
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [step]);

  // The pages have their own keys (flashcards, the book reader): none of them may act while a tour is open.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        const to = n + (e.key === "ArrowRight" ? 1 : -1);
        if (steps && to < steps.length) go(to);
      }
    };
    const quiet = (e: Event) => e.stopImmediatePropagation();
    window.addEventListener("keydown", key, true);
    window.addEventListener("keyup", quiet, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("keyup", quiet, true);
    };
  }, [go, n, steps]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={onClose}
      className="fixed inset-0 m-0 size-full max-h-none max-w-none overflow-hidden bg-transparent backdrop:bg-transparent"
    >
      <div ref={light} aria-hidden className="spotlight" />
      <div ref={card} className="spotlight-card rise absolute flex max-h-[calc(100dvh-24px)] w-[min(23rem,calc(100vw-24px))] flex-col overflow-y-auto rounded-2xl border border-rule bg-surface-raised p-5 text-ink shadow-3 max-[25rem]:p-4 [@media(max-height:30rem)]:w-[19rem] [@media(max-height:30rem)]:p-4">
        <div className="mb-3 flex items-center gap-3">
          <div aria-hidden className="flex flex-1 gap-1">
            {(steps ?? tour.steps).map((s, i) => (
              <span key={s.at} className={cx("h-1 flex-1 rounded-full", steps && i <= n ? "bg-primary" : "bg-rule")} />
            ))}
          </div>
          {skip ? null : (
            <button type="button" aria-label="Close the tour" onClick={onClose} className="-my-2 -mr-2 inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-muted hover:bg-surface-hover hover:text-ink">
              <X aria-hidden className="size-5" />
            </button>
          )}
        </div>
        <div aria-live="polite" aria-atomic="true">
          <h2 id={`${id}-title`} className="text-xl leading-snug font-extrabold tracking-tight text-balance">
            {step ? step.title : steps ? "Nothing to show here yet" : tour.title}
          </h2>
          <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-pretty">
            {step ? step.text : steps ? "This page has no content at the moment, or it could not be loaded. Come back to this tour later." : "One moment. The page is loading."}
          </p>
          {steps && steps.length > 1 ? <p className="sr-only">{`Step ${n + 1} of ${steps.length}`}</p> : null}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <span aria-hidden className="text-sm text-ink-muted tabular-nums">
            {example ? <Tag className="mr-2.5">Example</Tag> : null}
            {steps && steps.length > 1 ? `${n + 1} of ${steps.length}` : ""}
          </span>
          <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
            {skip && !end ? (
              <Button variant="quiet" onClick={onClose}>
                Skip
              </Button>
            ) : null}
            {n > 0 ? (
              <Button aria-label="Back" onClick={() => go(n - 1)} className="px-3">
                <ArrowLeft aria-hidden className="size-4" />
                <span className={cx("max-[25rem]:sr-only", end && "sr-only")}>Back</span>
              </Button>
            ) : null}
            <Button ref={forward} variant="primary" aria-disabled={!steps} onClick={() => (steps?.length ? go(n + 1) : steps ? onClose() : undefined)} className={cx(!steps && "opacity-60")}>
              {!end ? "Next" : steps?.length ? finish : "Close"}
              {!end ? <ArrowRight aria-hidden className="size-4" /> : null}
            </Button>
          </span>
        </div>
      </div>
    </dialog>
  );
}
