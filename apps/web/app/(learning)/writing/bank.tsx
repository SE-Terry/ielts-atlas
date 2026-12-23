"use client";
import type { Prompt } from "@atlas/contracts";
import { Search } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { messageOf } from "@/lib/api";
import { useList, useQuestions } from "@/lib/queries";
import { promptHeadline } from "@/lib/titles";
import { useUrlState } from "@/lib/url";
import { SaveButton, useSaved } from "@/components/bookmark";
import { FiledRow, markFor } from "@/components/shelf";
import { MoreFilters } from "@/components/filters";
import { Empty, Failure, Input, Label, PageHeader, Pager, RowsSkeleton, Select, Tag } from "@/components/ui";

const LIMIT = 20;
const keys = ["q", "module", "task", "theme", "type", "visual", "ready", "samples"] as const;

export function WritingBank() {
  const { values, set, offset } = useUrlState(keys);
  const ready = values.ready || "true";
  const list = useQuestions("writing", {
    q: values.q || undefined,
    module: values.module || undefined,
    task: values.task || undefined,
    theme: values.theme || undefined,
    visual: values.visual || undefined,
    type: values.type || undefined,
    ready: ready === "all" ? undefined : ready,
    samples: values.samples || undefined,
    limit: LIMIT,
    offset,
  });
  const saved = useSaved();
  const filtered = keys.some((k) => k !== "ready" && values[k]);
  return (
    <>
      <PageHeader
        title="Writing"
        lede="Academic and General Training tasks from the imported sources. Open a question to read it in full, see linked samples, and start practice."
      />
      <Filters values={values} ready={ready} set={set} />
      <div aria-live="polite" className="sr-only">
        {list.data ? `${list.data.length} questions shown` : ""}
      </div>
      {list.isPending ? (
        <RowsSkeleton label="Loading writing questions" />
      ) : list.error ? (
        <Failure message={messageOf(list.error)} retry={() => list.refetch()} />
      ) : list.data.length === 0 ? (
        <Empty
          title="No writing questions match"
          action={
            filtered ? (
              <button type="button" className="tap cursor-pointer text-sm font-bold text-primary-ink underline underline-offset-4" onClick={() => set({ q: null, module: null, task: null, theme: null, type: null, visual: null, samples: null })}>
                Clear filters
              </button>
            ) : undefined
          }
        >
          {ready === "true" ? "Only ready questions are shown. Choose “All, including reference only” to widen the search." : "Try fewer filters or a shorter search."}
        </Empty>
      ) : (
        <div className={list.isPlaceholderData ? "opacity-60 transition-opacity" : undefined}>
          <ul className="divide-y divide-rule rounded-2xl border border-rule bg-surface px-4 shadow-1 sm:px-5">
            {list.data.map((p) => (
              <QuestionRow key={p.id} prompt={p} saved={saved.has(p.id)} />
            ))}
          </ul>
          <Pager offset={offset} limit={LIMIT} count={list.data.length} onChange={(o) => set({ offset: o })} noun="Questions" />
        </div>
      )}
    </>
  );
}

function QuestionRow({ prompt, saved }: { prompt: Prompt; saved: boolean }) {
  return (
    <FiledRow
      mark={markFor(prompt.area)}
      href={`/writing/${prompt.id}`}
      title={promptHeadline(prompt)}
      detail={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>{prompt.area}</span>
          {prompt.types[0] ? <span aria-hidden>·</span> : null}
          {prompt.types.slice(0, 2).map((t) => (
            <span key={t}>{t}</span>
          ))}
          {prompt.visual ? <span>· {prompt.visual}</span> : null}
        </span>
      }
      state={
        <span className="flex flex-wrap justify-end gap-1.5">
          {prompt.ready ? null : <Tag tone="warn">Reference only</Tag>}
          {prompt.samples ? <Tag tone="accent">Samples</Tag> : null}
        </span>
      }
      action={<SaveButton id={prompt.id} label="this question" compact saved={saved} />}
    />
  );
}

function Filters({
  values,
  ready,
  set,
}: {
  values: Record<(typeof keys)[number], string>;
  ready: string;
  set: (p: Record<string, string | null>) => void;
}) {
  const id = useId();
  const themes = useList("catalog/themes");
  const types = useList("catalog/question-types");
  const [q, setQ] = useState(values.q);
  useEffect(() => setQ(values.q), [values.q]);
  useEffect(() => {
    if (q === values.q) return;
    const t = setTimeout(() => set({ q: q.trim() || null }), 350);
    return () => clearTimeout(t);
  }, [q, values.q, set]);
  return (
    <search><form onSubmit={(e) => e.preventDefault()} className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
      <div className="sm:col-span-2 lg:col-span-2">
        <Label htmlFor={`${id}-q`}>Search question text</Label>
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted" />
          <Input id={`${id}-q`} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. public transport" className="pl-9" />
        </div>
      </div>
      <MoreFilters active={[values.module, values.task, values.theme, values.type, values.visual].filter(Boolean).length}>
      <div>
        <Label htmlFor={`${id}-m`}>Module</Label>
        <Select id={`${id}-m`} value={values.module} onChange={(e) => set({ module: e.target.value, visual: null })}>
          <option value="">Both</option>
          <option value="Academic">Academic</option>
          <option value="General Training">General Training</option>
        </Select>
      </div>
      <div>
        <Label htmlFor={`${id}-t`}>Task</Label>
        <Select id={`${id}-t`} value={values.task} onChange={(e) => set({ task: e.target.value, visual: null })}>
          <option value="">Task 1 and 2</option>
          <option value="1">Task 1</option>
          <option value="2">Task 2</option>
        </Select>
      </div>
      <div>
        <Label htmlFor={`${id}-th`}>Theme</Label>
        <Select id={`${id}-th`} value={values.theme} onChange={(e) => set({ theme: e.target.value })} disabled={!themes.data}>
          <option value="">Any theme</option>
          {themes.data?.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Label htmlFor={`${id}-ty`}>Question type</Label>
        <Select id={`${id}-ty`} value={values.type} onChange={(e) => set({ type: e.target.value })} disabled={!types.data}>
          <option value="">Any type</option>
          {types.data?.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Label htmlFor={`${id}-visual`}>Task 1 visual</Label>
        <Select id={`${id}-visual`} value={values.visual} onChange={(e) => set(e.target.value ? {visual:e.target.value, task:"1", module:"Academic"} : {visual:null})}>
          <option value="">Any visual</option>
          {Object.entries({line:"Line graph",bar:"Bar chart",pie:"Pie chart",table:"Table",multiple:"Mixed charts",map:"Map",process:"Process"}).map(([v,label])=><option key={v} value={v}>{label}</option>)}
        </Select>
      </div>
      </MoreFilters>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 sm:col-span-2 lg:col-span-6">
        <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <legend className="sr-only">Readiness</legend>
          {[
            ["true", "Ready to practise"],
            ["all", "All, including reference only"],
          ].map(([v, l]) => (
            <label key={v} className="inline-flex min-h-10 cursor-pointer items-center gap-2">
              <input type="radio" name={`${id}-ready`} checked={ready === v} onChange={() => set({ ready: v === "true" ? null : v })} className="size-4 accent-[var(--primary)]" />
              {l}
            </label>
          ))}
        </fieldset>
        <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={values.samples === "true"} onChange={(e) => set({ samples: e.target.checked ? "true" : null })} className="size-4 accent-[var(--primary)]" />
          With examiner-marked samples
        </label>
      </div>
    </form></search>
  );
}
