"use client";
import { useState } from "react";
import { formats, FormatFilter } from "@/components/catalog/formats";
import type { Paper, Section } from "@atlas/contracts";
import { messageOf } from "@/lib/api";
import { usePapers, usePassages } from "@/lib/queries";
import { paperName } from "@/lib/titles";
import { SaveButton, useSaved } from "@/components/bookmark";
import { FiledRow, markFor } from "@/components/shelf";
import { Select, Empty, Failure, PageHeader, RowsSkeleton, SectionTitle, Tag } from "@/components/ui";

export function ReadingList() {
  const [moduleName,setModule]=useState("");
  const [format,setFormat]=useState("");
  const papers = usePapers();
  const passages = usePassages();
  const matches=(s: Section)=>(!moduleName || s.area===moduleName) && (!format || formats(s).includes(format));
  const filtered = passages.data?.filter(matches) ?? [];
  const saved = useSaved();
  const error = papers.error ?? passages.error;
  return (
    <>
      <PageHeader
        title="Reading"
        lede="Complete papers and single passages with their published answer keys. Answers are checked only after you submit."
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <label htmlFor="reading-module" className="text-sm font-bold">Module
          <Select id="reading-module" value={moduleName} onChange={e=>setModule(e.target.value)}>
            <option value="">Both modules</option><option>Academic Reading</option><option>General Training Reading</option>
          </Select>
        </label>
        <FormatFilter sections={passages.data??[]} value={format} set={setFormat}/>
      </div>
      {error ? (
        <Failure message={messageOf(error)} retry={() => { papers.refetch(); passages.refetch(); }} />
      ) : !papers.data || !passages.data ? (
        <RowsSkeleton label="Loading reading papers" />
      ) : !filtered.length ? (
        <Empty title="No passages match these filters" />
      ) : (
        <div className="space-y-10">
          {papers.data.filter(p=>filtered.some(s=>s.test_id===p.id)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map((paper) => (
            <PaperGroup key={paper.id} paper={paper} passages={passages.data.filter((s) => s.test_id === paper.id).sort((a, b) => a.page - b.page)} format={format} saved={saved} />
          ))}
          <Loose passages={filtered.filter((s) => !s.test_id || !papers.data.some((p) => p.id === s.test_id))} saved={saved} />
        </div>
      )}
    </>
  );
}

function PaperGroup({ paper, passages, saved, format }: { format:string; paper: Paper; passages: Section[]; saved: Set<string> }) {
  return (
    <section aria-label={paperName(paper)}>
      <SectionTitle aside={paper.complete ? "Full paper · 60 minutes suggested" : "Incomplete paper"}>{paperName(paper)}</SectionTitle>
      <ul className="divide-y divide-rule border-b border-rule">
        <FiledRow
          mark={markFor(paper.area)}
          href={`/reading/${paper.id}`}
          title="Whole paper"
          detail={`${passages.length} passages, taken in one sitting`}
          state={paper.complete ? null : <Tag tone="warn">Not offered</Tag>}
          action={<SaveButton id={paper.id} label="this paper" compact saved={saved.has(paper.id)} />}
        />
        {passages.map((s, i) => format && !formats(s).includes(format) ? null : (
          <PassageRow key={s.id} section={s} ordinal={i + 1} saved={saved.has(s.id)} />
        ))}
      </ul>
    </section>
  );
}

function PassageRow({ section, ordinal, saved }: { section: Section; ordinal?: number; saved: boolean }) {
  return (
    <FiledRow
      mark={markFor(section.area)}
      href={`/reading/${section.id}`}
      title={section.source==="govuk-atlas"?"Booking time off · Atlas workplace practice":ordinal ? `Passage ${ordinal}` : "Passage"}
      detail={`Source pages ${section.page}–${section.end_page} · ${formats(section).join(" · ")}`}
      state={section.ready ? null : <Tag tone="warn">Reference only</Tag>}
      action={<SaveButton id={section.id} label="this passage" compact saved={saved} />}
    />
  );
}

function Loose({ passages, saved }: { passages: Section[]; saved: Set<string> }) {
  if (!passages.length) return null;
  return (
    <section aria-label="Other passages">
      <SectionTitle>Other passages</SectionTitle>
      <ul className="divide-y divide-rule border-b border-rule">
        {passages.map((s) => (
          <PassageRow key={s.id} section={s} saved={saved.has(s.id)} />
        ))}
      </ul>
    </section>
  );
}
