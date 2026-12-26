"use client";
import { X } from "lucide-react";
import { usePathname } from "next/navigation";
import { type ReactNode, createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { LinkButton, cx } from "@/components/ui";
import { useWord } from "@/lib/queries";
import { type Box, place, selectable, selectedForm } from "@/lib/words";
import { AddWord } from "./own";
import { CambridgeLink, Meanings, VietnameseLine } from "./parts";

/*
 * Word look-up: select a word or a short phrase and a card opens with its Vietnamese, a simple meaning and
 * Cambridge. It works only inside <LookUp>. Mock exams, diagnostic tests and practice under test conditions are
 * rendered without it, so nothing there can open the card or ask for a word.
 */
type Open = (text: string, at: () => Box | null) => void;
const LookUpContext = createContext<Open | null>(null);
/** Opens the card for a text; null where look-up is off. */
export const useOpenCard = () => useContext(LookUpContext);

// Boxes the learner writes in, layers above the page, the card itself, and anything that asks for quiet.
const QUIET = "input, textarea, select, dialog, [contenteditable=true], [data-look-up-card], [data-no-look-up]";
const PHONE = "(max-width: 39.99rem), (pointer: coarse)";

/** Where the text stands now; null once it is gone from the page (its range is then empty). */
export const boxOf = (range: Range): Box | null => {
  if (range.collapsed) return null;
  const r = range.getBoundingClientRect();
  return r.width || r.height ? r : null;
};

export function LookUp({ children, practice }: { children: ReactNode; practice?: boolean }) {
  const area = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLElement | null>(null);
  const [shown, setShown] = useState<{ text: string; at: () => Box | null; pressed: boolean } | null>(null);
  const path = usePathname();

  const show = useCallback((text: string, at: () => Box | null, pressed: boolean) => {
    back.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setShown({ text, at, pressed });
  }, []);
  const close = useCallback(() => {
    const inside = card.current?.contains(document.activeElement);
    setShown(null);
    if (inside) back.current?.focus();
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page, another text
  useEffect(() => setShown(null), [path]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let held = false;
    let changed = false;
    const read = () => {
      changed = false;
      const s = window.getSelection();
      if (!s?.rangeCount || s.isCollapsed) return;
      const range = s.getRangeAt(0).cloneRange();
      // Text selected inside a box the learner writes in is not in the range.
      if (!range.toString().trim()) return;
      const node = range.commonAncestorContainer;
      const el = node instanceof Element ? node : node.parentElement;
      // In a passage the Highlight menu shows the word itself; where that did not open, as on phones, the card does.
      if (!el || card.current?.contains(el) || document.querySelector("[data-marks-menu]")) return;
      const text = area.current?.contains(el) && !el.closest(QUIET) ? selectable(s.toString()) : null;
      if (text) show(text, () => boxOf(range), false);
      // The selection has grown into something else: the card would be about a word that is not selected any more.
      else setShown(null);
    };
    const soon = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(read, ms);
    };
    // Only a new selection counts: a press on a button leaves the old one standing and must not bring the card back.
    const select = () => {
      changed = true;
      if (!held) soon(350);
    };
    const down = (e: PointerEvent) => {
      // Only a mouse tells for certain that it was let go. A phone may keep a long press for itself.
      held = e.pointerType === "mouse";
      clearTimeout(timer);
      if (!card.current?.contains(e.target as Node)) setShown(null);
    };
    const up = () => {
      held = false;
      if (changed) soon(120);
    };
    document.addEventListener("selectionchange", select);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", select);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
    };
  }, [show]);

  const open = useMemo<Open>(() => (text, at) => show(text, at, true), [show]);
  return (
    <LookUpContext.Provider value={open}>
      <div ref={area} className="contents">
        {children}
      </div>
      {shown ? <Card key={shown.text} box={card} area={area} {...shown} practice={practice} onClose={close} /> : null}
    </LookUpContext.Provider>
  );
}

