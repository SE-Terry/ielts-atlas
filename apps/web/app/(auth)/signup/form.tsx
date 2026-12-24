"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button, Input, Label, LinkButton, Notice } from "@/components/ui";
import { signUp } from "@/lib/auth";
import { FormError, LateHint, useFormReady } from "../form-ready";

const FIELDS = ["name", "email", "password"] as const;
type Field = (typeof FIELDS)[number];

/** What the server would refuse, said beside the field before anything is sent. */
function check(v: Record<Field, string>): Partial<Record<Field, string>> {
  const wrong: Partial<Record<Field, string>> = {};
  if (!v.name) wrong.name = "Enter the name you want to be called.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) wrong.email = "Enter your email address, for example name@example.com.";
  if (v.password.length < 10) wrong.password = "Use at least 10 characters.";
  return wrong;
}

export function SignUpForm() {
  const [wrong, setWrong] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);
  const [sentFor, setSentFor] = useState<string | null>(null);
  const ready = useFormReady(() => setBusy(false));
  const done = useRef<HTMLHeadingElement>(null);
  // The form is gone then: keyboard and screen reader go on at the new heading.
  useEffect(() => {
    if (sentFor) done.current?.focus();
  }, [sentFor]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const v = { name: String(data.get("name") ?? "").trim(), email: String(data.get("email") ?? "").trim(), password: String(data.get("password") ?? "") };
    const mistakes = check(v);
    setWrong(mistakes);
    setError(null);
    const first = FIELDS.find((f) => mistakes[f]);
    if (first) {
      (form.elements.namedItem(first) as HTMLInputElement).focus();
      return;
    }
    setBusy(true);
    const result = await signUp(v.name, v.email, v.password);
    setBusy(false);
    if (result.ok) setSentFor(v.email);
    else setError(result.message);
  }

  if (sentFor)
    return (
      <>
        <h1 ref={done} tabIndex={-1} className="text-2xl font-extrabold tracking-tight outline-none">Waiting for approval</h1>
        <p className="mt-4">
          The owner of this site has your request for <strong className="break-words">{sentFor}</strong>. Once they approve it, sign in with that email and your password.
        </p>
        <p className="mt-3 mb-6">IELTS Atlas sends no email. Ask the owner to tell you, or try to sign in later.</p>
        <Notice>If this address already had an account or a request, nothing has changed: its first password still counts.</Notice>
        <LinkButton href="/login" variant="primary" className="mt-6 w-full">Go to sign in</LinkButton>
      </>
    );

  const field = (f: Field, hint?: string) => ({
    id: f,
    name: f,
    required: true,
    "aria-invalid": !!wrong[f] || undefined,
    "aria-describedby": wrong[f] ? `${f}-wrong` : hint,
  });
  const mistake = (f: Field) => (wrong[f] ? <p id={`${f}-wrong`} className="mt-1 text-sm font-semibold text-wrong">{wrong[f]}</p> : null);

  return (
    <>
      <h1 className="text-2xl font-extrabold tracking-tight">Create an account</h1>
      <p className="mt-2 text-ink-muted">You can sign in as soon as the owner of this site has approved it.</p>
      <noscript>
        <p className="mt-6 text-ink">Creating an account needs JavaScript. Switch it on for this site, then reload the page.</p>
      </noscript>
      <form method="post" onSubmit={submit} noValidate className="relative mt-6 flex flex-col gap-5">
        <div>
          <Label htmlFor="name">Display name</Label>
          <Input {...field("name")} autoComplete="name" maxLength={100} />
          {mistake("name")}
        </div>
        <div>
          <Label htmlFor="email">Email</Label>
          <Input {...field("email")} type="email" autoComplete="username" maxLength={254} />
          {mistake("email")}
        </div>
        <div>
          <Label htmlFor="password">Password</Label>
          <Input {...field("password", "password-hint")} type={shown ? "text" : "password"} autoComplete="new-password" autoCapitalize="none" spellCheck={false} maxLength={128} />
          {mistake("password") ?? <p id="password-hint" className="mt-1 text-sm text-ink-muted">At least 10 characters.</p>}
          <label className="mt-1 inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} className="size-4 accent-[var(--primary)]" />
            Show password
          </label>
        </div>
        {error ? <FormError>{error}</FormError> : null}
        <Button type="submit" variant="primary" busy={busy} disabled={busy || !ready} className="w-full">
          {busy ? "Sending…" : "Create account"}
        </Button>
        {ready ? null : <LateHint page="/signup" />}
      </form>
      <p className="mt-12 text-sm text-ink-muted">
        Already have an account?{" "}
        <Link href="/login" className="tap font-bold text-primary-ink underline underline-offset-2">
          Sign in
        </Link>
      </p>
    </>
  );
}
