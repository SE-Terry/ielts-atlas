import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "./form";

export default function LoginPage() {
  return (
    <>
      <h1 className=" text-2xl font-extrabold tracking-tight">Sign in</h1>
      {/* Without JavaScript the form is there, but its button stays disabled: nothing can be sent. */}
      <noscript>
        <p className="mt-6 text-ink">Signing in needs JavaScript. Switch it on for this site, then reload the page.</p>
      </noscript>
      <Suspense>
        <LoginForm />
      </Suspense>
      <p className="mt-12 text-sm text-ink-muted">
        No account yet?{" "}
        <Link href="/signup" className="tap font-bold text-primary-ink underline underline-offset-2">
          Create an account
        </Link>
      </p>
    </>
  );
}
