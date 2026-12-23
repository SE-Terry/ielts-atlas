import { Suspense } from "react";
import { LoginForm } from "./form";

export default function LoginPage() {
  return (
    <main className="grid grid-cols-1 grid-rows-[auto_1fr] min-h-dvh lg:grid-rows-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <section className="flex flex-col justify-between cover px-6 py-8 text-on-cover sm:px-10 lg:py-12">
        <p className=" text-xl font-extrabold tracking-tight">IELTS Atlas</p>
        {/* biome-ignore lint/performance/noImgElement: static decorative SVG, sized, no optimisation needed */}
        <img src="/illustrations/study-pass.svg" alt="" width={640} height={480} decoding="async" className="mx-auto my-6 hidden w-full max-w-md lg:block" />
        <div className="my-10 max-w-md lg:my-0">
          <p className="text-2xl font-extrabold leading-snug tracking-tight sm:text-3xl [text-wrap:balance]">
            A private study workspace for Writing, Speaking, Reading, Listening and vocabulary.
          </p>
          <p className="mt-4 text-on-cover-muted">
            Accounts are created by whoever runs this server. If you need one, ask them.
          </p>
        </div>
        <p className="hidden text-sm text-on-cover-muted lg:block">For invited learners only.</p>
      </section>
      <section className="flex items-start justify-center px-6 py-10 sm:px-10 lg:items-center">
        <div className="w-full max-w-sm">
          <h1 className=" text-2xl font-extrabold tracking-tight">Sign in</h1>
          {/* Without JavaScript the form is there, but its button stays disabled: nothing can be sent. */}
          <noscript>
            <p className="mt-6 text-ink">Signing in needs JavaScript. Switch it on for this site, then reload the page.</p>
          </noscript>
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
      </section>
    </main>
  );
}
