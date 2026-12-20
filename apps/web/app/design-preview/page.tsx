import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { fixtureBooks, fixtureCourse, fixtureOutline, fixturePageText, fixtureWorkbook } from "@/components/resources/fixtures";
import { CourseOutline, EmptyShelf, ReaderFrame, TextbookShelf } from "@/components/resources/textbook";
import { WorkbookPreview } from "./workbook-preview";

// Design review only: every value below is a fixture. Off unless the server sets ATLAS_DESIGN_PREVIEW=1,
// so production never serves it. Not a textbook route: Codex owns those.
export const dynamic = "force-dynamic";
export const metadata = { title: "Design preview · IELTS Atlas", robots: { index: false } };

export default async function DesignPreview({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  if (process.env.ATLAS_DESIGN_PREVIEW !== "1") notFound();
  const page = Math.min(8, Math.max(1, Number((await searchParams).page ?? 1) || 1));
  return (
    <main className="mx-auto w-full max-w-6xl space-y-14 px-4 py-10 sm:px-6 lg:px-10">
      <div>
        <p className="mb-4 inline-flex rounded-full bg-warn-tint px-3 py-1 text-xs font-extrabold tracking-[0.1em] text-warn uppercase">
          Design fixtures · not real data
        </p>
        <PageHeader title="Textbooks, reader, course and Workbook" lede="Presentational components waiting for the textbook integration. Every title and number on this page is a placeholder." />
      </div>
      <TextbookShelf title="Textbooks" aside="5 fixture books" books={fixtureBooks} hrefFor={() => "#"} />
      <section aria-labelledby="empty">
        <h2 id="empty" className="mb-3 text-xl font-extrabold tracking-tight">
          Empty state
        </h2>
        <EmptyShelf />
      </section>
      <section aria-labelledby="reader">
        <h2 id="reader" className="mb-3 text-xl font-extrabold tracking-tight">
          Reader
        </h2>
        <ReaderFrame title="Sample Academic Course Book" outline={fixtureOutline} page={{ number: page, text: fixturePageText }} pages={8} hrefForPage={(n) => `/design-preview?page=${n}#reader`} />
      </section>
      <section aria-labelledby="course">
        <h2 id="course" className="mb-3 text-xl font-extrabold tracking-tight">
          Course outline
        </h2>
        <CourseOutline units={fixtureCourse} />
      </section>
      <section aria-labelledby="workbook">
        <h2 id="workbook" className="mb-3 text-xl font-extrabold tracking-tight">
          Workbook exercise
        </h2>
        <WorkbookPreview items={fixtureWorkbook} />
      </section>
    </main>
  );
}
