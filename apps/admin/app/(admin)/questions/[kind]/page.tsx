"use client";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useState } from "react";
import { api, qs, useApi, useWrite } from "@/lib/api";
import { Editor } from "@/components/catalog-editor";
import { KindTabs } from "@/components/kind-tabs";
import { Button, Dialog, Empty, ErrorBox, Field, Input, Loading, Notice, PageHeader, Pager, Pill, Select, Status, Table, Textarea, td, th } from "@/components/ui";

const kinds = [
  ["writing", "Writing"],
  ["speaking", "Speaking"],
  ["reading", "Reading"],
  ["listening", "Listening"],
  ["vocabulary", "Vocabulary"],
] as const;
const areas: Record<string, string[]> = {
  writing: ["Academic Writing Task 1", "Academic Writing Task 2", "General Training Writing Task 1", "General Training Writing Task 2"],
  speaking: ["Speaking Part 1", "Speaking Part 2", "Speaking Part 3"],
  vocabulary: ["A1", "A2", "B1", "B2", "C1", "C2"],
};
type Row = Record<string, unknown> & { id: string; pending: number; withdrawn: boolean; excerpt?: string };
type List = { items: Row[]; total: number; created: { edit: number; id: string; area: string; excerpt: string }[] };

const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, t.lastIndexOf(" ", n) > n * 0.6 ? t.lastIndexOf(" ", n) : n)}…` : t);

export default function QuestionsPage() {
  const { kind } = useParams<{ kind: string }>();
  const [q, setQ] = useState("");
  const [area, setArea] = useState("");
  const [offset, setOffset] = useState(0);
  // ?item= opens one record directly, for links from exam approvals.
  const [open, setOpen] = useState<string | null>(useSearchParams().get("item"));
  const [creating, setCreating] = useState(false);
  const list = useApi<List>(["catalog", kind, q, area, offset], `/catalog/${kind}${qs({ q, area, offset, limit: 50 })}`);
  const name = kinds.find(([k]) => k === kind)?.[1] ?? kind;
  return (
    <>
      <PageHeader
        title="Question bank"
        lede="Edits never change the acquired records. They are collected and published together as a new catalogue version; practices already started keep the version they began with."
        actions={kind === "writing" || kind === "speaking" ? <Button variant="primary" onClick={() => setCreating(true)}>New {name.toLowerCase()} question</Button> : undefined}
      />
      <KindTabs active={kind} />
      <form onSubmit={(e) => e.preventDefault()} className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_16rem]">
        <Field label={`Search ${name.toLowerCase()}`}>
          {(id) => (
            <Input
              id={id}
              type="search"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setOffset(0);
              }}
              placeholder={kind === "vocabulary" ? "Word" : "Text, topic or identifier"}
            />
          )}
        </Field>
        {areas[kind] ? (
          <Field label={kind === "vocabulary" ? "CEFR level" : "Task"}>
            {(id) => (
              <Select id={id} value={area} onChange={(e) => { setArea(e.target.value); setOffset(0); }}>
                <option value="">All</option>
                {areas[kind].map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}
      </form>
      {list.data?.created.length ? (
        <Notice>
          New question(s) waiting for the next revision: {list.data.created.map((c) => c.excerpt.slice(0, 50)).join(" · ")}. <Link className="underline" href="/questions/revision">Review and publish</Link>
        </Notice>
      ) : null}
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorBox error={list.error} retry={() => list.refetch()} />
      ) : !list.data.items.length ? (
        <Empty title="Nothing matches">Try other words.</Empty>
      ) : (
        <>
          <Table caption={`${name} items`} className="mt-3">
            <thead>
              <tr>
                <th className={th}>{kind === "vocabulary" ? "Word" : "Item"}</th>
                <th className={th}>{kind === "vocabulary" ? "Level / part of speech" : "Task"}</th>
                <th className={th}>{kind === "reading" || kind === "listening" ? "Questions" : kind === "vocabulary" ? "Match" : "Ready"}</th>
                <th className={th}>State</th>
              </tr>
            </thead>
            <tbody>
              {list.data.items.map((r) => (
                <tr key={r.id} className="hover:bg-surface-hover">
                  <td className={td}>
                    <button type="button" onClick={() => setOpen(r.id)} className="min-h-6 cursor-pointer text-left font-semibold text-primary-ink hover:underline pointer-coarse:min-h-11">
                      {kind === "vocabulary" ? String(r.word) : clip(String(r.excerpt || r.id), 140)}
                    </button>
                    <span className="block font-mono text-xs text-ink-muted" title={r.id}>{r.id.length > 24 ? r.id.slice(0, 12) : r.id}</span>
                  </td>
                  <td className={td}>{kind === "vocabulary" ? `${r.level ?? "—"} · ${r.part_of_speech ?? "—"}` : String(r.area ?? "")}</td>
                  <td className={td}>
                    {kind === "reading" || kind === "listening"
                      ? `${r.items} in ${r.blocks} groups (${r.ready_blocks} scoreable)`
                      : kind === "vocabulary"
                        ? <Status value={String(r.status)} />
                        : r.ready ? "Ready" : <Pill tone="warn">Not ready</Pill>}
                  </td>
                  <td className={td}>
                    <span className="flex flex-wrap gap-1">
                      {r.withdrawn ? <Pill tone="bad">Withdrawn</Pill> : <Pill tone="good">Published</Pill>}
                      {r.pending ? <Pill tone="warn">{r.pending} pending edit(s)</Pill> : null}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pager total={list.data.total} limit={50} offset={offset} onChange={setOffset} />
        </>
      )}
      <Dialog open={!!open} onClose={() => setOpen(null)} title="Edit item" wide>
        {open ? <Editor kind={kind} id={open} /> : null}
      </Dialog>
      <Dialog open={creating} onClose={() => setCreating(false)} title={`New ${name.toLowerCase()} question`} wide>
        {creating ? <Create kind={kind} done={() => setCreating(false)} /> : null}
      </Dialog>
    </>
  );
}

function Create({ kind, done }: { kind: string; done: () => void }) {
  const create = useWrite((b: Record<string, unknown>) => api("/catalog-edits", { method: "POST", json: b }), [["catalog", kind], ["catalog-revision"]]);
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const lines = (k: string) => String(f.get(k) ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
        create.mutate(
          {
            op: "create",
            kind: "prompt",
            note: f.get("note") || undefined,
            changes: {
              skill: kind,
              area: f.get("area"),
              body: f.get("body"),
              topic: f.get("topic") || null,
              reference: f.get("reference") || null,
              ...(kind === "speaking" ? { cue: f.get("cue") || null, questions: lines("questions").length ? lines("questions") : null } : {}),
            },
          },
          { onSuccess: done },
        );
      }}
    >
      <Field label="Task">
        {(fid) => (
          <Select id={fid} name="area" required>
            {areas[kind].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Question text">{(fid) => <Textarea id={fid} name="body" rows={6} required />}</Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Topic">{(fid) => <Input id={fid} name="topic" />}</Field>
        <Field label="Source reference" hint="Where it comes from, e.g. 'Owner, from class notes'.">{(fid, by) => <Input id={fid} name="reference" aria-describedby={by} />}</Field>
      </div>
      {kind === "speaking" ? (
        <>
          <Field label="Cue card instructions (Part 2)">{(fid) => <Textarea id={fid} name="cue" rows={3} />}</Field>
          <Field label="Questions (one per line)">{(fid) => <Textarea id={fid} name="questions" rows={4} />}</Field>
        </>
      ) : (
        <Notice>Task 1 charts: upload the image through the Import Centre; linking a new visual to a question is not available yet.</Notice>
      )}
      <Field label="Note">{(fid) => <Input id={fid} name="note" />}</Field>
      <ErrorBox error={create.error} />
      <div className="flex justify-end gap-2">
        <Button onClick={done}>Cancel</Button>
        <Button type="submit" variant="primary" busy={create.isPending}>Add to next revision</Button>
      </div>
    </form>
  );
}
