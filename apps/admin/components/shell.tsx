"use client";
import {
  Activity,
  BookOpen,
  Bot,
  ClipboardList,
  ExternalLink,
  FileUp,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  ScrollText,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  Timer,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, useApi, useWaiting } from "@/lib/api";
import { Loading, cx } from "./ui";

type Me = { id: string; name: string; email: string; learnerUrl: string | null };

const groups: { label?: string; items: { href: string; label: string; icon: typeof Users; match?: string }[] }[] = [
  { items: [{ href: "/", label: "Overview", icon: LayoutDashboard }, { href: "/users", label: "Users", icon: Users }] },
  {
    label: "Content",
    items: [
      { href: "/textbooks", label: "Textbooks and audio", icon: BookOpen },
      { href: "/questions/writing", label: "Question bank", icon: ClipboardList, match: "/questions" },
      { href: "/exams", label: "Exams", icon: Timer },
      { href: "/courses", label: "Courses and Workbook", icon: GraduationCap },
      { href: "/imports", label: "Import Centre", icon: FileUp },
    ],
  },
  {
    label: "Operations",
    items: [
      { href: "/ai", label: "AI assessments", icon: Bot },
      { href: "/system", label: "System and backups", icon: Activity },
      { href: "/audit", label: "Audit log", icon: ScrollText },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

function useTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  return {
    dark,
    toggle() {
      const next = !dark;
      document.documentElement.classList.toggle("dark", next);
      localStorage.setItem("atlas-admin-theme", next ? "dark" : "light");
      setDark(next);
    },
  };
}

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const active = (href: string, match?: string) => (href === "/" ? path === "/" : path.startsWith(match ?? href));
  const waiting = useWaiting().data?.length ?? 0;
  return (
    <nav aria-label="Admin" className="flex flex-col gap-4">
      {groups.map((g, i) => (
        <div key={g.label ?? i}>
          {g.label ? <p className="mb-1 px-3 text-[0.6875rem] font-bold tracking-[0.12em] text-on-cover-muted uppercase">{g.label}</p> : null}
          <ul className="flex flex-col gap-0.5">
            {g.items.map(({ href, label, icon: Icon, match }) => {
              const on = active(href, match);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={on ? "page" : undefined}
                    className={cx(
                      "flex min-h-9 items-center gap-2.5 pointer-coarse:min-h-11 rounded-lg px-3 text-sm font-semibold transition-colors",
                      on ? "bg-cover-raised text-foil" : "text-on-cover hover:bg-cover-raised/70",
                    )}
                  >
                    <Icon aria-hidden className="size-4 shrink-0" />
                    {label}
                    {href === "/users" && waiting ? (
                      <span className="ml-auto rounded-full bg-foil px-2 py-0.5 text-xs font-bold text-cover">
                        {waiting}
                        <span className="sr-only"> waiting for approval</span>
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
}

export function Shell({ children }: { children: React.ReactNode }) {
  const me = useApi<Me>(["me"], "/me");
  const theme = useTheme();
  const menu = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => menu.current?.close();
  async function signOut() {
    await api("/auth/sign-out", { method: "POST", json: {} }).catch(() => {});
    location.assign("/login");
  }
  if (me.isPending) return <div className="p-8"><Loading label="Checking your session" /></div>;
  if (me.isError)
    return (
      <main className="grid min-h-dvh place-items-center p-6 text-center">
        <div>
          <p className="font-bold">{me.error.status === 403 ? "This account cannot use the admin portal." : me.error.message}</p>
          <Link className="mt-3 inline-block text-primary-ink underline" href="/login">Sign in again</Link>
        </div>
      </main>
    );
  const side = (
    <div className="flex h-full flex-col gap-5 p-3">
      <Link href="/" className="flex min-h-11 items-center gap-2 px-2 pt-1 text-on-cover">
        <span className="grid size-8 place-items-center rounded-full border border-foil/50 text-foil">
          <ShieldCheck aria-hidden className="size-4" />
        </span>
        <span className="leading-tight">
          <span className="block text-sm font-extrabold">Atlas Admin</span>
          <span className="block text-[0.6875rem] text-on-cover-muted">Private · tailnet only</span>
        </span>
      </Link>
      <Nav onNavigate={close} />
      <div className="mt-auto flex flex-col gap-1 border-t border-cover-line pt-3 text-sm">
        <p className="truncate px-3 text-on-cover" title={me.data.email}>
          {me.data.name}
          <span className="block truncate text-xs text-on-cover-muted">{me.data.email}</span>
        </p>
        {me.data.learnerUrl ? (
          <a href={me.data.learnerUrl} className="flex min-h-9 items-center gap-2.5 pointer-coarse:min-h-11 rounded-lg px-3 text-on-cover hover:bg-cover-raised/70">
            <ExternalLink aria-hidden className="size-4" /> Learner app
          </a>
        ) : null}
        <button type="button" onClick={theme.toggle} className="flex min-h-9 items-center gap-2.5 pointer-coarse:min-h-11 rounded-lg px-3 text-left text-on-cover hover:bg-cover-raised/70">
          {theme.dark ? <Sun aria-hidden className="size-4" /> : <Moon aria-hidden className="size-4" />}
          {theme.dark ? "Light theme" : "Dark theme"}
        </button>
        <button type="button" onClick={signOut} className="flex min-h-9 items-center gap-2.5 pointer-coarse:min-h-11 rounded-lg px-3 text-left text-on-cover hover:bg-cover-raised/70">
          <LogOut aria-hidden className="size-4" /> Sign out
        </button>
      </div>
    </div>
  );
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <div className="hidden bg-cover lg:block">
        <aside className="sticky top-0 h-dvh overflow-y-auto">{side}</aside>
      </div>
      <header className="sticky top-0 z-30 flex items-center justify-between bg-cover px-3 py-2 lg:hidden">
        <span className="flex items-center gap-2 text-sm font-extrabold text-on-cover">
          <ShieldCheck aria-hidden className="size-4 text-foil" /> Atlas Admin
        </span>
        <button type="button" aria-label="Open menu" aria-haspopup="dialog" aria-expanded={open} onClick={() => { menu.current?.showModal(); setOpen(true); }} className="grid size-11 place-items-center rounded-lg text-on-cover">
          <Menu aria-hidden className="size-5" />
        </button>
      </header>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: a click beside the menu closes it; Escape does the same */}
      <dialog
        ref={menu}
        aria-label="Menu"
        onClose={() => setOpen(false)}
        onClick={(e) => { if (e.target === e.currentTarget) close(); }}
        className="m-0 h-dvh max-h-none w-72 max-w-[85vw] overflow-y-auto bg-cover p-0 backdrop:bg-black/50 lg:hidden"
      >
        {open ? (
          <>
            <button type="button" aria-label="Close menu" onClick={close} className="absolute top-2 right-2 grid size-11 place-items-center text-on-cover">
              <X aria-hidden className="size-5" />
            </button>
            {side}
          </>
        ) : null}
      </dialog>
      <main id="main" className="min-w-0 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>
    </div>
  );
}
