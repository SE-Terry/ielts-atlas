/** The two pages for people without a session: sign in and create an account. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid grid-cols-1 grid-rows-[auto_1fr] min-h-dvh lg:grid-rows-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <section className="flex flex-col justify-between cover px-6 py-6 text-on-cover sm:px-10 lg:py-12">
        <p className=" text-xl font-extrabold tracking-tight">IELTS Atlas</p>
        {/* biome-ignore lint/performance/noImgElement: static decorative SVG, sized, no optimisation needed */}
        <img src="/illustrations/study-pass.svg" alt="" width={640} height={480} decoding="async" className="mx-auto my-6 hidden w-full max-w-md lg:block" />
        <div className="mt-5 max-w-md lg:mt-0">
          <p className="text-lg font-extrabold leading-snug tracking-tight sm:text-3xl [text-wrap:balance]">
            A private study workspace for Writing, Speaking, Reading, Listening and vocabulary.
          </p>
          <p className="mt-2 text-sm text-on-cover-muted sm:mt-4 sm:text-base">
            Anyone can ask for an account. The owner of this site approves each one before it can be used.
          </p>
        </div>
        <p className="hidden text-sm text-on-cover-muted lg:block">For approved learners only.</p>
      </section>
      <section className="flex items-start justify-center px-6 py-8 sm:px-10 sm:py-10 lg:items-center">
        <div className="w-full max-w-sm">{children}</div>
      </section>
    </main>
  );
}
