import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <section className="flex flex-col justify-between cover px-6 py-8 text-on-cover sm:px-10 lg:py-12">
        <p className=" text-xl font-extrabold tracking-tight">IELTS Atlas</p>
        {/* biome-ignore lint/performance/noImgElement: static decorative WebP, sized, no optimisation needed */}
        <img src="/illustrations/passport-desk.webp" alt="" width={640} height={480} decoding="async" className="mx-auto my-6 hidden w-full max-w-md lg:block" />
        <div className="my-10 max-w-md lg:my-0">
          <p className="font-serif text-2xl leading-snug sm:text-3xl">
            A private study workspace for Writing, Speaking, Reading, Listening and vocabulary.
          </p>
          <p className="mt-4 text-on-cover-muted">
            Accounts are created by whoever runs this server. If you need one, ask them.
          </p>
        </div>
        <p className="hidden text-sm text-on-cover-muted lg:block">Available only on this private network.</p>
      </section>
      <section className="flex items-center justify-center px-6 py-10 sm:px-10">
        <div className="w-full max-w-sm">
          <h1 className=" text-2xl font-extrabold tracking-tight">Sign in</h1>
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
      </section>
    </main>
  );
}
