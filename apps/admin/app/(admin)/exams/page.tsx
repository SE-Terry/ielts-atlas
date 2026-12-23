"use client";
import Link from "next/link";
import { Fragment, useState } from "react";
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
  counts: { kind: Kind; total: number; approved: number; synthetic: number; proposed: number; practice: number; withheld: number; issues: { text: string; n: number }[] }[];
  stale: { id: string; kind: Kind; entity: string; created: string }[];
};
type Evidence = { edition: string; verified: string; manifest: string; limitations: string[]; recommended: boolean; checks: { id: string; text: string; method: string | null; detail: string | null }[] };
type Candidate = {
  kind: Kind; entity: string; title: string; detail: string; digest: string; issues: string[]; certified: { id: string; basis: string } | null; seconds: number | null; review: { bank: string; id: string }[];
  version: string; module: string; complete: boolean; evidence: Evidence | null; outdated: boolean; missing: string[];
};
type Proposal = {
  version: string; manifests: string[]; items: Candidate[]; changed: number;
  opens: { kind: string; now: boolean; after: boolean; reason: string | null }[];
  combine: { now: string[]; after: string[] };
};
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
      <ProposalPart />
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
      <Table caption="Exam material by kind and approval">
        <thead>
          <tr>
            <th className={th}>Kind</th>
            <th className={th}>Published</th>
            <th className={th}>Approved for exams</th>
            <th className={th}>Proposed, waiting for you</th>
            <th className={th}>Practice only</th>
            <th className={th}>Withheld</th>
            <th className={th}>Why withheld</th>
          </tr>
        </thead>
        <tbody>
          {data.counts.map((c) => (
            <tr key={c.kind}>
              <td className={cx(td, "font-semibold")}>{KINDS.find(([k]) => k === c.kind)?.[1]}</td>
              <td className={cx(td, "tabular-nums")}>{fmt.n(c.total)}</td>
              <td className={cx(td, "tabular-nums")}>
                {fmt.n(c.approved)}
                {c.synthetic ? <span className="block text-xs text-ink-muted">and {c.synthetic} synthetic, for testing</span> : null}
              </td>
              <td className={cx(td, "tabular-nums")}>{fmt.n(c.proposed)}</td>
              <td className={cx(td, "tabular-nums")}>{fmt.n(c.practice)}</td>
              <td className={cx(td, "tabular-nums")}>{fmt.n(c.withheld)}</td>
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
      <p className="mt-2 text-xs text-ink-muted">Catalogue version <span className="font-mono" title={data.version}>{data.version.slice(0, 12)}</span>. "Practice only" is published for learners but is not put forward for test conditions. "Withheld" failed an automatic check. Material without a verified key or source is not published and not counted here.</p>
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
      <form onSubmit={(e) => e.preventDefault()} className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Kind">{(id) => <Select id={id} value={kind} onChange={(e) => pick(setKind)(e.target.value as Kind)}>{KINDS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Select>}</Field>
        <Field label="Show">
          {(id) => (
            <Select id={id} value={state} onChange={(e) => pick(setState)(e.target.value)}>
              <option value="open">Not approved, all</option>
              <option value="verified">Verified, waiting for your decision</option>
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
                    <span className="block text-xs text-ink-muted">{c.module === "Shared" ? "Academic and General Training" : "Academic"} · {c.complete ? "Complete" : "One part, not a whole paper"}</span>
                    <span className="block font-mono text-xs text-ink-muted" title={c.entity}>{c.entity.slice(0, 24)} · <span title={`Revision ${c.digest} in catalogue ${c.version}`}>rev. {c.digest.slice(0, 8)}</span></span>
                    <Record c={c} />
                  </td>
                  <td className={td}>
                    {c.issues.length ? <Pill tone="bad">Not usable</Pill> : c.certified ? <Pill tone={c.certified.basis === "synthetic" ? "info" : "good"} dot>{c.certified.basis === "synthetic" ? "Synthetic approval" : "Approved"}</Pill> : c.evidence && !c.missing.length ? <Pill tone="info" dot>Verified, not approved</Pill> : <Pill tone="warn">{c.outdated ? "Changed since it was verified" : "Not reviewed"}</Pill>}
                    {c.issues.map((i) => <span key={i} className="mt-1 block text-xs text-ink-muted">{i}</span>)}
                  </td>
                  <td className={cx(td, "text-xs")}>
                    {c.review.map((r, i) => (
                      <Link key={r.id} href={`/questions/${r.bank}?item=${encodeURIComponent(r.id)}`} target="_blank" className="block py-0.5 text-primary-ink underline pointer-coarse:py-3">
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

/** What was verified, how, and what is still open. Verification is not approval. */
function Record({ c, open }: { c: Candidate; open?: boolean }) {
  if (!c.evidence) return null;
  return (
    <details className="mt-1 text-xs" open={open}>
      <summary className="tap cursor-pointer text-primary-ink underline">Verification record<span className="sr-only"> of {c.title}</span></summary>
      <dl className="mt-1 grid max-w-2xl gap-1.5 text-ink-muted">
        <div><dt className="font-semibold text-ink">Edition and source</dt><dd>{c.evidence.edition}</dd></div>
        {c.evidence.checks.map((x) => (
          <div key={x.id}>
            <dt className="font-semibold text-ink">{x.text}</dt>
            <dd>{x.method ? `${x.method}. ${x.detail ?? ""}` : "Not recorded."}</dd>
          </div>
        ))}
        {c.evidence.limitations.length ? <div><dt className="font-semibold text-ink">Limitations</dt><dd>{c.evidence.limitations.join(" ")}</dd></div> : null}
      </dl>
    </details>
  );
}

/** The recommended set as one decision. Nothing is approved until the owner confirms the exact list. */
function ProposalPart() {
  const p = useApi<Proposal>(["exams", "proposal"], "/exams/proposal");
  const [off, setOff] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  if (p.isPending) return <div className="mt-6"><Loading /></div>;
  if (p.isError) return <div className="mt-6"><ErrorBox error={p.error} retry={() => p.refetch()} /></div>;
  const { items, opens, combine, changed } = p.data;
  const key = (c: Candidate) => `${c.kind}:${c.entity}`;
  const chosen = items.filter((c) => !off.includes(key(c)));
  const kinds = KINDS.filter(([k]) => items.some((c) => c.kind === k));
  return (
    <section aria-labelledby="proposal-h" className="mt-6">
      <h2 id="proposal-h" className="text-lg font-bold">Recommended for approval</h2>
      <p className="mb-3 max-w-3xl text-sm text-ink-muted">These exact revisions were compared with their sources and are ready for your decision. The record of each comparison is below. Verified material stays closed to exams until you approve it.</p>
      {done !== null ? <div className="mb-3"><Notice>{done} {done === 1 ? "revision" : "revisions"} approved for exams.</Notice></div> : null}
      {changed ? <div className="mb-3"><Notice tone="warn">{changed} verified {changed === 1 ? "revision has" : "revisions have"} changed since, and cannot be approved from here.</Notice></div> : null}
      {!items.length ? <Empty title="Nothing is waiting for a decision" /> : (
        <>
          {kinds.map(([kind, name]) => {
            const list = items.filter((c) => c.kind === kind);
            const on = list.filter((c) => !off.includes(key(c))).length;
            return (
              <details key={kind} className="mb-2 rounded-lg border border-rule bg-surface-raised p-3">
                <summary className="tap w-full cursor-pointer font-semibold">{name}: {on} of {list.length} selected</summary>
                <ul className="mt-2 divide-y divide-rule">
                  {list.map((c) => (
                    <li key={c.entity} className="py-2 text-sm">
                      <Check label={`${c.title} (${c.evidence?.edition ?? c.detail})`} checked={!off.includes(key(c))} onChange={(e) => setOff(e.target.checked ? off.filter((x) => x !== key(c)) : [...off, key(c)])} />
                      <span className="ml-7 block font-mono text-xs text-ink-muted" title={`${c.entity}\nRevision ${c.digest}`}>{c.entity.slice(0, 32)} · rev. {c.digest.slice(0, 8)}</span>
                      <div className="ml-7"><Record c={c} /></div>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
          <p className="mt-3 text-sm">
            <strong>Approving all of them opens:</strong> {opens.filter((m) => m.after && !m.now).map((m) => EXAM[m.kind] ?? m.kind).join(", ") || "nothing new"}{combine.after.length > combine.now.length ? `, and combinations of ${combine.after.join(", ")}` : ""}.
            {opens.some((m) => !m.after) ? ` Still closed: ${opens.filter((m) => !m.after).map((m) => `${EXAM[m.kind] ?? m.kind} (${m.reason})`).join(" ")}` : ""} Listening tests mixed from parts of different recordings stay closed.
          </p>
          <Button variant="primary" className="mt-3" disabled={!chosen.length} onClick={() => { setDone(null); setConfirm(true); }}>Approve {chosen.length} {chosen.length === 1 ? "revision" : "revisions"}…</Button>
        </>
      )}
      {confirm ? <Batch chosen={chosen} close={(n) => { setConfirm(false); if (n) setDone(n); }} /> : null}
    </section>
  );
}
function Batch({ chosen, close }: { chosen: Candidate[]; close: (approved?: number) => void }) {
  const [note, setNote] = useState("");
  const write = useWrite((json: Record<string, unknown>) => api("/exams/approvals/batch", { method: "POST", json }), refresh);
  const n = chosen.length;
  const send = () => write.mutate({ items: chosen.map(({ kind, entity, digest }) => ({ kind, entity, digest })), count: n, note }, { onSuccess: () => close(n) });
  return (
    <Dialog open onClose={() => close()} title={`Approve ${n} ${n === 1 ? "revision" : "revisions"} for exams?`} wide footer={<><Button onClick={() => close()}>Cancel</Button><Button variant="primary" disabled={note.trim().length < 3} busy={write.isPending} onClick={send}>Approve {n}</Button></>}>
      <div className="flex flex-col gap-4 text-sm">
        <p>Learners can then get this material under test conditions, with band estimates. You can withdraw any single approval later. All of these are approved together, or none is.</p>
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling list must be reachable by keyboard */}
        <section className="max-h-72 overflow-y-auto rounded-lg border border-rule p-3" tabIndex={0} aria-label="Revisions to approve">
          {KINDS.filter(([k]) => chosen.some((c) => c.kind === k)).map(([k, name]) => (
            <Fragment key={k}>
              <h3 className="mt-2 font-semibold first:mt-0">{name} ({chosen.filter((c) => c.kind === k).length})</h3>
              <ul className="text-xs">
                {chosen.filter((c) => c.kind === k).map((c) => <li key={c.entity}>{c.title}, {c.evidence?.edition} <span className="font-mono text-ink-muted">{c.entity.slice(0, 16)} · {c.digest.slice(0, 8)}</span></li>)}
              </ul>
            </Fragment>
          ))}
        </section>
        <Field label="Why you approve them">{(id) => <Textarea id={id} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <ErrorBox error={write.error} />
      </div>
    </Dialog>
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
  // Checks that are on record are filled in; the owner confirms them and adds only what is missing.
  const [done, setDone] = useState<string[]>(c.evidence?.checks.filter((x) => x.method).map((x) => x.id) ?? []);
  const [note, setNote] = useState(c.evidence ? `Based on the verification record ${c.evidence.manifest}` : "");
  const [from, setFrom] = useState("0");
  const [to, setTo] = useState(String(Math.floor(c.seconds ?? 0)));
  const { write, send } = useApproval(close);
  const part = c.kind === "listening_part";
  const ok = checks.every((x) => done.includes(x.id)) && note.trim().length >= 3 && (!part || Number(to) - Number(from) >= 60);
  return (
    <Dialog open onClose={close} title={`Approve ${c.title}`} wide footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" disabled={!ok} busy={write.isPending} onClick={() => send({ kind: c.kind, entity: c.entity, digest: c.digest, checks: done, note, ...(part ? { bounds: { startMs: Math.round(Number(from) * 1000), endMs: Math.round(Number(to) * 1000) } } : {}) })}>Approve for exams</Button></>}>
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-ink-muted">{c.detail}. Learners can then get it under test conditions.</p>
        <Record c={c} open />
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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-2">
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
