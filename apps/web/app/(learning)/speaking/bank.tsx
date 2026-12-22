"use client";
import {useQuery} from "@tanstack/react-query";
import {StartButton} from "@/components/catalog/start";
import * as c from "@atlas/contracts";
import type { Prompt } from "@atlas/contracts";
import { Search, Shuffle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { api, messageOf, qs } from "@/lib/api";
import { useAIPreferences, useCoverage, useQuestions, useStartSession } from "@/lib/queries";
import { promptHeadline } from "@/lib/titles";
import { useUrlState } from "@/lib/url";
import { SaveButton, useSaved } from "@/components/bookmark";
import { FiledRow, markFor } from "@/components/shelf";
import { ExaminerInvite } from "@/components/speaking/lobby";
import { Button, Empty, Failure, Input, Label, PageHeader, Pager, RowsSkeleton, Select, Tag } from "@/components/ui";

const LIMIT = 20;
const keys = ["q", "part", "topic", "ready"] as const;

export function SpeakingBank() {
  const linked = useQuery({queryKey:["speaking-scenarios"],queryFn:()=>api<{topic:string;ids:string[]}[]>("speaking/scenarios",{schema:c.scenarios})});
  const audio = Boolean(useAIPreferences().data?.speakingAudio);
  const { values, set, offset } = useUrlState(keys);
  const ready = values.ready || "true";
  const list = useQuestions("speaking", {
    q: values.q || undefined,
    part: values.part || undefined,
    topic: values.topic || undefined,
    ready: ready === "all" ? undefined : ready,
    limit: LIMIT,
    offset,
  });
  const saved = useSaved();
  const id = useId();
  const [q, setQ] = useState(values.q);
  useEffect(() => setQ(values.q), [values.q]);
  useEffect(() => {
    if (q === values.q) return;
    const t = setTimeout(() => set({ q: q.trim() || null }), 350);
    return () => clearTimeout(t);
  }, [q, values.q, set]);
  return (
    <>
      <PageHeader
        title="Speaking"
        lede={audio ? "Part 1, 2 and 3 prompts. Say your answer aloud, then record it or write notes." : "Part 1, 2 and 3 prompts. Practice is text only: say your answer aloud, then write notes. Nothing is recorded or scored."}
        actions={<FullTest />}
      />
      <ExaminerInvite />
      {linked.data?.length ? <section className="mb-6 space-y-2" aria-label="Linked practice">
        <h2 className="font-bold">Practise three parts on one topic</h2>
        <p className="text-sm text-ink-muted">Atlas grouped these independent prompts by theme.</p>
        <div className="flex flex-wrap gap-2">{linked.data.map(s=><StartButton key={s.topic} label={s.topic} variant="secondary" body={{skill:"speaking",selection:s.ids.map(id=>({id}))}}/>)}</div>
      </section> : null}
      <search><form onSubmit={(e) => e.preventDefault()} className="mb-6 grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <Label htmlFor={`${id}-q`}>Search prompts</Label>
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted" />
            <Input id={`${id}-q`} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. hometown, park" className="pl-9" />
          </div>
        </div>
        <div>
          <Label htmlFor={`${id}-p`}>Part</Label>
          <Select id={`${id}-p`} value={values.part} onChange={(e) => set({ part: e.target.value })}>
            <option value="">All parts</option>
            <option value="1">Part 1 · interview</option>
            <option value="2">Part 2 · long turn</option>
            <option value="3">Part 3 · discussion</option>
          </Select>
        </div>
        <div>
          <Label htmlFor={`${id}-r`}>Show</Label>
          <Select id={`${id}-r`} value={ready} onChange={(e) => set({ ready: e.target.value === "true" ? null : e.target.value })}>
            <option value="true">Ready to practise</option>
            <option value="all">All, including reference only</option>
          </Select>
        </div>
        {values.topic ? (
          <p className="text-sm sm:col-span-3">
            Topic: <strong>{values.topic}</strong>{" "}
            <button type="button" className="ml-1 text-primary-ink underline underline-offset-4" onClick={() => set({ topic: null })}>
              Clear topic
            </button>
          </p>
        ) : null}
      </form></search>
      {list.isPending ? (
        <RowsSkeleton label="Loading speaking prompts" />
      ) : list.error ? (
        <Failure message={messageOf(list.error)} retry={() => list.refetch()} />
      ) : list.data.length === 0 ? (
        <Empty title="No speaking prompts match">Try another word or a different part.</Empty>
      ) : (
        <div className={list.isPlaceholderData ? "opacity-60 transition-opacity" : undefined}>
          <ul className="divide-y divide-rule rounded-2xl border border-rule bg-surface px-4 shadow-1 sm:px-5">
            {list.data.map((p) => (
              <Row key={p.id} prompt={p} saved={saved.has(p.id)} />
            ))}
          </ul>
          <Pager offset={offset} limit={LIMIT} count={list.data.length} onChange={(o) => set({ offset: o })} noun="Prompts" />
        </div>
      )}
    </>
  );
}

function Row({ prompt, saved }: { prompt: Prompt; saved: boolean }) {
  const count = prompt.questions.length;
  return (
    <FiledRow
      mark={markFor(prompt.area)}
      href={`/speaking/${prompt.id}`}
      title={prompt.topic || promptHeadline(prompt, 90)}
      detail={
        prompt.cue
          ? promptHeadline({ ...prompt, topic: null, questions: [] }, 110)
          : `${prompt.area} · ${count} ${count === 1 ? "question" : "questions"}`
      }
      state={prompt.ready ? null : <Tag tone="warn">Reference only</Tag>}
      action={<SaveButton id={prompt.id} label="this prompt" compact saved={saved} />}
    />
  );
}

/** One ready prompt from each part, chosen at random from the catalogue's real counts. */
function FullTest() {
  const coverage = useCoverage();
  const start = useStartSession();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setError(null);
    try {
      const selection: { id: string }[] = [];
      for (const part of [1, 2, 3]) {
        const ready = coverage.data?.find((r) => r.area === `Speaking Part ${part}` && r.unit === "canonical prompts")?.ready ?? 0;
        if (!ready) throw new Error(`No ready Part ${part} prompt is available.`);
        const offset = Math.floor(Math.random() * Math.min(ready, 1_000_000));
        const [p] = await api<Prompt[]>(`speaking/questions${qs({ part, ready: "true", limit: 1, offset })}`, { schema: c.prompt.array() });
        if (!p) throw new Error("A prompt could not be picked. Try again.");
        selection.push({ id: p.id });
      }
      const session = await start.mutateAsync({ skill: "speaking", selection });
      router.push(`/practice/${session.id}`);
    } catch (e) {
      setError(messageOf(e));
    }
  }
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button variant="primary" onClick={go} busy={start.isPending} disabled={!coverage.data || start.isPending}>
        <Shuffle aria-hidden className="size-4" /> Practise a full test
      </Button>
      <span className="text-xs text-ink-muted">One random prompt from each part</span>
      {error ? (
        <span role="alert" className="text-sm text-wrong">
          {error}
        </span>
      ) : null}
    </span>
  );
}
