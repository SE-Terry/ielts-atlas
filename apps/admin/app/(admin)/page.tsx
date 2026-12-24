"use client";
import Link from "next/link";
import { fmt, useApi } from "@/lib/api";
import { Card, ErrorBox, Loading, PageHeader, Pill, Stat } from "@/components/ui";

type Overview = {
  approved: Record<string, number>;
  coverage: { academic: Record<string,number>; candidates: {area:string}[]; sections: {area:string;total:number;missing_assets:number;missing_transcripts:number;review:number}[] };
  users: { waiting: number; learners: number; owners: number; active: number; disabled: number; archived: number; active_week: number };
  recent: { name: string; last: string }[];
  library: { books: number; pdfs: number; pdfs_published: number; recordings: number; recordings_published: number; audio_seconds: number; unpublished: number; pages: number };
  bank: { version: string; writing: number; speaking: number; reading: number; listening: number; vocabulary: number; pending_edits: number };
  curriculum: { courses: number; published_versions: number; units: number };
  mappings: { verified: number; probable: number; ambiguous: number; unresolved: number };
  imports: { reviewing: number; running: number; failed: number };
  ai: { queued: number; processing: number; completed_week: number; partial_week: number; failed_week: number; retries_week: number; median_seconds: number | null };
  textbookIntelligence?: { units: number; interactive_exercises: number; objective_exercises: number; guided_exercises: number; verified_audio: number; verified_page_links: number; audio_review_queue: number; publisher_transcripts: number };
  retrieval?: { total_chunks: number; local_only_chunks: number; academic_examiner_chunks: number; reading_explanations: number; listening_explanations: number; textbook_chunks: number };
};
type Health = { checked: string; services: { id: string; label: string; ok: boolean; detail: string }[] };

