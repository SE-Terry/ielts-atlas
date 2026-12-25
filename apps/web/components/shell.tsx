"use client";
import {
  BarChart3,
  Bell,
  BookMarked,
  BookOpen,
  ChevronDown,
  ClipboardCheck,
  Headphones,
  History,
  Home,
  Languages,
  Library, BookCopy, GraduationCap, NotebookTabs,
  LogOut,
  Menu,
  MessageSquareText,
  MessagesSquare,
  NotebookPen,
  Route,
  Settings,
  Signpost,
  Timer,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { signOut } from "@/lib/auth";
import { useAIPreferences, useUnreadNotifications, useVocabularyProgress } from "@/lib/queries";
import { cx } from "./ui";

type Item = { href: string; label: string; icon: typeof Home; badge?: "due"; hint?: string };

/* Navigation model: Study (the five skills you practise), Resources (what you read and keep), You (your record). */
const study: Item[] = [
  { href: "/writing", label: "Writing", icon: NotebookPen },
  { href: "/speaking", label: "Speaking", icon: MessageSquareText },
  { href: "/reading", label: "Reading", icon: BookOpen },
  { href: "/listening", label: "Listening", icon: Headphones },
  { href: "/vocabulary", label: "Vocabulary", icon: Languages, badge: "due" },
  { href: "/exams", label: "Exams", icon: Timer },
];
const resources: Item[] = [
  { href: "/textbooks", label: "Textbooks", icon: BookCopy, hint: "Study pages and listening tracks" },
  { href: "/courses", label: "Courses", icon: GraduationCap, hint: "Guided lessons and practice" },
  { href: "/workbook/history", label: "Workbook", icon: NotebookTabs, hint: "Resume lessons and review mistakes" },
  { href: "/library", label: "Library", icon: Library, hint: "Guides, band descriptors, model answers" },
  { href: "/saved", label: "Saved", icon: BookMarked, hint: "Questions you kept for later" },
];
const you: Item[] = [
  { href: "/learning", label: "Study plan", icon: Route, hint: "Today's plan, roadmap and weekly review" },
  { href: "/assessments", label: "Assessments", icon: ClipboardCheck, hint: "AI feedback on Writing and Speaking" },
  { href: "/tutor", label: "Tutor", icon: MessagesSquare, hint: "Ask about the official criteria" },
  { href: "/history", label: "History", icon: History, hint: "Every practice session" },
  { href: "/progress", label: "Progress", icon: BarChart3, hint: "Scores and activity over time" },
  { href: "/settings", label: "Settings", icon: Settings, hint: "Exam date, target, theme, AI" },
  { href: "/walkthrough", label: "Walkthrough", icon: Signpost, hint: "A short tour of every screen" },
];
const home: Item = { href: "/", label: "Overview", icon: Home };
const mobileTabs: Item[] = [home, ...study.slice(0, 5)];

function isActive(path: string, href: string) {
  if (href === "/workbook/history") return path.startsWith("/workbook/");
  if (href === "/") return path === "/";
  if (href === "/vocabulary") return path.startsWith("/vocabulary") || path.startsWith("/dictionary") || path.startsWith("/review");
  return path === href || path.startsWith(`${href}/`);
}

const activePill = "bg-foil/15 text-on-cover shadow-[inset_0_0_0_1px_rgb(47_207_156/0.45)]";

export function Shell({ name, children }: { name: string; children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const due = useVocabularyProgress().data?.due ?? 0;
  const menuButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  // The tutor appears only while it is switched on for the server; the API enforces it too.
  const ai = useAIPreferences();
  const mine = you.filter((i) => i.href !== "/tutor" || ai.data?.tutor);

  // biome-ignore lint/correctness/useExhaustiveDependencies: close the drawer on navigation
  useEffect(() => {
    setOpen(false);
  }, [path]);
  useEffect(() => {
    const d = drawer.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <div className="min-h-dvh">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:text-ink"
      >
        Skip to content
      </a>

      <header className="cover @container sticky top-0 z-30 border-b border-cover-line">
        <div className="mx-auto flex h-14 max-w-[90rem] items-center gap-2 px-2 sm:px-4 lg:h-16 lg:gap-3 lg:px-6 xl:px-10">
          <Logo />
          {/* Desktop: Study links, then the Resources and You menus */}
          <nav aria-label="Main" className="hidden min-w-0 flex-1 items-center gap-1 @min-[66rem]:flex">
            <ul data-tour="nav-study" className="flex items-center gap-0.5">
              {[home, ...study].map((item) => (
                <li key={item.href}>
                  <TopLink item={item} active={isActive(path, item.href)} due={due} />
                </li>
              ))}
            </ul>
            <span aria-hidden className="mx-1 h-5 w-px bg-cover-line" />
            <NavMenu tour="nav-resources" label="Resources" items={resources} path={path} />
            <NavMenu tour="nav-you" label="You" items={mine} path={path} />
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <NotificationBell />
            <span className="hidden @min-[66rem]:block">
              <AccountMenu name={name} />
            </span>
            <button
              ref={menuButton}
              type="button"
              onClick={() => setOpen(true)}
              aria-label="Open menu"
              data-tour="nav-menu"
              aria-haspopup="dialog"
              className="inline-flex size-11 items-center justify-center rounded-full text-on-cover hover:bg-white/10 @min-[66rem]:hidden"
            >
              <Menu aria-hidden className="size-6" />
            </button>
          </div>
        </div>
      </header>

      {/* Phone and tablet: the whole map in a drawer */}
      <dialog
        ref={drawer}
        onClose={() => {
          setOpen(false);
          menuButton.current?.focus();
        }}
        aria-label="Menu"
        className="cover m-0 ml-auto h-dvh max-h-none w-[min(21rem,90vw)] max-w-none p-0 backdrop:bg-black/50"
      >
        <div className="flex h-full flex-col">
          <div className="flex h-14 items-center justify-between px-2">
            <span className="px-3 text-lg font-extrabold tracking-tight text-on-cover">IELTS Atlas</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close menu"
              className="inline-flex size-11 items-center justify-center rounded-full hover:bg-white/10"
            >
              <X aria-hidden className="size-6" />
            </button>
          </div>
          <nav aria-label="All pages" className="flex-1 overflow-y-auto px-3 pb-4">
            <DrawerGroup items={[home]} path={path} due={due} />
            <DrawerGroup label="Study" items={study} path={path} due={due} />
            <DrawerGroup label="Resources" items={resources} path={path} due={due} />
            <DrawerGroup label="You" items={mine} path={path} due={due} />
          </nav>
          <div className="border-t border-cover-line px-5 py-4">
            <p className="truncate text-sm text-on-cover" title={name}>
              {name}
            </p>
            <SignOut className="mt-1 text-on-cover-muted hover:text-on-cover" />
          </div>
        </div>
      </dialog>

      <main id="content" className="min-w-0 pb-28 lg:pb-16">
        {/* The Overview draws its own full-bleed passport spread; every other page sits in the reading column. */}
        {path === "/" ? children : <div className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6 lg:px-10 lg:pt-10">{children}</div>}
      </main>

      {/* Phone: six destinations on the cover colour, at thumb height */}
      <nav
        aria-label="Quick"
        data-tour-floor
        className="cover fixed inset-x-0 bottom-0 z-30 border-t border-cover-line pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul data-tour="nav-tabs" className="mx-auto grid max-w-xl grid-cols-6 px-0.5">
          {mobileTabs.map((item) => {
            const Icon = item.icon;
            const active = isActive(path, item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "group relative flex min-h-16 flex-col items-center justify-center gap-1 text-[0.6875rem] min-[400px]:text-[0.75rem]",
                    active ? "font-bold text-on-cover" : "text-on-cover-muted",
                  )}
                >
                  <span
                    className={cx(
                      "flex h-8 w-12 items-center justify-center rounded-full transition-colors duration-200",
                      active ? "bg-foil/20 text-foil shadow-[inset_0_0_0_1px_rgb(47_207_156/0.45)]" : "group-hover:bg-white/5",
                    )}
                  >
                    <Icon aria-hidden className="size-5" />
                  </span>
                  {item.label}
                  {item.badge === "due" && due > 0 ? (
                    <span className="absolute top-1 left-[calc(50%+0.6rem)] min-w-5 rounded-full bg-vocabulary px-1.5 text-center text-[0.6875rem] font-extrabold leading-5 tabular-nums text-cover">
                      {due > 99 ? "99+" : due}
                      <span className="sr-only"> words due</span>
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

function Logo() {
  return (
    <Link href="/" aria-label="IELTS Atlas, Overview" className="flex shrink-0 items-center gap-2.5 rounded-full py-2 pr-2 pl-2 xl:pr-3">
      <span aria-hidden className="relative size-6 rounded-full border-2 border-foil shadow-[0_0_16px_rgb(47_207_156/0.55)]">
        <span className="absolute inset-[4px] rounded-full border border-foil/60" />
      </span>
      <span className="text-[1.0625rem] font-extrabold tracking-tight text-on-cover @max-[16rem]:sr-only @min-[66rem]:@max-[80rem]:sr-only">IELTS Atlas</span>
    </Link>
  );
}

function DueBadge({ due }: { due: number }) {
  if (due <= 0) return null;
  return (
    <span className="ml-1.5 min-w-5 rounded-full bg-vocabulary px-1.5 text-center text-[0.6875rem] font-extrabold leading-5 tabular-nums text-cover">
      {due > 99 ? "99+" : due}
      <span className="sr-only"> words due</span>
    </span>
  );
}

function TopLink({ item, active, due }: { item: Item; active: boolean; due: number }) {
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "inline-flex min-h-10 items-center rounded-full px-3 text-[0.875rem] font-semibold whitespace-nowrap transition-colors duration-150 xl:px-3.5",
        active ? activePill : "text-on-cover-muted hover:bg-white/[0.06] hover:text-on-cover",
      )}
    >
      {item.label}
      {item.badge === "due" ? <DueBadge due={due} /> : null}
    </Link>
  );
}

/** A disclosure of links (not an ARIA menu): Tab moves through the links; Escape or a click outside closes. */
function useDisclosure() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return { open, setOpen, root, button };
}

function NavMenu({ label, items, path, tour }: { label: string; items: Item[]; path: string; tour: string }) {
  const id = useId();
  const { open, setOpen, root, button } = useDisclosure();
  // biome-ignore lint/correctness/useExhaustiveDependencies: close on navigation
  useEffect(() => setOpen(false), [path]);
  const current = items.some((i) => isActive(path, i.href));
  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        data-tour={tour}
        onClick={() => setOpen(!open)}
        className={cx(
          "inline-flex min-h-10 items-center gap-1 rounded-full px-3 text-[0.875rem] font-semibold transition-colors duration-150",
          current ? activePill : "text-on-cover-muted hover:bg-white/[0.06] hover:text-on-cover",
        )}
      >
        {label}
        <ChevronDown aria-hidden className={cx("size-4 transition-transform duration-200", open && "rotate-180")} />
      </button>
      <div
        id={id}
        hidden={!open}
        className="absolute top-[calc(100%+0.5rem)] left-0 z-40 w-[19rem] rounded-xl border border-rule bg-surface-raised p-1.5 text-ink shadow-3"
      >
        <ul>
          {items.map((item) => {
            const Icon = item.icon;
            const active = isActive(path, item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 rounded-lg px-3 py-2.5 hover:bg-surface-hover",
                    active && "bg-primary-tint",
                  )}
                >
                  <Icon aria-hidden className={cx("row-span-2 size-5", active ? "text-primary-ink" : "text-ink-muted")} />
                  <span className="text-[0.9375rem] font-bold">{item.label}</span>
                  {item.hint ? <span className="text-[0.8125rem] text-ink-muted">{item.hint}</span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function AccountMenu({ name }: { name: string }) {
  const id = useId();
  const { open, setOpen, root, button } = useDisclosure();
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`Account: ${name}`}
        data-tour="nav-account"
        onClick={() => setOpen(!open)}
        className="inline-flex size-11 items-center justify-center rounded-full hover:bg-white/10"
      >
        <span aria-hidden className="grid size-8 place-items-center rounded-full bg-[linear-gradient(135deg,var(--foil),var(--ai))] text-sm font-extrabold text-cover">
          {initial}
        </span>
      </button>
      <div
        id={id}
        hidden={!open}
        className="absolute top-[calc(100%+0.5rem)] right-0 z-40 w-64 rounded-xl border border-rule bg-surface-raised p-4 text-ink shadow-3"
      >
        <p className="text-xs font-bold tracking-[0.12em] text-ink-faint">SIGNED IN AS</p>
        <p className="mt-1 truncate font-bold" title={name}>
          {name}
        </p>
        <div className="mt-3 flex flex-col gap-1 border-t border-rule pt-3">
          <Link href="/settings" className="inline-flex min-h-10 items-center gap-2 text-sm hover:text-primary-ink">
            <Settings aria-hidden className="size-4" />
            Settings
          </Link>
          <SignOut className="text-ink-muted hover:text-wrong" />
        </div>
      </div>
    </div>
  );
}

function DrawerGroup({ label, items, path, due }: { label?: string; items: Item[]; path: string; due: number }) {
  return (
    <div className={label ? "mt-5" : "mt-1"}>
      {label ? <p className="px-3 pb-1.5 text-xs font-bold tracking-[0.12em] text-on-cover-muted uppercase">{label}</p> : null}
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => {
          const Icon = item.icon;
          const active = isActive(path, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex min-h-12 items-center gap-3 rounded-xl px-3 text-[0.9375rem] font-semibold",
                  active ? activePill : "text-on-cover hover:bg-white/[0.06]",
                )}
              >
                <Icon aria-hidden className={cx("size-5 shrink-0", active ? "text-foil" : "text-on-cover-muted")} />
                <span className="flex-1">{item.label}</span>
                {item.badge === "due" ? <DueBadge due={due} /> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SignOut({ className }: { className?: string }) {
  const router = useRouter();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await signOut();
        client.clear();
        router.replace("/login");
        router.refresh();
      }}
      className={cx("inline-flex min-h-10 items-center gap-2 text-sm", className)}
    >
      <LogOut aria-hidden className="size-4" />
      {busy ? "Signing out…" : "Sign out"}
    </button>
  );
}

/** Unread assessment notifications. One atomic label, so the count is announced with its meaning. */
function NotificationBell() {
  const unread = useUnreadNotifications();
  const n = unread.data?.unread ?? 0;
  return (
    <Link
      href="/notifications"
      data-tour="nav-bell"
      aria-label={n ? `Notifications, ${n} unread` : "Notifications"}
      className="relative inline-flex size-11 items-center justify-center rounded-full text-on-cover hover:bg-white/10"
    >
      <Bell aria-hidden className="size-5" />
      {n ? (
        <span aria-hidden className="absolute top-1.5 right-1 min-w-5 rounded-full bg-foil px-1 text-center text-xs font-extrabold leading-5 tabular-nums text-cover">
          {n > 9 ? "9+" : n}
        </span>
      ) : null}
    </Link>
  );
}
