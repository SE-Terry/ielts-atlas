"use client";
import { useEffect, useState } from "react";

/**
 * Before the script of the page has arrived the browser would submit a form by itself. The button waits for it, and
 * `method="post"` on the form keeps the password out of the address in any case.
 * `onReturn` runs when the browser's Back button brings the page back as it was left, still busy.
 */
export function useFormReady(onReturn: () => void) {
  const [ready, setReady] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the page has its script
  useEffect(() => {
    setReady(true);
    const back = (e: PageTransitionEvent) => e.persisted && onReturn();
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  return ready;
}

/** Only the stylesheet can say this: the script it is about has not arrived. The form around it is `relative`. */
export function LateHint({ page }: { page: string }) {
  return (
    <p className="late-hint absolute inset-x-0 top-full text-sm text-ink-muted">
      This page has not finished loading. If the button stays grey, <a href={page} className="underline">load it again</a>.
    </p>
  );
}

export function FormError({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className="rounded-md border border-wrong/40 bg-wrong-tint px-3 py-2 text-sm text-ink">
      {children}
    </p>
  );
}