function Card({ box, area, text, at, pressed, practice, onClose }: { box: React.RefObject<HTMLDivElement | null>; area: React.RefObject<HTMLDivElement | null>; text: string; at: () => Box | null; pressed: boolean; practice?: boolean; onClose: () => void }) {
  const { look, vietnamese } = useWord({ text });
  const path = usePathname();
  const shut = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [sheet, setSheet] = useState(() => matchMedia(PHONE).matches);
  const [style, setStyle] = useState<React.CSSProperties>({ visibility: "hidden" });
  // Nothing opens until a dictionary has the word.
  const found = look.data?.state === "found" && look.data.word ? look.data : null;
  const ready = !!found;

  useEffect(() => {
    const media = matchMedia(PHONE);
    const change = () => setSheet(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);
  // The word can leave the page while the card is open, as when a flashcard is graded with a key.
  useEffect(() => {
    if (!area.current) return;
    const watch = new MutationObserver(() => at() ?? onClose());
    watch.observe(area.current, { childList: true, characterData: true, subtree: true });
    return () => watch.disconnect();
  }, [area, at, onClose]);
  // Opened with a button, it takes the focus; opened by selecting, it leaves the selection and the focus alone.
  useEffect(() => {
    if (ready && pressed) shut.current?.focus();
  }, [ready, pressed]);
  // Beside the word, also when the page scrolls or the card grows.
  useLayoutEffect(() => {
    const el = box.current;
    if (!ready || sheet || !el) return;
    const put = () => {
      const word = at();
      if (!word || word.top + word.height < 0 || word.top > window.innerHeight) return onClose();
      // Its height with nothing scrolled away, whatever it was made to fit before.
      const hidden = body.current ? body.current.scrollHeight - body.current.clientHeight : 0;
      setStyle(place(word, { width: el.offsetWidth, height: el.offsetHeight + hidden }, { width: window.innerWidth, height: window.innerHeight }));
    };
    put();
    const size = new ResizeObserver(put);
    size.observe(el);
    document.addEventListener("scroll", put, true);
    window.addEventListener("resize", put);
    return () => {
      size.disconnect();
      document.removeEventListener("scroll", put, true);
      window.removeEventListener("resize", put);
    };
  }, [ready, sheet, at, onClose, box]);

  if (!found?.word || !vietnamese) return null;
  const form = selectedForm(text, found.word);
  const page = found.entry ? `/vocabulary/${found.entry}` : null;
  return (
    <div
      ref={box}
      data-look-up-card
      role="dialog"
      aria-label={`Meaning of ${found.word}`}
      style={sheet ? undefined : style}
      className={cx(
        "fixed z-50 flex flex-col border border-rule bg-surface-raised text-ink",
        sheet
          ? "inset-x-0 bottom-0 max-h-[60dvh] rounded-t-xl px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-3"
          : "w-[min(23rem,calc(100vw-1.5rem))] rounded-lg px-4 pt-4 pb-3 shadow-2",
      )}
    >
      <div className="flex shrink-0 items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-xl font-extrabold tracking-tight break-words">{found.word}</h2>
          {form ? <p className="text-sm text-ink-muted">You selected “{form}”. This is the word it comes from.</p> : null}
        </div>
        <button ref={shut} type="button" aria-label="Close" onClick={onClose} className="-mt-1.5 -mr-1.5 inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-surface-hover">
          <X aria-hidden className="size-5" />
        </button>
      </div>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a long entry scrolls with the keyboard too */}
      <div ref={body} tabIndex={0} className="mt-2 min-h-0 space-y-3 overflow-y-auto">
        <VietnameseLine vietnamese={vietnamese} />
        <Meanings found={found} />
      </div>
      {/* Always in sight, however long the entry is. */}
      <div className="mt-3 flex shrink-0 flex-wrap gap-2 border-t border-rule pt-3">
        <AddWord text={text} link={!page} newTab={practice} />
        <CambridgeLink word={found.word} />
        {page && page !== path ? (
          // A practice stays open in its own tab.
          <LinkButton size="sm" variant="quiet" href={page} {...(practice ? { target: "_blank" } : {})}>
            Open in Vocabulary
          </LinkButton>
        ) : null}
      </div>
    </div>
  );
}
