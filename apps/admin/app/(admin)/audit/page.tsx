"use client";
import { useState } from "react";
import { fmt, qs, useApi } from "@/lib/api";
import { Empty, ErrorBox, Field, Input, Loading, PageHeader, Pager, Select, Status, Table, td, th } from "@/components/ui";

type Entry = { id: number; at: string; actor_label: string | null; action: string; target_type: string | null; target_id: string | null; outcome: string; summary: Record<string, unknown> | null; request_id: string | null };

export default function AuditPage() {
  const [action, setAction] = useState("");
  const [outcome, setOutcome] = useState("");
  const [offset, setOffset] = useState(0);
  const log = useApi<{ items: Entry[]; total: number }>(["audit", action, outcome, offset], `/audit${qs({ action, outcome, offset, limit: 50 })}`);
  return (
    <>
      <PageHeader title="Audit log" lede="Every administrative action, including refused ones. Entries cannot be edited or deleted. Passwords, tokens and learner writing are never recorded." />
      <form onSubmit={(e) => e.preventDefault()} className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <Field label="Action starts with" hint="For example user., textbook., catalog., import., assessment.">
          {(id, by) => <Input id={id} type="search" aria-describedby={by} value={action} onChange={(e) => { setAction(e.target.value); setOffset(0); }} />}
        </Field>
        <Field label="Outcome">
          {(id) => (
            <Select id={id} value={outcome} onChange={(e) => { setOutcome(e.target.value); setOffset(0); }}>
              <option value="">Any</option>
              <option value="success">Success</option>
              <option value="denied">Denied</option>
              <option value="failed">Failed</option>
            </Select>
          )}
        </Field>
      </form>
      {log.isPending ? (
        <Loading />
      ) : log.isError ? (
        <ErrorBox error={log.error} retry={() => log.refetch()} />
      ) : !log.data.items.length ? (
        <Empty title="No entries match" />
      ) : (
        <>
          <Table caption="Audit entries">
            <thead>
              <tr>
                <th className={th}>When</th>
                <th className={th}>Who</th>
                <th className={th}>Action</th>
                <th className={th}>Target</th>
                <th className={th}>Outcome</th>
                <th className={th}>Details</th>
              </tr>
            </thead>
            <tbody>
              {log.data.items.map((e) => (
                <tr key={e.id}>
                  <td className={`${td} whitespace-nowrap tabular-nums`}>{fmt.time(e.at)}</td>
                  <td className={td}>{e.actor_label ?? "—"}</td>
                  <td className={`${td} font-mono text-xs`}>{e.action}</td>
                  <td className={`${td} text-xs`}>
                    {e.target_type ?? ""} <span className="font-mono text-ink-muted">{e.target_id?.slice(0, 24) ?? ""}</span>
                  </td>
                  <td className={td}><Status value={e.outcome} /></td>
                  <td className={`${td} max-w-80 text-xs text-ink-muted`}>
                    {e.summary ? <code className="break-words">{JSON.stringify(e.summary).slice(0, 240)}</code> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pager total={log.data.total} limit={50} offset={offset} onChange={setOffset} />
        </>
      )}
    </>
  );
}
