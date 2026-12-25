"use client";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { addMark } from "@/lib/walkthrough/marks";
import type { Tour } from "@/lib/walkthrough/tours";

// Loaded with the first tour, so pages stay as light as before.
const Spotlight = dynamic(() => import("./spotlight").then((m) => m.Spotlight), { ssr: false });

const HUB = "/walkthrough";
const isExample = (path: string) => path.startsWith(`${HUB}/`);
/** `from`: the Walkthrough screen, the page the learner was on, or by itself at the first sign-in. */
type Run = { tour: Tour; path: string; from: "hub" | "page" | "first"; key: string };
type Walkthrough = {
  /** The tour that is open, or opening. */
  running: string | null;
  start: (run: Run) => void;
  /** The page before the Walkthrough screen. */
  last: () => string | null;
  /** The tour the learner just came back from, once. */
  back: () => string | null;
};
const Context = createContext<Walkthrough>({ running: null, start: () => {}, last: () => null, back: () => null });
export const useWalkthrough = () => useContext(Context);

export function WalkthroughProvider({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [run, setRun] = useState<Run | null>(null);
  const arrived = useRef(false);
  const leaving = useRef(false);
  const last = useRef<string | null>(null);
  const back = useRef<string | null>(null);

  const start = useCallback(
    (next: Run) => {
      arrived.current = false;
      leaving.current = false;
      setRun(next);
      if (window.location.pathname !== next.path) router.push(next.path);
    },
    [router],
  );
  const end = useCallback(
    (how: "done" | "closed" | "left") => {
      if (!run || (leaving.current && how !== "left")) return;
      // First steps open by themselves once, also when they are skipped.
      if (how === "done" || run.from === "first") addMark(run.key, run.tour.id);
      if (how !== "left" && run.from === "hub" && (how === "done" || isExample(run.path))) {
        // The tour stays over the page until the Walkthrough screen is there: the page was never opened by itself.
        leaving.current = true;
        back.current = run.tour.id;
        router.push(HUB);
      } else setRun(null);
    },
    [run, router],
  );

  useEffect(() => {
    if (path !== HUB && !isExample(path)) last.current = path;
    if (!run) return;
    if (path === run.path) arrived.current = true;
    else if (arrived.current) end("left");
  }, [path, run, end]);

  const value = useMemo(
    () => ({
      running: run?.tour.id ?? null,
      start,
      last: () => last.current,
      back: () => {
        const id = back.current;
        back.current = null;
        return id;
      },
    }),
    [run, start],
  );
  return (
    <Context.Provider value={value}>
      {children}
      {run && path === run.path ? (
        <Spotlight
          key={run.tour.id}
          tour={run.tour}
          skip={run.from === "first"}
          example={isExample(run.path)}
          finish={run.from === "hub" ? "Back to the walkthrough" : "Done"}
          onDone={() => end("done")}
          onClose={() => end("closed")}
        />
      ) : null}
    </Context.Provider>
  );
}
