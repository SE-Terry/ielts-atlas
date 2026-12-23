"use client";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { Button, Input, Label, Notice } from "@/components/ui";
import { signIn } from "@/lib/auth";

/** Only same-site relative paths may be used as the post-login destination. */
function safeNext(next: string | null) {
  return next?.startsWith("/") && !next.startsWith("//") && !next.startsWith("/api") ? next : "/";
}

export function LoginForm() {
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Before the script of the page has arrived the browser would submit the form by itself. The button waits for it, and
  // `method="post"` keeps the password out of the address in any case.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
    // The browser's Back button can bring this page back as it was left, still "Signing in…".
    const back = (e: PageTransitionEvent) => e.persisted && setBusy(false);
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  const errorId = useId();
  const expired = params.get("expired") === "1";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    if (!email || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await signIn(email, password);
    if (result.ok) {
      // A full page load, not a change inside the app: the page then comes complete from the server, with the files of the
      // release that is running now, and the browser's own reload works if one of them does not arrive.
      window.location.replace(safeNext(params.get("next")));
      return;
    }
    setBusy(false);
    setError(result.message);
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="relative mt-6 flex flex-col gap-5" aria-describedby={error ? errorId : undefined}>
      {expired && !error ? <Notice tone="warn">Your session ended. Sign in again to continue where you left off.</Notice> : null}
      <div>
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="username" required aria-invalid={!!error || undefined} />
      </div>
      <div>
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={!!error || undefined}
        />
      </div>
      {error ? (
        <p id={errorId} role="alert" className="rounded-md border border-wrong/40 bg-wrong-tint px-3 py-2 text-sm text-ink">
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="primary" busy={busy} disabled={busy || !ready} className="w-full">
        {busy ? "Signing in…" : "Sign in"}
      </Button>
      {/* Only the stylesheet can say this: the script it is about has not arrived. */}
      {ready ? null : (
        <p className="late-hint absolute inset-x-0 top-full text-sm text-ink-muted">
          This page has not finished loading. If the button stays grey, <a href="/login" className="underline">load it again</a>.
        </p>
      )}
    </form>
  );
}
