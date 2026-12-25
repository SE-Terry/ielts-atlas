"use client";
import { useState } from "react";
import { api, fmt, useApi, useWrite } from "@/lib/api";
import { Button, Card, Dialog, Empty, ErrorBox, Loading, Notice, PageHeader, Table, td, th } from "@/components/ui";
import { KindTabs } from "@/components/kind-tabs";

type State = {
  v: string;
  pending: number;
  active: number;
  discarded_after_publish: number;
  pendingEdits: { id: number; kind: string; entity: string; op: string; note: string | null; created: string; actor: string | null }[];
  revisions: { v: string; base: string; edits: number; at: string; actor: string | null }[];
};

export default function RevisionPage() {
  const s = useApi<State>(["catalog-revision"], "/catalog-revision");
  const [confirm, setConfirm] = useState(false);
  const publish = useWrite(() => api<{ v: string; edits: number }>("/catalog-revision/publish", { method: "POST", json: {} }), [["catalog-revision"], ["catalog-coverage"], ["catalog"], ["overview"]]);
  return (
    <>
      <PageHeader title="Question bank" lede="Publish collected edits as a new catalogue version." />
      <KindTabs active="revision" />
      {s.isPending ? (
        <Loading />
      ) : s.isError ? (
        <ErrorBox error={s.error} retry={() => s.refetch()} />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Card
            title={`Waiting to publish (${s.data.pending})`}
            actions={
              <Button variant="primary" disabled={!s.data.pending && !s.data.discarded_after_publish} onClick={() => setConfirm(true)}>
                Publish revision…
              </Button>
            }
          >
            {publish.data ? <Notice>Published {publish.data.v.slice(0, 32)} with {publish.data.edits} edit(s) applied.</Notice> : null}
            <ErrorBox error={publish.error} />
            {s.data.pendingEdits.length ? (
              <Table caption="Edits waiting to publish" className="mt-2 shadow-none">
                <thead>
                  <tr>
                    <th className={th}>Edit</th>
                    <th className={th}>Item</th>
                    <th className={th}>By</th>
                  </tr>
                </thead>
                <tbody>
                  {s.data.pendingEdits.map((e) => (
                    <tr key={e.id}>
                      <td className={td}>
                        <strong>{e.op}</strong> {e.kind}
                        {e.note ? <span className="block text-xs text-ink-muted">{e.note}</span> : null}
                      </td>
                      <td className={`${td} font-mono text-xs break-all`}>{e.entity}</td>
                      <td className={td}>
                        {e.actor ?? "—"}
                        <span className="block text-xs text-ink-muted">{fmt.time(e.created)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <Empty title="No edits waiting">{s.data.discarded_after_publish ? "Some published edits were discarded: publish to remove them from the live catalogue." : "Edit items in the tabs above."}</Empty>
            )}
          </Card>
          <Card title="Published revisions">
            <p className="mb-2 text-xs text-ink-muted">
              Live version <code className="font-mono break-all">{s.data.v.slice(0, 40)}</code> · {s.data.active} edit(s) in effect
            </p>
            {s.data.revisions.length ? (
              <ul className="divide-y divide-rule text-sm">
                {s.data.revisions.map((r) => (
                  <li key={r.v} className="py-1.5">
                    <code className="font-mono text-xs break-all">{r.v.slice(0, 32)}</code>
                    <span className="block text-xs text-ink-muted">
                      {r.edits} edit(s) · {r.actor ?? "—"} · {fmt.time(r.at)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">None yet. The live catalogue is the acquired dataset.</p>
            )}
          </Card>
        </div>
      )}
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Publish a catalogue revision"
        footer={
          <>
            <Button onClick={() => setConfirm(false)}>Cancel</Button>
            <Button variant="primary" busy={publish.isPending} onClick={() => publish.mutate(undefined, { onSettled: () => setConfirm(false) })}>
              Publish now
            </Button>
          </>
        }
      >
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>The acquired catalogue is copied, every edit on record is applied, and learners switch to the copy.</li>
          <li>Practices already started keep their own version. Bookmarks to withdrawn items show as unavailable.</li>
          <li>It takes a few seconds and can be undone by discarding edits and publishing again.</li>
        </ul>
      </Dialog>
    </>
  );
}
