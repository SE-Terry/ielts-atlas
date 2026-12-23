"use client";
import { useParams } from "next/navigation";
import { api, fmt, useApi, useWrite } from "@/lib/api";
import { Button, Card, ConfirmButton, ErrorBox, Loading, Notice, PageHeader, Status, Table, td, th } from "@/components/ui";

type Detail = {
  id: string;
  skill: string;
  mode: string;
  status: string;
  priority: number;
  rubric_version: string;
  prompt_version: string;
  cloud_consent: boolean;
  error: string | null;
  created: string;
  finished: string | null;
  learner: string;
  has_result: boolean;
  runs: { role: string; provider: string; status: string; attempts: number; model_version: string | null; started: string | null; finished: string | null; error: string | null; category: string | null; input_tokens: number | null; output_tokens: number | null }[];
  events: { at: string; stage: string; status: string; detail: string | null }[];
  usage: { provider: string; model: string; purpose: string; status: string; usd: number; latency_ms: number | null; created: string }[];
};
const TERMINAL = ["completed", "partially_completed", "completed_with_uncertainty", "failed", "cancelled"];

export default function JobPage() {
  const { id } = useParams<{ id: string }>();
  const j = useApi<Detail>(["ai-job", id], `/ai/jobs/${id}`, { refetchInterval: 5000 });
  const keys = [["ai-job", id], ["ai-jobs"]];
  const retry = useWrite(() => api(`/ai/jobs/${id}/retry`, { method: "POST", json: {} }), keys);
  const cancel = useWrite(() => api(`/ai/jobs/${id}/cancel`, { method: "POST", json: {} }), keys);
  if (j.isPending) return <Loading />;
  if (j.isError) return <ErrorBox error={j.error} retry={() => j.refetch()} />;
  const d = j.data;
  const retryable = ["failed", "partially_completed"].includes(d.status);
  return (
    <>
      <PageHeader
        title={`${d.skill} assessment · ${d.mode}`}
        lede={
          <span className="flex flex-wrap items-center gap-2">
            <Status value={d.status} /> for {d.learner} · started {fmt.time(d.created)} · rubric {d.rubric_version} · prompt {d.prompt_version}
          </span>
        }
        back={{ href: "/ai", label: "AI assessments" }}
        actions={
          <>
            {retryable ? (
              <Button variant="primary" busy={retry.isPending} onClick={() => retry.mutate(undefined)} title="Restarts only the reviews that failed; finished reviews are kept">
                Retry failed reviews
              </Button>
            ) : null}
            {!TERMINAL.includes(d.status) ? (
              <ConfirmButton label="Cancel" title="Cancel this assessment" confirm="Cancel assessment" busy={cancel.isPending} onConfirm={() => cancel.mutate(undefined)}>
                Reviews still waiting will not run and the learner sees the assessment as cancelled. Finished reviews and their costs are kept. This cannot be undone.
              </ConfirmButton>
            ) : null}
          </>
        }
      />
      <div className="mb-4 flex flex-col gap-2">
        <ErrorBox error={retry.error ?? cancel.error} />
        {retry.isSuccess ? <Notice>Retry queued. Reviews that already finished are kept and not paid for twice.</Notice> : null}
        {d.error ? <Notice tone="warn">{d.error}</Notice> : null}
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="Reviews">
          <Table caption="Reviews" className="shadow-none">
            <thead>
              <tr>
                <th className={th}>Review</th>
                <th className={th}>Status</th>
                <th className={th}>Tokens</th>
                <th className={th}>Time</th>
              </tr>
            </thead>
            <tbody>
              {d.runs.map((r) => (
                <tr key={r.role}>
                  <td className={td}>
                    {r.role} · {r.provider}
                    <span className="block text-xs text-ink-muted">{r.model_version ?? "—"} · {r.attempts} attempt(s)</span>
                  </td>
                  <td className={td}>
                    <Status value={r.status} />
                    {r.error ? (
                      <span className="mt-0.5 block max-w-64 text-xs text-wrong">
                        {r.category}: {r.error}
                      </span>
                    ) : null}
                  </td>
                  <td className={`${td} tabular-nums text-xs`}>
                    {r.input_tokens ?? "—"} in / {r.output_tokens ?? "—"} out
                  </td>
                  <td className={`${td} text-xs`}>{r.started ? fmt.duration((new Date(r.finished ?? Date.now()).getTime() - new Date(r.started).getTime()) / 1000) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card title="Cost">
          {d.usage.length ? (
            <Table caption="Provider calls" className="shadow-none">
              <thead>
                <tr>
                  <th className={th}>Call</th>
                  <th className={th}>Status</th>
                  <th className={th}>Cost</th>
                  <th className={th}>Latency</th>
                </tr>
              </thead>
              <tbody>
                {d.usage.map((u) => (
                  <tr key={`${u.created}-${u.purpose}-${u.provider}`}>
                    <td className={td}>
                      {u.provider} · {u.purpose}
                      <span className="block text-xs text-ink-muted">{u.model}</span>
                    </td>
                    <td className={td}><Status value={u.status} /></td>
                    <td className={`${td} tabular-nums`}>{fmt.usd(u.usd)}</td>
                    <td className={`${td} tabular-nums`}>{u.latency_ms ? `${(u.latency_ms / 1000).toFixed(1)} s` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <p className="text-sm text-ink-muted">No paid calls recorded for this job.</p>
          )}
          <p className="mt-2 text-xs text-ink-muted">Cloud consent {d.cloud_consent ? "given" : "not given"}. The learner's writing or recording is not shown in the admin portal.</p>
        </Card>
      </div>
      <Card title="Timeline" className="mt-5">
        <ol className="flex flex-col gap-1.5 text-sm">
          {d.events.map((e) => (
            <li key={`${e.at}-${e.stage}-${e.status}`} className="flex flex-wrap gap-x-3">
              <span className="w-32 shrink-0 text-xs text-ink-muted tabular-nums">{fmt.time(e.at)}</span>
              <span className="font-semibold">{e.stage}</span>
              <Status value={e.status} />
              {e.detail ? <span className="text-ink-muted">{e.detail}</span> : null}
            </li>
          ))}
        </ol>
      </Card>
    </>
  );
}
