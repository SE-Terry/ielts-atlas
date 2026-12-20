"use client";
import {
  Bell,
  GraduationCap,
  BookCopy,
  NotebookTabs,
  ClipboardCheck,
  MessagesSquare,
  BarChart3,
  BookMarked,
  BookOpen,
  Headphones,
  History,
  Home,
  Library,
  LogOut,
  Menu,
  MessageSquareText,
  NotebookPen,
  Settings,
  Languages,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { signOut } from "@/lib/auth";
import { useAIPreferences, useUnreadNotifications, useVocabularyProgress } from "@/lib/queries";
import { cx } from "./ui";

type Item = { href: string; label: string; icon: typeof Home; badge?: "due" };
const groups: { label?: string; items: Item[] }[] = [
  { items: [{ href: "/", label: "Overview", icon: Home }] },
  {
    label: "Learn",
    items: [
      { href: "/courses", label: "Courses", icon: GraduationCap },
      { href: "/textbooks", label: "Textbooks", icon: BookCopy },
      { href: "/workbook/history", label: "Workbook", icon: NotebookTabs },
    ],
  },
  {
    label: "Practice",
    items: [
      { href: "/writing", label: "Writing", icon: NotebookPen },
      { href: "/speaking", label: "Speaking", icon: MessageSquareText },
      { href: "/reading", label: "Reading", icon: BookOpen },
      { href: "/listening", label: "Listening", icon: Headphones },
    ],
  },
  {
    label: "Language",
    items: [
      { href: "/vocabulary", label: "Vocabulary", icon: Languages, badge: "due" },
      { href: "/library", label: "Library", icon: Library },
    ],
  },
  {
    label: "Your work",
    items: [
      { href: "/saved", label: "Saved", icon: BookMarked },
      { href: "/assessments", label: "Assessments", icon: ClipboardCheck },
      { href: "/tutor", label: "Tutor", icon: MessagesSquare },
      { href: "/history", label: "History", icon: History },
      { href: "/progress", label: "Progress", icon: BarChart3 },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

const mobileTabs = ["/", "/writing", "/reading", "/vocabulary"];

function isActive(path: string, href: string) {
  if (href === "/workbook/history") return path.startsWith("/workbook/");
  if (href === "/") return path === "/";
  if (href === "/vocabulary") return path.startsWith("/vocabulary") || path.startsWith("/dictionary") || path.startsWith("/review");
  return path === href || path.startsWith(`${href}/`);
}

export function Shell({ name, children }: { name: string; children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const due = useVocabularyProgress();
  const dueCount = due.data?.due ?? 0;
  const menuButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);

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

  // The tutor appears only for learners the server lets use it (AI beta); the API enforces it too.
  const ai = useAIPreferences();
  const hidden = (href: string) => href === "/tutor" && !ai.data?.tutor;
  const nav = (onNavigate?: () => void) => (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 overflow-y-auto pb-4">
      {groups.map((g, gi) => (
        <div key={g.label ?? gi} className={gi ? "mt-4" : ""}>
          {g.label ? <p className="px-5 pb-1 text-xs font-bold text-on-shell-muted">{g.label}</p> : null}
          <ul>
            {g.items.filter((item) => !hidden(item.href)).map((item) => {
              const active = isActive(path, item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cx(
                      "mr-3 flex min-h-10 items-center gap-3 rounded-r-md py-2 pr-3 pl-5 text-[0.9375rem] transition-colors duration-150",
                      active
                        ? "bg-paper font-bold text-ink"
                        : "text-on-shell hover:bg-shell-raised focus-visible:bg-shell-raised",
                    )}
                  >
                    <Icon aria-hidden className={cx("size-[1.125rem] shrink-0", active ? "text-primary-ink" : "text-on-shell-muted")} />
                    <span className="flex-1">{item.label}</span>
                    {item.badge === "due" && dueCount > 0 ? (
                      <span className="rounded-full bg-ochre px-2 py-px text-xs font-bold tabular-nums text-on-ochre">
                        {dueCount}
                        <span className="sr-only"> words due</span>
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:text-ink"
      >
        Skip to content
      </a>
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col bg-shell text-on-shell lg:flex">
        <div className="flex items-center justify-between pt-4 pr-3 pb-4 pl-5">
          <Link href="/" className="py-2 font-serif text-xl font-semibold text-white">
            IELTS Atlas
          </Link>
          <NotificationBell />
        </div>
        {nav()}
        <Account name={name} />
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-shell px-2 text-on-shell lg:hidden">
        <Link href="/" className="px-3 font-serif text-lg font-semibold text-white">
          IELTS Atlas
        </Link>
        <span className="flex items-center">
          <NotificationBell />
        <button
          ref={menuButton}
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          aria-haspopup="dialog"
          className="inline-flex size-11 items-center justify-center rounded-md hover:bg-shell-raised"
        >
          <Menu aria-hidden className="size-6" />
        </button>
        </span>
      </header>
      <dialog
        ref={drawer}
        onClose={() => {
          setOpen(false);
          menuButton.current?.focus();
        }}
        aria-label="Menu"
        className="m-0 ml-auto h-dvh max-h-none w-[min(20rem,88vw)] max-w-none bg-shell p-0 text-on-shell backdrop:bg-black/40 lg:hidden"
      >
        <div className="flex h-full flex-col">
          <div className="flex h-14 items-center justify-between px-2">
            <span className="px-3 font-serif text-lg font-semibold text-white">IELTS Atlas</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close menu"
              className="inline-flex size-11 items-center justify-center rounded-md hover:bg-shell-raised"
            >
              <X aria-hidden className="size-6" />
            </button>
          </div>
          {nav(() => setOpen(false))}
          <Account name={name} />
        </div>
      </dialog>

      <main id="content" className="min-w-0 pb-24 lg:pb-12">
        {/* The Overview draws its own full-bleed desk band; every other page sits in the reading column. */}
        {path === "/" ? children : <div className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6 lg:px-10 lg:pt-10">{children}</div>}
      </main>

      {/* Mobile bottom tabs: the four most frequent destinations. */}
      <nav
        aria-label="Quick"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-rule bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {mobileTabs.map((href) => {
          const item = groups.flatMap((g) => g.items).find((i) => i.href === href) as Item;
          const Icon = item.icon;
          const active = isActive(path, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs",
                active ? "font-bold text-primary-ink" : "text-ink-muted",
              )}
            >
              <Icon aria-hidden className="size-5" />
              {item.label}
              {item.badge === "due" && dueCount > 0 ? (
                <span className="absolute top-1.5 left-[calc(50%+0.5rem)] rounded-full bg-ochre px-1.5 text-[0.6875rem] font-bold leading-4 text-on-ochre">
                  {dueCount}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function Account({ name }: { name: string }) {
  const router = useRouter();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  return (
    <div className="border-t border-white/10 px-5 py-4">
      <p className="truncate text-sm text-on-shell" title={name}>
        {name}
      </p>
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
        className="mt-1 inline-flex min-h-9 pointer-coarse:min-h-11 items-center gap-2 text-sm text-on-shell-muted hover:text-white"
      >
        <LogOut aria-hidden className="size-4" />
        {busy ? "Signing out…" : "Sign out"}
      </button>
    </div>
  );
}

/** Unread assessment notifications. One atomic label, so the count is announced with its meaning. */
function NotificationBell() {
  const unread = useUnreadNotifications();
  const n = unread.data?.unread ?? 0;
  return (
    <Link
      href="/notifications"
      aria-label={n ? `Notifications, ${n} unread` : "Notifications"}
      className="relative inline-flex size-11 items-center justify-center rounded-md text-on-shell hover:bg-shell-raised"
    >
      <Bell aria-hidden className="size-5" />
      {n ? (
        <span aria-hidden className="absolute top-1.5 right-1.5 min-w-5 rounded-full bg-ochre px-1 text-center text-xs font-bold leading-5 tabular-nums text-on-ochre">
          {n > 9 ? "9+" : n}
        </span>
      ) : null}
    </Link>
  );
}
