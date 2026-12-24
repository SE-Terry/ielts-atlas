"use client";
import { useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { Button, Input, Label, Notice } from "@/components/ui";
import { signIn } from "@/lib/auth";
import { FormError, LateHint, useFormReady } from "../form-ready";

/** Only same-site relative paths may be used as the post-login destination. */
function safeNext(next: string | null) {
  return next?.startsWith("/") && !next.startsWith("//") && !next.startsWith("/api") ? next : "/";
}

export function LoginForm() {
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The right password, but the owner has not approved the account yet: not a mistake of the person.
  const [waiting, setWaiting] = useState<string | null>(null);
  const ready = useFormReady(() => setBusy(false));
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
    setWaiting(null);
    const result = await signIn(email, password);
    if (result.ok) {
      // A full page load, not a change inside the app: the page then comes complete from the server, with the files of the
      // release that is running now, and the browser's own reload works if one of them does not arrive.
      window.location.replace(safeNext(params.get("next")));
      return;
    }
    setBusy(false);
    if ("waiting" in result) setWaiting(result.message);
    else setError(result.message);
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="relative mt-6 flex flex-col gap-5" aria-describedby={error ? errorId : undefined}>
      {expired && !error && !waiting ? <Notice tone="warn">Your session ended. Sign in again to continue where you left off.</Notice> : null}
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
      {error ? <FormError id={errorId}>{error}</FormError> : null}
      {waiting ? <div role="alert"><Notice title="Waiting for approval">{waiting}</Notice></div> : null}
      <Button type="submit" variant="primary" busy={busy} disabled={busy || !ready} className="w-full">
        {busy ? "Signing in…" : "Sign in"}
      </Button>
      {ready ? null : <LateHint page="/login" />}
    </form>
  );
}
