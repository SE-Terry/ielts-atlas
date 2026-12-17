import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
      <p className="font-serif text-xl font-semibold text-shell dark:text-ink">IELTS Atlas</p>
      <h1 className="mt-6 font-serif text-3xl font-semibold">This page is not in the catalogue</h1>
      <p className="mt-2 text-ink-muted">The link may be incomplete, or the item was removed in a newer import.</p>
      <Link href="/" className="mt-6 inline-flex min-h-11 w-fit items-center rounded-md bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover">
        Go to Overview
      </Link>
    </main>
  );
}
