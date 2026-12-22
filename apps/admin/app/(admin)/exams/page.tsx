"use client";
import Link from "next/link";
import { useState } from "react";
import { Button, Card, Check, cx, Dialog, Empty, ErrorBox, Field, Input, Loading, Notice, PageHeader, Pager, Pill, Select, Status, Table, Textarea, td, th } from "@/components/ui";
import { api, fmt, qs, useApi, useWrite } from "@/lib/api";

const KINDS = [
  ["reading_paper", "Complete Reading papers"],
  ["listening_paper", "Complete Listening tests"],
  ["writing_task", "Writing tasks"],
  ["speaking_scenario", "Speaking scenarios"],
  ["reading_section", "Reading passages, for mixed papers"],
  ["listening_part", "Listening parts, for mixed tests"],
] as const;
type Kind = (typeof KINDS)[number][0];
const EXAM: Record<string, string> = { full: "Full Academic mock", listening: "Listening", reading: "Reading", writing: "Writing", speaking: "Speaking", combination: "Combination", question_type: "One question type", adaptive: "Chosen from results" };

type Mode = { kind: string; tier: "exam" | "practice"; available: boolean; reason: string | null; minutes: number | null };
type Readiness = {
  version: string;
  modes: Mode[];
  counts: { kind: Kind; total: number; ready: number; approved: number; synthetic: number; issues: { text: string; n: number }[] }[];
  stale: { id: string; kind: Kind; entity: string; created: string }[];
};
type Candidate = { kind: Kind; entity: string; title: string; detail: string; digest: string; issues: string[]; certified: { id: string; basis: string } | null; seconds: number | null; review: { bank: string; id: string }[] };
type Checks = { id: string; text: string }[];
type Activity = {
  totals: { kind: string; tier: string; n: number; completed: number; open: number }[];
  recent: { id: string; learner: string; kind: string; tier: string; status: string; created: string; finished: string | null; assess: boolean; sections: { skill: string; status: string }[] }[];
  failures: { kind: string; reasons: { text: string }[]; n: number; last: string }[];
  jobs: { skill: string; status: string; n: number }[];
};
const refresh = [["exams"]];

export default function ExamsPage() {
  const ready = useApi<Readiness>(["exams", "readiness"], "/exams/readiness");
  return (
    <>
      <PageHeader title="Exams" lede="What learners can take now, and which material is approved for test conditions. Approval covers one exact revision: if the text, key or recording changes, it has to be reviewed again." />
      {ready.isPending ? (
        <Loading />
      ) : ready.isError ? (
        <ErrorBox error={ready.error} retry={() => ready.refetch()} />
      ) : (
        <>
          <Modes modes={ready.data.modes} />
          <Counts data={ready.data} />
        </>
      )}
      <Candidates />
      <ActivityPart />
    </>
  );
}

