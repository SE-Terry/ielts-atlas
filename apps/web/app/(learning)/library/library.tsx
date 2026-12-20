"use client";
import type { Phrase } from "@atlas/contracts";
import Link from "next/link";
import { messageOf } from "@/lib/api";
import { usePhrases, useResources, useScripts, useSupplements } from "@/lib/queries";
import { resourceName } from "@/lib/titles";
import { useUrlState } from "@/lib/url";
import { SaveButton, useSaved } from "@/components/bookmark";
import { FiledRow } from "@/components/shelf";
import { Empty, Failure, PageHeader, Pager, RowsSkeleton, Tag, cx } from "@/components/ui";

const tabs = [
  { id: "assessment", label: "Assessment" },
  { id: "samples", label: "Sample scripts" },
  { id: "phrases", label: "Phrases" },
  { id: "documents", label: "Guides" },
] as const;

export function Library() {
  const { values, set, offset } = useUrlState(["tab"] as const);
  const tab = tabs.some((t) => t.id === values.tab) ? values.tab : "assessment";
  return (
    <>
      <PageHeader title="Library" lede="Official assessment material, examiner-marked scripts, bilingual idea phrases and study guides." />
      <div role="tablist" aria-label="Library sections" className="mb-6 flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl border border-rule bg-surface-sunk p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => set({ tab: t.id === "assessment" ? null : t.id })}
            className={cx(
              "inline-flex min-h-10 shrink-0 items-center rounded-xl px-3.5 text-sm font-bold transition-colors duration-150",
              tab === t.id ? "bg-surface-raised text-ink shadow-1" : "text-ink-muted hover:text-ink",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={tabs.find((t) => t.id === tab)?.label}>
        {tab === "assessment" ? <Resources /> : tab === "samples" ? <Scripts /> : tab === "phrases" ? <Phrases offset={offset} onPage={(o) => set({ offset: o })} /> : <Documents />}
      </div>
    </>
  );
}

function Resources() {
  const list = useResources();
  const saved = useSaved();
  if (list.isPending) return <RowsSkeleton />;
  if (list.error) return <Failure message={messageOf(list.error)} retry={() => list.refetch()} />;
  if (!list.data.length) return <Empty title="No assessment resources in this import" />;
  return (
    <ul className="divide-y divide-rule rounded-2xl border border-rule bg-surface px-4 shadow-1 sm:px-5">
      {list.data.map((r) => (
        <FiledRow
          key={r.id}
          mark={r.topic.startsWith("speaking") ? "S·A" : r.topic.startsWith("writing") ? "W·A" : "LIB"}
          href={`/library/resources/${r.id}`}
          title={resourceName(r.topic)}
          detail={r.version ?? undefined}
          action={<SaveButton id={r.id} label={resourceName(r.topic)} compact saved={saved.has(r.id)} />}
        />
      ))}
    </ul>
  );
}

function Scripts() {
  const list = useScripts();
  if (list.isPending) return <RowsSkeleton />;
  if (list.error) return <Failure message={messageOf(list.error)} retry={() => list.refetch()} />;
  if (!list.data.length) return <Empty title="No sample scripts in this import" />;
  return (
    <>
      <p className="mb-3 max-w-prose text-sm text-ink-muted">
        Candidate answers with the examiner&apos;s band and comments, from the official sample materials.
      </p>
      <ul className="divide-y divide-rule rounded-2xl border border-rule bg-surface px-4 shadow-1 sm:px-5">
        {list.data.map((s, i) => (
          <FiledRow
            key={s.id}
            mark="W·S"
            href={`/library/scripts/${s.id}`}
            title={`Sample script ${i + 1}`}
            detail={[s.words ? `${s.words} words` : null, s.question_id ? "Linked to a writing question" : null].filter(Boolean).join(" · ") || undefined}
            state={s.score != null ? <Tag tone="accent">Examiner band {s.score}</Tag> : <Tag>Unbanded</Tag>}
          />
        ))}
      </ul>
    </>
  );
}

function Phrases({ offset, onPage }: { offset: number; onPage: (o: number) => void }) {
  const list = usePhrases(offset);
  if (list.isPending) return <RowsSkeleton />;
  if (list.error) return <Failure message={messageOf(list.error)} retry={() => list.refetch()} />;
  if (!list.data.length) return <Empty title="No phrases in this import" />;
  const groups = new Map<string, Phrase[]>();
  for (const p of list.data) {
    const k = p.topic ?? "Other";
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  return (
    <>
      <p className="mb-4 max-w-prose text-sm text-ink-muted">Idea phrases for Writing Task 2, with Vietnamese meanings.</p>
      <div className="space-y-8">
        {[...groups].map(([topic, phrases]) => (
          <section key={topic} aria-label={topic}>
            <h2 className="mb-2 border-b border-rule pb-2 text-base font-extrabold tracking-tight text-ink capitalize">
              {topic.toLowerCase()}
            </h2>
            <ul className="divide-y divide-rule">
              {phrases.map((p) => (
                <li key={p.id} className="grid gap-1 py-3 md:grid-cols-2 md:gap-6">
                  <div>
                    {p.issue ? <p className="text-xs font-bold text-ink-muted capitalize">{p.issue.toLowerCase()}</p> : null}
                    <p lang="en">{p.phrase}</p>
                  </div>
                  <p lang="vi" className="font-serif text-ink-muted">
                    {p.meaning}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <Pager offset={offset} limit={100} count={list.data.length} onChange={onPage} noun="Phrases" />
    </>
  );
}

function Documents() {
  const list = useSupplements();
  if (list.isPending) return <RowsSkeleton />;
  if (list.error) return <Failure message={messageOf(list.error)} retry={() => list.refetch()} />;
  if (!list.data.length) return <Empty title="No guides in this import" />;
  return (
    <ul className="divide-y divide-rule rounded-2xl border border-rule bg-surface px-4 shadow-1 sm:px-5">
      {list.data.map((d) => (
        <li key={d.id}>
          <Link href={`/library/documents/${d.id}`} className="group flex flex-col py-3.5">
            <span className="font-bold group-hover:text-primary-ink">{docName(d.filename)}</span>
            <span className="text-sm text-ink-muted capitalize">{d.category}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function docName(filename: string) {
  return filename
    .replace(/\.pdf$/i, "")
    .replace(/^\d+-/, "")
    .replace(/-WEB$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\bielts\b/gi, "IELTS")
    .trim()
    .replace(/^./, (c) => c.toUpperCase());
}
