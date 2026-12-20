"use client";
import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
      <h1 className=" text-3xl font-extrabold tracking-tight">Something went wrong on this page</h1>
      <p className="mt-2 text-ink-muted">
        Your saved work is not affected. Try again; if it keeps happening, check that the study server is running.
      </p>
      <div className="mt-6 flex gap-3">
        <button type="button" onClick={reset} className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover">
          Try again
        </button>
        <a href="/" className="inline-flex min-h-11 items-center rounded-md border border-primary px-4 text-sm font-bold text-primary-ink">
          Go to Overview
        </a>
      </div>
    </main>
  );
}