function Modes({ modes }: { modes: Mode[] }) {
  const kinds = [...new Set(modes.map((m) => m.kind))];
  const cell = (m: Mode | undefined) =>
    !m ? <span className="text-ink-muted">Practice only</span> : (
      <>
        <Pill tone={m.available ? "good" : "warn"} dot>{m.available ? "Available" : "Not available"}</Pill>
        {m.reason ? <span className="mt-1 block max-w-md text-xs text-ink-muted">{m.reason}</span> : null}
      </>
    );
  return (
    <section aria-labelledby="modes-h">
      <h2 id="modes-h" className="mb-3 text-lg font-bold">What learners can take</h2>
      <Table caption="Exam modes and availability">
        <thead>
          <tr>
            <th className={th}>Exam</th>
            <th className={th}>Test conditions, with band estimates</th>
            <th className={th}>Practice, without bands</th>
          </tr>
        </thead>
        <tbody>
          {kinds.map((k) => (
            <tr key={k}>
              <td className={cx(td, "font-semibold")}>{EXAM[k] ?? k}</td>
              <td className={td}>{cell(modes.find((m) => m.kind === k && m.tier === "exam"))}</td>
              <td className={td}>{cell(modes.find((m) => m.kind === k && m.tier === "practice"))}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </section>
  );
}

function Counts({ data }: { data: Readiness }) {
  return (
    <section aria-labelledby="counts-h" className="mt-6">
      <h2 id="counts-h" className="mb-3 text-lg font-bold">Material</h2>
      <Table caption="Approved and usable material by kind">
        <thead>
          <tr>
            <th className={th}>Kind</th>
            <th className={th}>In the catalogue</th>
            <th className={th}>Structure complete</th>
            <th className={th}>Approved</th>
            <th className={th}>Why the others are not usable</th>
          </tr>
        </thead>
        <tbody>
          {data.counts.map((c) => (
            <tr key={c.kind}>
              <td className={cx(td, "font-semibold")}>{KINDS.find(([k]) => k === c.kind)?.[1]}</td>
              <td className={cx(td, "tabular-nums")}>{fmt.n(c.total)}</td>
              <td className={cx(td, "tabular-nums")}>{fmt.n(c.ready)}</td>
              <td className={cx(td, "tabular-nums")}>
                {fmt.n(c.approved)}
                {c.synthetic ? <span className="block text-xs text-ink-muted">and {c.synthetic} synthetic, for testing</span> : null}
              </td>
              <td className={cx(td, "text-xs")}>
                {c.issues.slice(0, 4).map((i) => (
                  <span key={i.text} className="block">{i.text}: {fmt.n(i.n)}</span>
                ))}
                {!c.issues.length ? <span className="text-ink-muted">{c.total ? "No problems found" : "Nothing of this kind yet"}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      <p className="mt-2 text-xs text-ink-muted">Catalogue version <span className="font-mono" title={data.version}>{data.version.slice(0, 12)}</span>. "Structure complete" is an automatic check. It does not mean that anyone compared the content with its source.</p>
      {data.stale.length ? (
        <div className="mt-3">
          <Notice tone="warn">
            {data.stale.length === 1 ? "1 approval no longer applies" : `${data.stale.length} approvals no longer apply`} because the material changed or left the catalogue: {data.stale.slice(0, 5).map((s) => s.entity.slice(0, 24)).join(", ")}. Review the current revision to approve it again.
          </Notice>
        </div>
      ) : null}
    </section>
  );
}

function Candidates() {
  const [kind, setKind] = useState<Kind>("reading_paper");
  const [state, setState] = useState("open");
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<Candidate | null>(null);
  const [revoke, setRevoke] = useState<Candidate | null>(null);
  const [scenario, setScenario] = useState(false);
  const list = useApi<{ total: number; checks: Checks; items: Candidate[] }>(["exams", "candidates", kind, state, q, offset], `/exams/candidates/${kind}${qs({ state, q, offset, limit: 25 })}`);
  const pick = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setOffset(0);
  };
  return (
    <section aria-labelledby="review-h" className="mt-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="review-h" className="text-lg font-bold">Review and approve</h2>
        {kind === "speaking_scenario" ? <Button variant="primary" onClick={() => setScenario(true)}>New scenario</Button> : null}
      </div>
      <form onSubmit={(e) => e.preventDefault()} className="mb-3 grid gap-3 sm:grid-cols-3">
        <Field label="Kind">{(id) => <Select id={id} value={kind} onChange={(e) => pick(setKind)(e.target.value as Kind)}>{KINDS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Select>}</Field>
        <Field label="Show">
          {(id) => (
            <Select id={id} value={state} onChange={(e) => pick(setState)(e.target.value)}>
              <option value="open">Waiting for review</option>
              <option value="approved">Approved</option>
              <option value="blocked">Not usable yet</option>
              <option value="all">All</option>
            </Select>
          )}
        </Field>
        <Field label="Search">{(id) => <Input id={id} type="search" value={q} onChange={(e) => pick(setQ)(e.target.value)} placeholder="Source, theme or identifier" />}</Field>
      </form>
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorBox error={list.error} retry={() => list.refetch()} />
      ) : !list.data.items.length ? (
        <Empty title="Nothing here">{state === "open" ? "No complete material of this kind is waiting for review." : "Try another filter."}</Empty>
      ) : (
        <>
          <Table caption="Material to review">
            <thead>
              <tr>
                <th className={th}>Material</th>
                <th className={th}>State</th>
                <th className={th}>Content</th>
                <th className={th}><span className="sr-only">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {list.data.items.map((c) => (
                <tr key={c.entity}>
                  <td className={td}>
                    <span className="font-semibold">{c.title}</span>
                    <span className="block text-xs text-ink-muted">{c.detail}{c.seconds ? ` · ${fmt.duration(c.seconds)}` : ""}</span>
                    <span className="block font-mono text-xs text-ink-muted" title={c.entity}>{c.entity.slice(0, 24)}</span>
                  </td>
                  <td className={td}>
                    {c.issues.length ? <Pill tone="bad">Not usable</Pill> : c.certified ? <Pill tone={c.certified.basis === "synthetic" ? "info" : "good"} dot>{c.certified.basis === "synthetic" ? "Synthetic approval" : "Approved"}</Pill> : <Pill tone="warn">Not reviewed</Pill>}
                    {c.issues.map((i) => <span key={i} className="mt-1 block text-xs text-ink-muted">{i}</span>)}
                  </td>
                  <td className={cx(td, "text-xs")}>
                    {c.review.map((r, i) => (
                      <Link key={r.id} href={`/questions/${r.bank}?item=${encodeURIComponent(r.id)}`} target="_blank" className="block py-0.5 text-primary-ink underline">
                        {c.review.length > 1 ? `Open part ${i + 1}` : "Open"}<span className="sr-only"> of {c.title} in a new tab</span>
                      </Link>
                    ))}
                  </td>
                  <td className={cx(td, "text-right")}>
                    {c.certified ? <Button variant="danger" onClick={() => setRevoke(c)} aria-label={`Withdraw approval: ${c.title}`}>Withdraw</Button> : !c.issues.length ? <Button onClick={() => setOpen(c)} aria-label={`Review ${c.title}`}>Review</Button> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pager total={list.data.total} limit={25} offset={offset} onChange={setOffset} />
        </>
      )}
      {open && list.data ? <Approve c={open} checks={list.data.checks} close={() => setOpen(null)} /> : null}
      {revoke ? <Revoke c={revoke} close={() => setRevoke(null)} /> : null}
      {scenario ? <NewScenario checks={list.data?.checks ?? []} close={() => setScenario(false)} /> : null}
    </section>
  );
}

function useApproval(close: () => void) {
  const write = useWrite((json: Record<string, unknown>) => api("/exams/approvals", { method: "POST", json }), refresh);
  return { write, send: (json: Record<string, unknown>) => write.mutate(json, { onSuccess: close }) };
}
/** The reviewer's statements. All of them are needed; the note says what was actually compared. */
function Statement({ checks, done, setDone, note, setNote }: { checks: Checks; done: string[]; setDone: (d: string[]) => void; note: string; setNote: (n: string) => void }) {
  return (
    <>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-semibold">You confirm that</legend>
        {checks.map((c) => <Check key={c.id} label={c.text} checked={done.includes(c.id)} onChange={(e) => setDone(e.target.checked ? [...done, c.id] : done.filter((x) => x !== c.id))} />)}
      </fieldset>
      <Field label="What you compared it with">{(id) => <Textarea id={id} rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
    </>
  );
}
function Approve({ c, checks, close }: { c: Candidate; checks: Checks; close: () => void }) {
  const [done, setDone] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [from, setFrom] = useState("0");
  const [to, setTo] = useState(String(Math.floor(c.seconds ?? 0)));
  const { write, send } = useApproval(close);
  const part = c.kind === "listening_part";
  const ok = checks.every((x) => done.includes(x.id)) && note.trim().length >= 3 && (!part || Number(to) - Number(from) >= 60);
  return (
    <Dialog open onClose={close} title={`Approve ${c.title}`} wide footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" disabled={!ok} busy={write.isPending} onClick={() => send({ kind: c.kind, entity: c.entity, digest: c.digest, checks: done, note, ...(part ? { bounds: { startMs: Math.round(Number(from) * 1000), endMs: Math.round(Number(to) * 1000) } } : {}) })}>Approve for exams</Button></>}>
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-ink-muted">{c.detail}. Learners can then get it under test conditions.</p>
        {part ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts at (seconds)">{(id) => <Input id={id} type="number" min={0} step="0.1" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
            <Field label="Ends at (seconds)">{(id) => <Input id={id} type="number" min={60} step="0.1" value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
          </div>
        ) : null}
        <Statement checks={checks} done={done} setDone={setDone} note={note} setNote={setNote} />
        <ErrorBox error={write.error} />
      </div>
    </Dialog>
  );
}
function Revoke({ c, close }: { c: Candidate; close: () => void }) {
  const [reason, setReason] = useState("");
  const write = useWrite((json: { reason: string }) => api(`/exams/approvals/${c.certified?.id}/revoke`, { method: "POST", json }), refresh);
  return (
    <Dialog open onClose={close} title={`Withdraw approval: ${c.title}`} footer={<><Button onClick={close}>Keep it</Button><Button variant="danger" disabled={reason.trim().length < 3} busy={write.isPending} onClick={() => write.mutate({ reason }, { onSuccess: close })}>Withdraw approval</Button></>}>
      <div className="flex flex-col gap-4 text-sm">
        <p>New exams will not use it. Exams already set up or taken keep it, with their answers and results.</p>
        <Field label="Reason">{(id) => <Textarea id={id} rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        <ErrorBox error={write.error} />
      </div>
    </Dialog>
  );
}

type Prompt = { id: string; topic: string | null; excerpt: string };
function NewScenario({ checks, close }: { checks: Checks; close: () => void }) {
  const [topic, setTopic] = useState("");
  const [q, setQ] = useState("");
  const [members, setMembers] = useState<(string | null)[]>([null, null, null]);
  const [done, setDone] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const { write, send } = useApproval(close);
  const ok = members.every(Boolean) && topic.trim() && checks.every((x) => done.includes(x.id)) && note.trim().length >= 3;
  return (
    <Dialog open onClose={close} title="New Speaking scenario" wide footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" disabled={!ok} busy={write.isPending} onClick={() => send({ kind: "speaking_scenario", members, topic, checks: done, note })}>Approve for exams</Button></>}>
      <div className="flex flex-col gap-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Topic">{(id) => <Input id={id} value={topic} maxLength={200} onChange={(e) => setTopic(e.target.value)} />}</Field>
          <Field label="Find questions">{(id) => <Input id={id} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Words in the question" />}</Field>
        </div>
        {[1, 2, 3].map((part) => <Choice key={part} part={part} q={q} value={members[part - 1]} pick={(id) => setMembers(members.map((m, i) => (i === part - 1 ? id : m)))} />)}
        <Statement checks={checks} done={done} setDone={setDone} note={note} setNote={setNote} />
        <ErrorBox error={write.error} />
      </div>
    </Dialog>
  );
}
function Choice({ part, q, value, pick }: { part: number; q: string; value: string | null; pick: (id: string) => void }) {
  const list = useApi<{ items: Prompt[] }>(["exams", "speaking", part, q], `/catalog/speaking${qs({ area: `Speaking Part ${part}`, q, limit: 8 })}`);
  const [kept, keep] = useState<Prompt | null>(null);
  const items = [...(kept && !list.data?.items.some((i) => i.id === kept.id) ? [kept] : []), ...(list.data?.items ?? [])];
  return (
    <fieldset className="rounded-lg border border-rule p-3">
      <legend className="px-1 font-semibold">Part {part}</legend>
      {list.isPending && !items.length ? <Loading /> : !items.length ? <p className="text-ink-muted">Nothing matches.</p> : null}
      {items.map((p) => (
        <label key={p.id} className="flex min-h-9 cursor-pointer items-start gap-2 py-1">
          <input type="radio" name={`part-${part}`} className="mt-1 size-4 shrink-0 accent-[var(--primary)]" checked={value === p.id} onChange={() => { keep(p); pick(p.id); }} />
          <span className="line-clamp-2">{p.topic ? <strong>{p.topic}: </strong> : null}{p.excerpt}</span>
        </label>
      ))}
    </fieldset>
  );
}

function ActivityPart() {
  const a = useApi<Activity>(["exams", "activity"], "/exams/activity", { refetchInterval: 30_000 });
  if (a.isPending) return <Loading />;
  if (a.isError) return <div className="mt-6"><ErrorBox error={a.error} retry={() => a.refetch()} /></div>;
  const { recent, failures, jobs, totals } = a.data;
  return (
    <>
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <Card title="AI estimates for exam answers">
          {jobs.length ? (
            <ul className="flex flex-col gap-2 text-sm">
              {jobs.map((j) => <li key={`${j.skill}-${j.status}`} className="flex items-center justify-between gap-2"><span className="capitalize">{j.skill}</span><span className="flex items-center gap-2"><Status value={j.status} /><span className="tabular-nums">{j.n}</span></span></li>)}
            </ul>
          ) : <p className="text-sm text-ink-muted">No exam answers have been sent for an estimate.</p>}
          <p className="mt-3 text-xs text-ink-muted">Individual jobs are under <Link href="/ai" className="underline">AI assessments</Link>.</p>
        </Card>
        <Card title="Exams that could not be set up (30 days)">
          {failures.length ? (
            <ul className="flex flex-col gap-3 text-sm">
              {failures.map((f) => <li key={`${f.kind}-${f.last}`}><span className="font-semibold">{EXAM[f.kind] ?? f.kind}</span> <span className="text-ink-muted">{f.n === 1 ? "once" : `${f.n} times`}, last {fmt.ago(f.last)}</span><span className="block text-xs text-ink-muted">{f.reasons.map((r) => r.text).join(" ")}</span></li>)}
            </ul>
          ) : <p className="text-sm text-ink-muted">None.</p>}
        </Card>
      </div>
      <section aria-labelledby="attempts-h" className="mt-6">
        <h2 id="attempts-h" className="text-lg font-bold">Recent attempts</h2>
        <p className="mb-3 text-sm text-ink-muted">
          {totals.length ? `${fmt.n(totals.reduce((n, t) => n + t.n, 0))} in total, ${fmt.n(totals.reduce((n, t) => n + t.completed, 0))} finished. ` : ""}Answers, recordings and results are not shown here.
        </p>
        {recent.length ? (
          <Table caption="Recent exam attempts">
            <thead>
              <tr>
                <th className={th}>Exam</th>
                <th className={th}>Learner</th>
                <th className={th}>Status</th>
                <th className={th}>Sections</th>
                <th className={th}>Set up</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((e) => (
                <tr key={e.id}>
                  <td className={td}><span className="font-semibold">{EXAM[e.kind] ?? e.kind}</span><span className="block text-xs text-ink-muted">{e.tier === "exam" ? "Test conditions" : "Practice"}</span></td>
                  <td className={td}>{e.learner}</td>
                  <td className={td}><Status value={e.status} /></td>
                  <td className={cx(td, "text-xs")}>{e.sections?.map((s) => <span key={s.skill} className="block"><span className="capitalize">{s.skill}</span>: {s.status.replaceAll("_", " ")}</span>)}</td>
                  <td className={td}>{fmt.time(e.created)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <Empty title="No exams yet" />}
      </section>
    </>
  );
}
