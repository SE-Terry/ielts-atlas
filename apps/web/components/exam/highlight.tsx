"use client";
import { Highlighter, NotebookPen, StickyNote, Trash2, X } from "lucide-react";
import { type ReactNode, createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { cx } from "@/components/ui";
import { WordInMenu } from "@/components/words/in-menu";
import { boxOf, useOpenCard } from "@/components/words/look-up";
import { type Box, selectable } from "@/lib/words";

/*
 * Highlight and notes, as in the computer-delivered test: select words in a passage or the
 * questions, then choose Highlight or Note (right-click opens the same menu; right-clicking a
 * highlight offers Clear). Marks are drawn with the CSS Custom Highlight API, so the passage's
 * DOM and words are never touched. They are kept on this device per session and text block.
 * Where word look-up is on (never in a test), the menu also shows the word's Vietnamese.
 */

type Mark = { id: string; block: string; start: number; end: number; quote: string; note?: string };
type Store = { marks: Mark[]; add: (m: Omit<Mark, "id">) => Mark; update: (id: string, note: string) => void; remove: (ids: string[]) => void };

const MarksContext = createContext<Store | null>(null);
const supported = () => typeof CSS !== "undefined" && "highlights" in CSS && typeof Highlight !== "undefined";

export function MarksProvider({ session, children }: { session: string; children: ReactNode }) {
  const key = `atlas-marks:${session}`;
  const [marks, setMarks] = useState<Mark[]>([]);
  useEffect(() => {
    try {
      setMarks(JSON.parse(localStorage.getItem(key) ?? "[]"));
    } catch {}
  }, [key]);
  const save = useCallback(
    (next: Mark[]) => {
      setMarks(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {}
    },
    [key],
  );
  const store: Store = {
    marks,
    add: (m) => {
      const mark = { ...m, id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` };
      save([...marks, mark]);
      return mark;
    },
    update: (id, note) => save(marks.map((m) => (m.id === id ? { ...m, note } : m))),
    remove: (ids) => save(marks.filter((m) => !ids.includes(m.id))),
  };
  return <MarksContext.Provider value={store}>{children}</MarksContext.Provider>;
}

/** Character offset of a DOM position inside `root`, counting text nodes only. */
function offsetOf(root: Node, node: Node, offset: number) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let total = 0;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n === node) return total + offset;
    total += n.textContent?.length ?? 0;
  }
  // `node` is an element: count the text before its offset-th child.
  if (node.nodeType === Node.ELEMENT_NODE) {
    const range = document.createRange();
    range.setStart(root, 0);
    range.setEnd(node, offset);
    return range.toString().length;
  }
  return total;
}

function rangeFor(root: Node, start: number, end: number) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let total = 0;
  let begun = false;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const len = n.textContent?.length ?? 0;
    if (!begun && start <= total + len) {
      range.setStart(n, start - total);
      begun = true;
    }
    if (begun && end <= total + len) {
      range.setEnd(n, end - total);
      return range;
    }
    total += len;
  }
  return null;
}

// Every block registers its live ranges; the two highlight registries are rebuilt from all of them.
const live = new Map<string, { marks: Range[]; notes: Range[] }>();
function repaint() {
  if (!supported()) return;
  const marks = [...live.values()].flatMap((v) => v.marks);
  const notes = [...live.values()].flatMap((v) => v.notes);
  CSS.highlights.set("exam-mark", new Highlight(...marks));
  CSS.highlights.set("exam-note", new Highlight(...notes));
}

/**
 * A block of text the learner can highlight and annotate. `block` must be stable for the same
 * text (for example the section id plus the passage view), so marks come back after a reload.
 */
export function Markable({ block, children, className }: { block: string; children: ReactNode; className?: string }) {
  const store = useContext(MarksContext);
  const root = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; start: number; end: number; quote: string; hits: string[]; word?: Box; range?: Range } | null>(null);
  const openCard = useOpenCard();
  const [editing, setEditing] = useState<Mark | null>(null);
  const instance = useId();
  const mine = store?.marks.filter((m) => m.block === block) ?? [];

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !supported()) return;
    const marks: Range[] = [];
    const notes: Range[] = [];
    for (const m of mine) {
      const r = rangeFor(el, m.start, m.end);
      if (r && r.toString() === m.quote) (m.note ? notes : marks).push(r);
    }
    live.set(instance, { marks, notes });
    repaint();
    return () => {
      live.delete(instance);
      repaint();
    };
  });

  const selection = () => {
    const el = root.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return null;
    const r = sel.getRangeAt(0);
    if (!el.contains(r.commonAncestorContainer)) return null;
    // The menu stands inside the block: text selected in it, to copy the Vietnamese, is not the passage's.
    const node = r.commonAncestorContainer;
    if ((node instanceof Element ? node : node.parentElement)?.closest("[data-marks-menu]")) return null;
    const start = offsetOf(el, r.startContainer, r.startOffset);
    const end = offsetOf(el, r.endContainer, r.endOffset);
    return { start, end, quote: r.toString(), rect: r.getBoundingClientRect(), range: r.cloneRange() };
  };

  const open = (x: number, y: number) => {
    const s = selection();
    const el = root.current;
    let at = s?.start ?? -1;
    if ((!s || s.start === s.end) && el) {
      // Caret position under the pointer, to find a highlight to clear.
      const pos = (document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null }).caretPositionFromPoint?.(x, y);
      if (pos && el.contains(pos.offsetNode)) at = offsetOf(el, pos.offsetNode, pos.offset);
    }
    const hits = mine.filter((m) => at >= m.start && at <= m.end).map((m) => m.id);
    if ((!s || s.start === s.end || !s.quote.trim()) && !hits.length) return false;
    setMenu({ x, y, start: s?.start ?? 0, end: s?.end ?? 0, quote: s?.quote ?? "", hits, word: s?.rect, range: s?.range });
    return true;
  };

  if (!store || !supported()) return <div className={className}>{children}</div>;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: listens for text selections made inside (mouse or Shift+arrow keys); the menu it opens is keyboard operable
    <div
      ref={root}
      className={cx("relative", className)}
      onContextMenu={(e) => {
        if (open(e.clientX, e.clientY)) e.preventDefault();
      }}
      onMouseUp={() => {
        const s = selection();
        if (s && s.end > s.start && s.quote.trim()) setMenu({ x: s.rect.left + s.rect.width / 2, y: s.rect.top, start: s.start, end: s.end, quote: s.quote, hits: [], word: s.rect, range: s.range });
      }}
      onKeyUp={(e) => {
        if (!e.shiftKey) return;
        const s = selection();
        if (s && s.end > s.start && s.quote.trim()) setMenu({ x: s.rect.left + s.rect.width / 2, y: s.rect.top, start: s.start, end: s.end, quote: s.quote, hits: [], word: s.rect, range: s.range });
      }}
    >
      {children}
      {menu ? (
        <MarkMenu
          x={menu.x}
          y={menu.y}
          zoom={root.current?.currentCSSZoom ?? 1}
          canMark={menu.end > menu.start && !!menu.quote.trim()}
          canClear={menu.hits.length > 0}
          text={openCard && menu.word && menu.end > menu.start ? selectable(menu.quote) : null}
          bottom={menu.word ? menu.word.top + menu.word.height : menu.y}
          onMeaning={() => {
            const { range, quote } = menu;
            setMenu(null);
            if (range) openCard?.(selectable(quote) ?? quote, () => boxOf(range));
          }}
          onClose={() => setMenu(null)}
          onHighlight={() => {
            store.add({ block, start: menu.start, end: menu.end, quote: menu.quote });
            window.getSelection()?.removeAllRanges();
            setMenu(null);
          }}
          onNote={() => {
            const m = store.add({ block, start: menu.start, end: menu.end, quote: menu.quote, note: "" });
            window.getSelection()?.removeAllRanges();
            setMenu(null);
            setEditing(m);
          }}
          onClear={() => {
            store.remove(menu.hits);
            setMenu(null);
          }}
        />
      ) : null}
      {editing ? <NoteEditor mark={editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

/** Keeps the middle of a menu this far from both sides of the window. */
const across = (x: number, half: number) => Math.min(Math.max(x, half), window.innerWidth - half);
/** Height the menu may need above the selection once the word has come. */
const WORD_ROOM = 290;

function MarkMenu({
  x,
  y,
  zoom,
  canMark,
  canClear,
  text,
  bottom,
  onMeaning,
  onHighlight,
  onNote,
  onClear,
  onClose,
}: {
  x: number;
  y: number;
  /** The text size of the exam frame. The menu grows with it, so its place on the screen is divided by it. */
  zoom: number;
  canMark: boolean;
  canClear: boolean;
  /** The word to look up; null where look-up is off. */
  text: string | null;
  bottom: number;
  onMeaning: () => void;
  onHighlight: () => void;
  onNote: () => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  }, []);
  useEffect(() => {
    const away = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const t = setTimeout(() => document.addEventListener("pointerdown", away), 0);
    document.addEventListener("keydown", esc);
    document.addEventListener("scroll", onClose, true);
    return () => {
      clearTimeout(t);
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
      document.removeEventListener("scroll", onClose, true);
    };
  }, [onClose]);
  const item = "flex min-h-10 w-full items-center gap-2 px-3 text-left text-sm font-bold text-exam-ink hover:bg-exam-bar focus-visible:bg-exam-bar";
  const frame = "fixed z-50 -translate-x-1/2 overflow-hidden rounded-[4px] border border-exam-rule-strong bg-exam-surface shadow-[0_6px_18px_rgb(0_0_0/0.2)]";
  const menu = (
    <div role="menu" aria-label="Text tools" className="min-w-40 py-1">
      {canMark ? (
        <>
          <button type="button" role="menuitem" className={item} onClick={onHighlight}>
            <Highlighter aria-hidden className="size-4" /> Highlight
          </button>
          <button type="button" role="menuitem" className={item} onClick={onNote}>
            <StickyNote aria-hidden className="size-4" /> Note
          </button>
        </>
      ) : null}
      {canClear ? (
        <button type="button" role="menuitem" className={item} onClick={onClear}>
          <X aria-hidden className="size-4" /> Clear
        </button>
      ) : null}
    </div>
  );
  if (!text)
    return (
      <div ref={ref} data-marks-menu className={cx(frame, "-translate-y-full")} style={{ left: across(x, 90 * zoom) / zoom, top: Math.max(y - 8, 70) / zoom }}>
        {menu}
      </div>
    );
  // The word comes in on the far side of the buttons, so that they do not move under the pointer.
  const above = y > WORD_ROOM * zoom;
  return (
    <div
      ref={ref}
      data-marks-menu
      className={cx(frame, "flex", above ? "-translate-y-full flex-col-reverse [&>*+*]:border-b" : "flex-col [&>*+*]:border-t")}
      style={{ left: across(x, 140 * zoom) / zoom, top: (above ? y - 8 : bottom + 8) / zoom }}
    >
      {menu}
      <WordInMenu text={text} onMeaning={onMeaning} />
    </div>
  );
}

function NoteEditor({ mark, onClose }: { mark: Mark; onClose: () => void }) {
  const store = useContext(MarksContext);
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState(mark.note ?? "");
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label="Note"
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-[4px] border border-exam-rule-strong bg-exam-surface p-4 text-exam-ink backdrop:bg-black/30"
    >
      <p className="text-xs text-exam-muted">Note on</p>
      <p className="mt-0.5 line-clamp-3 text-sm italic">&ldquo;{mark.quote}&rdquo;</p>
      <label htmlFor={`note-${mark.id}`} className="mt-3 block text-sm font-bold">
        Your note
      </label>
      <textarea
        id={`note-${mark.id}`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={500}
        rows={4}
        className="mt-1 w-full rounded-[3px] border border-exam-rule-strong bg-exam-surface p-2 text-[0.9375rem] text-exam-ink"
      />
      <div className="mt-3 flex justify-end gap-2">
        <button
          type="button"
          className="min-h-10 rounded-[3px] border border-exam-rule-strong px-3 text-sm font-bold"
          onClick={() => {
            if (!mark.note && !text.trim()) store?.remove([mark.id]);
            ref.current?.close();
          }}
        >
          Cancel
        </button>
        <button
          type="button"
          className="min-h-10 rounded-[3px] bg-exam-accent px-3 text-sm font-bold text-exam-on-accent"
          onClick={() => {
            store?.update(mark.id, text.trim() || " ");
            ref.current?.close();
          }}
        >
          Save note
        </button>
      </div>
    </dialog>
  );
}

/** Header tool listing every note in this session, with edit and delete. */
export function NotesButton() {
  const store = useContext(MarksContext);
  const id = useId();
  const [editing, setEditing] = useState<Mark | null>(null);
  if (!store || !supported()) return null;
  const notes = store.marks.filter((m) => m.note !== undefined);
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-label={`Notes, ${notes.length}`}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-[3px] border border-exam-rule bg-exam-surface px-2.5 text-[0.8125rem] font-bold text-exam-ink hover:bg-exam-bar pointer-coarse:min-h-11"
      >
        <NotebookPen aria-hidden className="size-4" />
        <span className="hidden md:inline">Notes</span>
        <span className="tabular-nums">{notes.length}</span>
      </button>
      <div
        id={id}
        popover="auto"
        role="dialog"
        aria-label="Notes"
        className="exam-pop m-0 w-[min(26rem,calc(100vw-1.5rem))] rounded-[4px] border border-exam-rule-strong bg-exam-surface p-4 text-exam-ink shadow-[0_8px_24px_rgb(0_0_0/0.18)]"
      >
        <h2 className="text-base font-bold">Your notes</h2>
        {notes.length === 0 ? (
          <p className="mt-2 text-sm text-exam-muted">Select words in the text and choose Note to add one. Notes stay on this device.</p>
        ) : (
          <ul className="mt-2 max-h-[50dvh] divide-y divide-exam-rule overflow-y-auto">
            {notes.map((n) => (
              <li key={n.id} className="flex gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-xs italic text-exam-muted">&ldquo;{n.quote}&rdquo;</p>
                  <p className="text-sm">{n.note?.trim() || "(empty note)"}</p>
                </div>
                <button type="button" className="min-h-9 px-1.5 text-xs font-bold underline" onClick={() => setEditing(n)}>
                  Edit
                </button>
                <button type="button" aria-label="Delete note" className="inline-flex size-9 items-center justify-center" onClick={() => store.remove([n.id])}>
                  <Trash2 aria-hidden className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {editing ? <NoteEditor mark={editing} onClose={() => setEditing(null)} /> : null}
    </>
  );
}