export default function OverviewPage() {
  const o = useApi<Overview>(["overview"], "/overview");
  const h = useApi<Health>(["health"], "/system/health");
  if (o.isPending) return <Loading />;
  if (o.isError) return <ErrorBox error={o.error} retry={() => o.refetch()} />;
  const d = o.data;
  const a = d.coverage.academic;
  const attention = [
    d.users.waiting ? { text: `${d.users.waiting} ${d.users.waiting === 1 ? "person is" : "people are"} waiting for your approval`, href: "/users" } : null,
    d.users.disabled ? { text: `${d.users.disabled} disabled account(s)`, href: "/users?status=disabled" } : null,
    d.bank.pending_edits ? { text: `${d.bank.pending_edits} question bank edit(s) not yet published`, href: "/questions/revision" } : null,
    d.imports.reviewing ? { text: `${d.imports.reviewing} import(s) waiting for your review`, href: "/imports" } : null,
    d.imports.failed ? { text: `${d.imports.failed} import(s) failed`, href: "/imports" } : null,
    d.ai.failed_week ? { text: `${d.ai.failed_week} AI assessment(s) failed this week`, href: "/ai?status=failed" } : null,
    d.ai.partial_week ? { text: `${d.ai.partial_week} AI assessment(s) finished partially this week`, href: "/ai?status=partially_completed" } : null,
    d.mappings.ambiguous + d.mappings.unresolved ? { text: `${d.mappings.ambiguous + d.mappings.unresolved} page-to-audio mapping(s) not settled`, href: "/textbooks" } : null,
    ...(h.data?.services.filter((s) => !s.ok).map((s) => ({ text: `${s.label}: ${s.detail}`, href: "/system" })) ?? []),
  ].filter((x): x is { text: string; href: string } => !!x);
  return (
    <>
      <PageHeader title="Overview" lede="Current figures from the database. Nothing here calls a model." />
      <Card title="Needs attention" className="mb-5">
        {attention.length ? (
          <ul className="flex flex-col gap-1.5">
            {attention.map((a) => (
              <li key={a.text}>
                <Link href={a.href} className="text-sm text-primary-ink underline-offset-2 hover:underline">
                  {a.text}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">{h.isPending ? "Checking services…" : "Nothing needs attention right now."}</p>
        )}
      </Card>
      <Card title="Reading and Listening coverage" className="mb-5">
        <h2 className="mb-2 font-bold">Academic practice · published catalogue</h2>
        <p>Compared with their sources: {a.certifiedReading} of {a.reading} Reading papers and {a.certifiedListening} of {a.listening} Listening tests. Approved by you for exams: {d.approved.reading_paper ?? 0} Reading, {d.approved.listening_paper ?? 0} Listening, {d.approved.writing_task ?? 0} Writing tasks, {d.approved.speaking_scenario ?? 0} Speaking scenarios. <Link className="font-bold text-primary-ink underline" href="/exams">Review and approve</Link></p>
        <p>{a.parts} independent Listening parts · {a.scenarios} Speaking scenarios · {a.maps} maps · {a.processes} processes · {a.repeated} repeated Task 1 references</p>
        <p className="mb-4 text-sm">Gap to 20 practice papers per skill · {Math.max(0,20-a.reading)} Reading · {Math.max(0,20-a.listening)} Listening</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {d.coverage.sections.filter(s=>s.area!=="General Training Reading").map(s => <div key={s.area}>
            <Link className="font-bold text-primary-ink underline" href={s.area==="Listening"?"/questions/listening":"/questions/reading"}>{s.area}</Link>
            <p>{d.coverage.candidates.filter(c=>c.area===s.area).length} full paper candidates · {s.total} practice sections</p>
            <p className="text-sm">{s.review} key or readiness gaps · {s.missing_assets} media gaps{s.area==="Listening" && ` · ${s.missing_transcripts} missing transcripts`}</p>
          </div>)}
        </div>
        <details className="mt-3"><summary className="tap cursor-pointer font-semibold">General Training archive</summary>
          <Link className="underline" href="/questions/reading">{d.coverage.sections.find(s=>s.area==="General Training Reading")?.total ?? 0} Reading sections</Link>
        </details>
        <p className="mt-3 text-sm">Candidates require 40 ordered answers. Check source quality before using them in an exam.</p>
      </Card>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="Accounts" actions={<Link className="tap text-sm font-semibold text-primary-ink hover:underline" href="/users">Manage</Link>}>
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
            <Stat label="Learners" value={d.users.learners} href="/users?role=learner" />
            <Stat label="Owners" value={d.users.owners} href="/users?role=owner" />
            <Stat label="Active" value={d.users.active} />
            <Stat label="Studied this week" value={d.users.active_week} />
          </div>
          {d.recent.length ? (
            <ul className="mt-3 divide-y divide-rule border-t border-rule text-sm">
              {d.recent.map((r) => (
                <li key={r.name} className="flex justify-between py-1.5">
                  <span>{r.name}</span>
                  <span className="text-ink-muted">{fmt.ago(r.last)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-ink-muted">No practice recorded yet.</p>
          )}
        </Card>
        <Card title="AI assessments" actions={<Link className="tap text-sm font-semibold text-primary-ink hover:underline" href="/ai">Open queue</Link>}>
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
            <Stat label="Queued" value={d.ai.queued} href="/ai?status=queued" />
            <Stat label="Processing" value={d.ai.processing} href="/ai?open=true" />
            <Stat label="Completed (7 days)" value={d.ai.completed_week} />
            <Stat label="Failed (7 days)" value={d.ai.failed_week} href="/ai?status=failed" />
          </div>
          <p className="mt-2 px-2 text-xs text-ink-muted">
            {d.ai.retries_week} retr{d.ai.retries_week === 1 ? "y" : "ies"} this week · median time to result {d.ai.median_seconds === null ? "not available yet" : fmt.duration(d.ai.median_seconds)}
          </p>
        </Card>
        <Card title="Textbook library" actions={<Link className="tap text-sm font-semibold text-primary-ink hover:underline" href="/textbooks">Manage</Link>}>
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
            <Stat label="Volumes" value={d.library.books} />
            <Stat label="PDFs published" value={`${d.library.pdfs_published} / ${d.library.pdfs}`} sub={`${fmt.n(d.library.pages)} approved pages`} />
            <Stat label="Recordings published" value={`${d.library.recordings_published} / ${d.library.recordings}`} sub={fmt.duration(d.library.audio_seconds)} />
            <Stat label="Unpublished files" value={d.library.unpublished} />
          </div>
          <p className="mt-2 px-2 text-xs text-ink-muted">
            Audio mappings: {d.mappings.verified} verified · {d.mappings.probable} probable · {d.mappings.ambiguous} ambiguous · {d.mappings.unresolved} unresolved
          </p>
          {d.textbookIntelligence && (
            <div className="mt-3 border-t border-rule pt-3">
              <p className="px-2 text-xs font-medium text-ink">
                Textbook exercises: {d.textbookIntelligence.units} units · {d.textbookIntelligence.interactive_exercises} interactive exercises ({d.textbookIntelligence.objective_exercises} objective · {d.textbookIntelligence.guided_exercises} guided)
              </p>
              <p className="mt-1 px-2 text-xs text-ink-muted">
                Audio alignment: {d.textbookIntelligence.verified_audio} verified recordings · {d.textbookIntelligence.verified_page_links} verified page links · {d.textbookIntelligence.audio_review_queue} in review queue · {d.textbookIntelligence.publisher_transcripts} publisher transcripts
              </p>
            </div>
          )}
          {d.retrieval && (
            <div className="mt-2 border-t border-rule pt-2">
              <p className="px-2 text-xs text-ink-muted">
                Retrieval index: {fmt.n(d.retrieval.total_chunks)} chunks ({fmt.n(d.retrieval.local_only_chunks)} local-only) · {d.retrieval.academic_examiner_chunks} Academic examiner · {d.retrieval.reading_explanations} Reading explanations · {d.retrieval.listening_explanations} Listening explanations · {d.retrieval.textbook_chunks} textbook guidance
              </p>
            </div>
          )}
        </Card>
        <Card title="Question bank and courses" actions={<Link className="tap text-sm font-semibold text-primary-ink hover:underline" href="/questions/writing">Manage</Link>}>
          <div className="grid grid-cols-3 gap-1 2xl:grid-cols-6">
            <Stat label="Writing" value={fmt.n(d.bank.writing)} href="/questions/writing" />
            <Stat label="Speaking" value={fmt.n(d.bank.speaking)} href="/questions/speaking" />
            <Stat label="Reading" value={d.bank.reading} href="/questions/reading" />
            <Stat label="Listening" value={d.bank.listening} href="/questions/listening" />
            <Stat label="Vocabulary" value={fmt.n(d.bank.vocabulary)} href="/questions/vocabulary" />
            <Stat label="Courses" value={d.curriculum.courses} href="/courses" />
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-2 px-2 text-xs text-ink-muted">
            Catalogue version <code className="font-mono">{d.bank.version.slice(0, 20)}</code>
            {d.bank.pending_edits ? <Pill tone="warn">{d.bank.pending_edits} unpublished edits</Pill> : null}
          </p>
        </Card>
      </div>
      <Card title="Services" className="mt-5" actions={<Link className="tap text-sm font-semibold text-primary-ink hover:underline" href="/system">Details</Link>}>
        {h.isPending ? (
          <Loading label="Checking services" />
        ) : h.isError ? (
          <ErrorBox error={h.error} />
        ) : (
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {h.data.services.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg border border-rule px-3 py-2 text-sm">
                <span className="truncate">{s.label}</span>
                <Pill tone={s.ok ? "good" : "bad"} dot>
                  {s.ok ? "OK" : "Problem"}
                </Pill>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
