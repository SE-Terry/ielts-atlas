"use client";
import { ShieldCheck } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button, ErrorBox, Field, Input } from "@/components/ui";

function Form() {
  const next = useSearchParams().get("next");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(res.status === 401 ? "The email or password is not right." : (body?.message ?? "Sign-in failed."));
      }
      location.assign(next?.startsWith("/") && !next.startsWith("//") ? next : "/");
    } catch (err) {
      setError(err as Error);
      setBusy(false);
    }
  }
  return (
    <form method="post" onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Email">{(id) => <Input id={id} name="email" type="email" autoComplete="username" required />}</Field>
      <Field label="Password">{(id) => <Input id={id} name="password" type="password" autoComplete="current-password" required />}</Field>
      <ErrorBox error={error} />
      <Button type="submit" variant="primary" busy={busy} className="min-h-11">
        Sign in
      </Button>
    </form>
  );
}

export default function Login() {
  return (
    <main className="grid min-h-dvh place-items-center bg-cover px-4">
      <div className="w-full max-w-sm rounded-2xl border border-rule bg-surface p-6 shadow-3">
        <div className="mb-5 flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-full bg-cover text-foil">
            <ShieldCheck aria-hidden className="size-5" />
          </span>
          <div>
            <h1 className="text-lg font-extrabold leading-tight">Atlas Admin</h1>
            <p className="text-xs text-ink-muted">Owner sign-in. Private to the family tailnet.</p>
          </div>
        </div>
        <Suspense>
          <Form />
        </Suspense>
      </div>
    </main>
  );
}
