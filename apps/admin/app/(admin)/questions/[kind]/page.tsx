"use client";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useState } from "react";
import { api, fmt, qs, useApi, useWrite } from "@/lib/api";
import { KindTabs } from "@/components/kind-tabs";
import { Button, Card, Check, Dialog, Empty, ErrorBox, Field, Input, Loading, Notice, PageHeader, Pager, Pill, Select, Status, Table, Textarea, td, th } from "@/components/ui";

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
type Edit = { id: number; kind: string; entity: string; op: string; changes: Record<string, unknown>; note: string | null; state: string; created: string; actor?: string };
type Detail = {
  kind: "prompt" | "section" | "vocabulary";
  record: Record<string, unknown>;
  blocks?: { id: string; kind: string | null; ready: boolean; instructions_and_items: string; items: { id: string; number: number; answer: string; explanation: string | null }[] }[];
  samples?: { id: string; author_type: string; score: number | null }[];
  usage: Record<string, number>;
  edits: Edit[];
};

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

const keysFor = (kind: string, id: string) => [["catalog-item", kind, id], ["catalog", kind], ["catalog-revision"], ["overview"]];

function Editor({ kind, id }: { kind: string; id: string }) {
  const d = useApi<Detail>(["catalog-item", kind, id], `/catalog/${kind}/${encodeURIComponent(id)}`);
  const edit = useWrite((b: Record<string, unknown>) => api("/catalog-edits", { method: "POST", json: b }), keysFor(kind, id));
  const discard = useWrite((eid: number) => api(`/catalog-edits/${eid}`, { method: "DELETE" }), keysFor(kind, id));
  const [withdrawing, setWithdrawing] = useState(false);
  if (d.isPending) return <Loading />;
  if (d.isError) return <ErrorBox error={d.error} />;
  const r = d.data.record;
  const s = (v: unknown) => (v === null || v === undefined ? "" : Array.isArray(v) ? v.join("\n") : String(v));
  const withdrawn = d.data.edits.some((e) => e.op === "withdraw" && e.state !== "discarded");
  function submitUpdate(kindName: string, entity: string, e: React.FormEvent<HTMLFormElement>, before: Record<string, unknown>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const changes: Record<string, unknown> = {};
    for (const [k, raw] of f.entries()) {
      const v = String(raw);
      if (k === "ready") continue;
      const list = ["questions", "themes", "topics"].includes(k);
      const value = list ? v.split("\n").map((x) => x.trim()).filter(Boolean) : v.trim() || null;
      if (JSON.stringify(value ?? null) !== JSON.stringify(list ? (before[k] ?? []) : (before[k] ?? null)) && !(list && !v && !before[k])) changes[k] = value;
    }
    if (f.has("ready-present")) {
      const ready = f.get("ready") === "on";
      if (ready !== before.ready) changes.ready = ready;
    }
    changes["ready-present"] = undefined;
    delete changes["ready-present"];
    edit.mutate({ op: "update", kind: kindName, entity, changes, note: f.get("note") || undefined });
  }
  return (
    <div className="flex flex-col gap-4">
      {withdrawn ? <Notice tone="warn">Withdrawn in the next published revision (or already). Discard the withdrawal below to restore it.</Notice> : null}
      <p className="text-xs text-ink-muted">
        Source: {s(r.source)} {r.source_publisher ? `(${s(r.source_publisher)})` : ""} · used in {d.data.usage.practices ?? d.data.usage.cards ?? 0} {d.data.kind === "vocabulary" ? "learner card(s)" : "practice(s)"}
      </p>
      {d.data.kind === "prompt" ? (
        <form className="grid gap-3" onSubmit={(e) => submitUpdate("prompt", id, e, r)}>
          <Field label="Question text">{(fid) => <Textarea id={fid} name="body" rows={6} defaultValue={s(r.body)} />}</Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Topic">{(fid) => <Input id={fid} name="topic" defaultValue={s(r.topic)} />}</Field>
            <Field label="Category">{(fid) => <Input id={fid} name="category" defaultValue={s(r.category)} />}</Field>
          </div>
          {r.skill === "speaking" ? (
            <>
              <Field label="Cue card instructions">{(fid) => <Textarea id={fid} name="cue" rows={3} defaultValue={s(r.cue)} />}</Field>
              <Field label="Follow-up questions (one per line)">{(fid) => <Textarea id={fid} name="questions" rows={4} defaultValue={s(r.questions)} />}</Field>
            </>
          ) : null}
          <Field label="Themes (one per line)">{(fid) => <Textarea id={fid} name="themes" rows={2} defaultValue={s(r.themes)} />}</Field>
          <input type="hidden" name="ready-present" value="1" />
          <Check name="ready" label="Ready for practice" defaultChecked={!!r.ready} />
          <Field label="Note (why)">{(fid) => <Input id={fid} name="note" maxLength={1000} />}</Field>
          <SaveRow busy={edit.isPending} done={edit.isSuccess} />
        </form>
      ) : d.data.kind === "vocabulary" ? (
        <form className="grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={(e) => submitUpdate("vocabulary", id, e, r)}>
          <p className="sm:col-span-2 text-lg font-bold">{s(r.word)}</p>
          <Field label="CEFR level">
            {(fid) => (
              <Select id={fid} name="level" defaultValue={s(r.level)}>
                <option value="">Not set</option>
                {areas.vocabulary.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Part of speech">{(fid) => <Input id={fid} name="part_of_speech" defaultValue={s(r.part_of_speech)} />}</Field>
          <Field label="Guide word">{(fid) => <Input id={fid} name="guideword" defaultValue={s(r.guideword)} />}</Field>
          <Field label="Topics (one per line)">{(fid) => <Textarea id={fid} name="topics" rows={2} defaultValue={s(r.topics)} />}</Field>
          <p className="sm:col-span-2 text-xs text-ink-muted">
            Lexical match: {s(r.status)}. Learners' review schedules are never changed by catalogue edits.
          </p>
          <div className="sm:col-span-2">
            <Field label="Note (why)">{(fid) => <Input id={fid} name="note" maxLength={1000} />}</Field>
          </div>
          <div className="sm:col-span-2">
            <SaveRow busy={edit.isPending} done={edit.isSuccess} />
          </div>
        </form>
      ) : (
        <>
          <form className="grid gap-3" onSubmit={(e) => submitUpdate("section", id, e, r)}>
            <Field label={r.area === "Listening" ? "Transcript" : "Passage"}>
              {(fid) => <Textarea id={fid} name={r.area === "Listening" ? "transcript" : "passage"} rows={6} defaultValue={s(r.area === "Listening" ? r.transcript : r.passage)} />}
            </Field>
            <SaveRow busy={edit.isPending} done={edit.isSuccess} label="Save passage edit" />
          </form>
          {d.data.blocks?.map((b) => (
            <Card key={b.id} title={`Questions ${b.items[0]?.number ?? ""}–${b.items.at(-1)?.number ?? ""} · ${b.kind ?? "type not recorded"}`}>
              <form className="mb-3 grid gap-3" onSubmit={(e) => submitUpdate("block", b.id, e, b as unknown as Record<string, unknown>)}>
                <Field label="Instructions and items, as printed">{(fid) => <Textarea id={fid} name="instructions_and_items" rows={4} defaultValue={b.instructions_and_items} />}</Field>
                <input type="hidden" name="ready-present" value="1" />
                <Check name="ready" label="Scored automatically (only when the key is verified)" defaultChecked={b.ready} />
                <SaveRow busy={edit.isPending} done={false} label="Save group edit" />
              </form>
              <Table caption="Answer key" className="shadow-none">
                <thead>
                  <tr>
                    <th className={th}>No.</th>
                    <th className={th}>Accepted answer(s)</th>
                    <th className={th}>Explanation</th>
                    <th className={th}>
                      <span className="sr-only">Save</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {b.items.map((it) => (
                    <tr key={it.id}>
                      <td className={`${td} tabular-nums`}>{it.number}</td>
                      <td className={td} colSpan={3}>
                        <form className="grid grid-cols-1 gap-2 sm:grid-cols-[12rem_minmax(0,1fr)_auto]" onSubmit={(e) => submitUpdate("item", it.id, e, it as unknown as Record<string, unknown>)}>
                          <Input aria-label={`Answer ${it.number}`} name="answer" defaultValue={it.answer} />
                          <Input aria-label={`Explanation ${it.number}`} name="explanation" defaultValue={it.explanation ?? ""} />
                          <Button type="submit">Save</Button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          ))}
        </>
      )}
      <ErrorBox error={edit.error ?? discard.error} />
      <Card title="Edits on record">
        {d.data.edits.length ? (
          <ul className="divide-y divide-rule text-sm">
            {d.data.edits.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <strong>{e.op}</strong> {e.kind} {e.kind !== d.data.kind ? <code className="text-xs">{e.entity}</code> : null} · {Object.keys(e.changes).join(", ") || e.note}
                  <span className="block text-xs text-ink-muted">
                    {e.actor ?? ""} {fmt.time(e.created)}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <Status value={e.state} />
                  {e.state !== "discarded" ? (
                    <Button busy={discard.isPending && discard.variables === e.id} onClick={() => discard.mutate(e.id)}>
                      {e.op === "withdraw" ? "Restore" : "Discard"}
                    </Button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">No edits. The text above is as acquired.</p>
        )}
      </Card>
      {d.data.kind !== "prompt" || !withdrawn ? (
        withdrawing ? (
          <form
            className="flex flex-col gap-2 rounded-lg border border-wrong/40 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              edit.mutate({ op: "withdraw", kind: d.data.kind, entity: id, note: new FormData(e.currentTarget).get("note") }, { onSuccess: () => setWithdrawing(false) });
            }}
          >
            <Field label="Why withdraw it?" hint="Learners stop seeing it from the next revision. Past practices and saved bookmarks stay.">
              {(fid, by) => <Input id={fid} name="note" required minLength={3} aria-describedby={by} />}
            </Field>
            <div className="flex gap-2">
              <Button onClick={() => setWithdrawing(false)}>Cancel</Button>
              <Button type="submit" variant="danger" busy={edit.isPending}>Withdraw</Button>
            </div>
          </form>
        ) : !withdrawn ? (
          <div>
            <Button variant="danger" onClick={() => setWithdrawing(true)}>Withdraw from learners…</Button>
          </div>
        ) : null
      ) : null}
    </div>
  );
}

function SaveRow({ busy, done, label = "Save edit" }: { busy: boolean; done: boolean; label?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" variant="primary" busy={busy}>
        {label}
      </Button>
      {done ? (
        <span role="status" className="text-sm text-correct">
          Edit recorded. <Link className="underline" href="/questions/revision">Publish a revision</Link> to show it to learners.
        </span>
      ) : null}
    </div>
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
