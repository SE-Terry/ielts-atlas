"use client";
import Link from "next/link";
import { useState } from "react";
import { api, fmt, qs, useApi, useWrite } from "@/lib/api";
import { Button, Card, Empty, ErrorBox, Field, Loading, Notice, PageHeader, Pager, Pill, Select, Stat, Status, Table, td, th } from "@/components/ui";

type Run = { role: string; provider: string; status: string; attempts: number; error: string | null; category: string | null; seconds: number | null };
type Job = { id: string; skill: string; mode: string; status: string; created: string; finished: string | null; learner: string; wait_seconds: number; duration_seconds: number | null; retries: number; runs: Run[] };
type Usage = {
  day: number;
  month: number;
  operational: number;
  limits: { daily: number; monthly: number };
  editable: boolean;
  daily: { day: string; provider: string; usd: number; calls: number; failed: number; latency_ms: number | null; input_tokens: number; output_tokens: number }[];
  runs: { provider: string; status: string; n: number; avg_seconds: number | null; p90_seconds: number | null }[];
};
type Companion = { studyNotes: { configured: boolean; version: string | null };
  days: number;
  enabled: boolean;
  users: number | "everyone";
  tutorEnabled: boolean;
  examinerEnabled: boolean;
  dailyLimit: number;
  tutor: { answered: number; failed: number; stopped: number; writing: number; queued: number; withoutModel: number; local: number; cloud: number; medianSeconds: number | null; slowSeconds: number | null };
  errors: { reason: string; n: number }[];
  interviews: { mode: string; started: number; finished: number }[];
  decisions: { decision: string; n: number }[];
};
type Providers = {
  enabled: boolean;
  features: Record<string, boolean>;
  dualReview: boolean;
  defaultMode: string;
  betaUsers: number | "everyone";
  gemini: { configured: boolean; assessmentModel: string; fastModel: string };
  local: { enabled: boolean; model: string; reachable: boolean; loaded: { model?: string; state?: string }[] };
  whisper: { model: string; reachable: boolean; ms: number };
  embeddings: { model: string; reachable: boolean; ms: number };
  worker: { paused: boolean; since: string | null };
  testProviders: boolean;
};

function Meter({ label, spent, limit }: { label: string; spent: number; limit: number }) {
  const pct = limit ? Math.min(100, (spent / limit) * 100) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-semibold">{label}</span>
        <span className="tabular-nums">
          {fmt.usd(spent)} <span className="text-ink-muted">of {fmt.usd(limit)}</span>
        </span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-sunk" role="progressbar" aria-label={`${label} budget used`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
        <div className={pct >= 90 ? "h-full bg-wrong" : pct >= 70 ? "h-full bg-warn" : "h-full bg-primary"} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

const seconds = (n: number | null) => (n === null ? "—" : n < 90 ? `${Math.round(n)} s` : `${(n / 60).toFixed(1)} min`);

/** Is the tutor on and does it answer? Counts and times only; conversations cannot be opened from the portal. */
function CompanionCard() {
  const q = useApi<Companion>(["ai-companion"], "/ai/companion", { refetchInterval: 30_000 });
  const d = q.data;
  return (
    <Card title="Learning companion" className="mt-5">
      {q.isPending ? (
        <Loading />
      ) : q.isError || !d ? (
        <ErrorBox error={q.error} />
      ) : (
        <div className="flex flex-col gap-4 text-sm">
          <p className="flex flex-wrap gap-1">
            <Pill tone={d.tutorEnabled ? "good" : "neutral"}>tutor {d.tutorEnabled ? "on" : "off"}</Pill>
            <Pill tone={d.enabled ? "good" : "neutral"}>record context and coaching {d.enabled ? "on" : "off"}</Pill>
            <Pill tone={d.enabled && d.examinerEnabled ? "good" : "neutral"}>Speaking examiner {d.enabled && d.examinerEnabled ? "on" : "off"}</Pill>
            {d.enabled ? <Pill tone={d.users ? "neutral" : "warn"}>for {d.users === "everyone" ? "everyone with AI access" : `${d.users} chosen ${d.users === 1 ? "account" : "accounts"}`}</Pill> : null}
          </p>
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
            <Stat label={`Answered (${d.days} days)`} value={fmt.n(d.tutor.answered)} />
            <Stat label="Failed" value={fmt.n(d.tutor.failed)} />
            <Stat label="Stopped by the learner" value={fmt.n(d.tutor.stopped)} />
            <Stat label="Being written now" value={`${d.tutor.writing}${d.tutor.queued ? ` (${d.tutor.queued} waiting)` : ""}`} />
            <Stat label="Usual time" value={seconds(d.tutor.medianSeconds)} />
            <Stat label="Slowest tenth" value={seconds(d.tutor.slowSeconds)} />
            <Stat label="Local / Gemini" value={`${d.tutor.local} / ${d.tutor.cloud}`} />
            <Stat label="Without a model" value={fmt.n(d.tutor.withoutModel)} />
          </div>
          <p className={d.studyNotes.configured && !d.studyNotes.version ? "text-wrong" : undefined}>
            Study notes: {d.studyNotes.version ? `package ${d.studyNotes.version}` : d.studyNotes.configured ? "the configured package was refused. Its files, manifest or catalogue version do not match" : "no package configured"}.
          </p>
          {d.errors.length ? <p>Reasons for failed answers: {d.errors.map((e) => `${e.reason.replaceAll("_", " ")} ${e.n}`).join(", ")}.</p> : null}
          <p className="text-ink-muted">
            Interviews: {d.interviews.length ? d.interviews.map((i) => `${i.mode === "guided" ? "guided" : "mock"} ${i.finished} of ${i.started} finished`).join(", ") : "none"}. Suggestions: {d.decisions.length ? d.decisions.map((x) => `${x.n} ${x.decision}`).join(", ") : "none decided"}. Limit: {d.dailyLimit} questions a day for each learner. Questions, answers and recordings are not shown here.
          </p>
        </div>
      )}
    </Card>
  );
}

export default function AiPage() {
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const jobs = useApi<{ total: number; items: Job[] }>(["ai-jobs", status, offset], `/ai/jobs${qs({ status, offset, limit: 25 })}`, { refetchInterval: 10_000 });
  const usage = useApi<Usage>(["ai-usage"], "/ai/usage");
  const prov = useApi<Providers>(["ai-providers"], "/ai/providers");
  const worker = useWrite((paused: boolean) => api("/ai/worker", { method: "POST", json: { paused } }), [["ai-providers"]]);
  const totals = usage.data?.daily.reduce((a, d) => ({ calls: a.calls + d.calls, failed: a.failed + d.failed, inTok: a.inTok + Number(d.input_tokens), outTok: a.outTok + Number(d.output_tokens) }), { calls: 0, failed: 0, inTok: 0, outTok: 0 });
  return (
    <>
      <PageHeader title="AI assessments" lede="Assessment jobs, spending against the budget, and the model services. Essays, transcripts and recordings are never shown here." />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card title="Budget">
          {usage.isPending ? (
            <Loading />
          ) : usage.isError ? (
            <ErrorBox error={usage.error} />
          ) : (
            <div className="flex flex-col gap-3">
              <Meter label="Today" spent={usage.data.day} limit={usage.data.limits.daily} />
              <p>Operational expenses included this month · {fmt.usd(usage.data.operational ?? 0)}</p>
              <Meter label="This month" spent={usage.data.month} limit={usage.data.limits.monthly} />
              <p className="text-xs text-ink-muted">Limits are server settings (AI_DAILY_BUDGET_USD and AI_MONTHLY_BUDGET_USD in the AI environment file) and are not editable here.</p>
              {totals ? (
                <div className="grid grid-cols-2 gap-1">
                  <Stat label="Calls (30 days)" value={fmt.n(totals.calls)} />
                  <Stat label="Failed calls" value={fmt.n(totals.failed)} />
                  <Stat label="Input tokens" value={fmt.n(totals.inTok)} />
                  <Stat label="Output tokens" value={fmt.n(totals.outTok)} />
                </div>
              ) : null}
            </div>
          )}
        </Card>
        <Card
          title="Assessment worker"
          actions={
            prov.data ? (
              <Button variant={prov.data.worker.paused ? "primary" : "danger"} busy={worker.isPending} onClick={() => worker.mutate(!prov.data.worker.paused)}>
                {prov.data.worker.paused ? "Resume" : "Pause"}
              </Button>
            ) : undefined
          }
        >
          {prov.isPending ? (
            <Loading />
          ) : prov.isError ? (
            <ErrorBox error={prov.error} />
          ) : (
            <div className="flex flex-col gap-2 text-sm">
              <p>{prov.data.worker.paused ? <Pill tone="warn" dot>Paused since {fmt.time(prov.data.worker.since)}</Pill> : <Pill tone="good" dot>Taking new work</Pill>}</p>
              <p className="text-ink-muted">Pausing stops new assessments from starting. Ones already running finish. Learners see their reviews waiting.</p>
              <p>
                AI {prov.data.enabled ? "enabled" : "disabled"} · default mode {prov.data.defaultMode} · second review {prov.data.dualReview ? "on" : "off"} · allowed users: {prov.data.betaUsers === "everyone" ? "everyone" : `${prov.data.betaUsers} on the list`}
              </p>
              <p className="flex flex-wrap gap-1">
                {Object.entries(prov.data.features).map(([k, v]) => (
                  <Pill key={k} tone={v ? "good" : "neutral"}>
                    {k} {v ? "on" : "off"}
                  </Pill>
                ))}
              </p>
              {prov.data.testProviders ? <Notice tone="warn">Mock AI providers are active (test configuration).</Notice> : null}
              <ErrorBox error={worker.error} />
            </div>
          )}
        </Card>
        <Card title="Model services">
          {prov.data ? (
            <ul className="flex flex-col gap-2 text-sm">
              <li className="flex flex-wrap justify-between gap-2">
                <span className="min-w-0 flex-1 basis-40 wrap-anywhere">
                  Gemini (cloud)
                  <span className="block text-xs text-ink-muted">{prov.data.gemini.assessmentModel}</span>
                </span>
                <Status value={prov.data.gemini.configured ? "configured" : "not configured"} />
              </li>
              <li className="flex flex-wrap justify-between gap-2">
                <span className="min-w-0 flex-1 basis-40 wrap-anywhere">
                  Local model server
                  <span className="block text-xs text-ink-muted">
                    {prov.data.local.model} · {prov.data.local.loaded.length ? `loaded: ${prov.data.local.loaded.map((l) => l.model).join(", ")}` : "nothing loaded (loads on demand)"}
                  </span>
                </span>
                <Status value={!prov.data.local.enabled ? "disabled" : prov.data.local.reachable ? "ok" : "failed"} />
              </li>
              <li className="flex flex-wrap justify-between gap-2">
                <span className="min-w-0 flex-1 basis-40 wrap-anywhere">
                  Whisper
                  <span className="block text-xs text-ink-muted">{prov.data.whisper.model}</span>
                </span>
                <Status value={prov.data.whisper.reachable ? "ok" : "failed"} />
              </li>
              <li className="flex flex-wrap justify-between gap-2">
                <span className="min-w-0 flex-1 basis-40 wrap-anywhere">
                  Embeddings
                  <span className="block text-xs text-ink-muted">{prov.data.embeddings.model}</span>
                </span>
                <Status value={prov.data.embeddings.reachable ? "ok" : "failed"} />
              </li>
              <li className="text-xs text-ink-muted">Checked without loading a model. Credentials and internal addresses are not shown.</li>
            </ul>
          ) : (
            <Loading />
          )}
        </Card>
      </div>

      <CompanionCard />

      <section aria-labelledby="jobs-h" className="mt-6">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <h2 id="jobs-h" className="text-lg font-bold">
            Assessment jobs
          </h2>
          <Field label="Status">
            {(id) => (
              <Select id={id} value={status} onChange={(e) => { setStatus(e.target.value); setOffset(0); }} className="w-56">
                <option value="">All</option>
                {["queued", "evaluating", "retry_scheduled", "completed", "partially_completed", "completed_with_uncertainty", "failed", "cancelled"].map((s) => (
                  <option key={s} value={s}>{s.replaceAll("_", " ")}</option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        {jobs.isPending ? (
          <Loading />
        ) : jobs.isError ? (
          <ErrorBox error={jobs.error} retry={() => jobs.refetch()} />
        ) : !jobs.data.items.length ? (
          <Empty title="No assessment jobs" />
        ) : (
          <>
            <Table caption="Assessment jobs">
              <thead>
                <tr>
                  <th className={th}>Job</th>
                  <th className={th}>Learner</th>
                  <th className={th}>Status</th>
                  <th className={th}>Reviews</th>
                  <th className={th}>Waited / took</th>
                  <th className={th}>Started</th>
                </tr>
              </thead>
              <tbody>
                {jobs.data.items.map((j) => (
                  <tr key={j.id} className="hover:bg-surface-hover">
                    <td className={td}>
                      <Link href={`/ai/${j.id}`} className="font-semibold text-primary-ink hover:underline">
                        {j.skill} · {j.mode}
                      </Link>
                      <span className="block font-mono text-xs text-ink-muted">{j.id.slice(0, 8)}</span>
                    </td>
                    <td className={td}>{j.learner}</td>
                    <td className={td}>
                      <Status value={j.status} />
                      {j.retries ? <span className="block text-xs text-ink-muted">{j.retries} retry</span> : null}
                    </td>
                    <td className={`${td} text-xs`}>
                      {j.runs.map((r) => (
                        <span key={r.role} className="block">
                          {r.role}: {r.provider} <Status value={r.status} /> {r.category ? <span className="text-wrong">{r.category}</span> : null}
                        </span>
                      ))}
                    </td>
                    <td className={`${td} tabular-nums text-xs`}>
                      {fmt.duration(j.wait_seconds)} / {fmt.duration(j.duration_seconds)}
                    </td>
                    <td className={td}>{fmt.time(j.created)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pager total={jobs.data.total} limit={25} offset={offset} onChange={setOffset} />
          </>
        )}
      </section>

      {usage.data?.runs.length ? (
        <section aria-labelledby="perf-h" className="mt-6">
          <h2 id="perf-h" className="mb-3 text-lg font-bold">
            Provider timing (30 days)
          </h2>
          <Table caption="Provider timing">
            <thead>
              <tr>
                <th className={th}>Provider</th>
                <th className={th}>Outcome</th>
                <th className={th}>Runs</th>
                <th className={th}>Average</th>
                <th className={th}>90th percentile</th>
              </tr>
            </thead>
            <tbody>
              {usage.data.runs.map((r) => (
                <tr key={`${r.provider}-${r.status}`}>
                  <td className={td}>{r.provider}</td>
                  <td className={td}><Status value={r.status} /></td>
                  <td className={`${td} tabular-nums`}>{r.n}</td>
                  <td className={`${td} tabular-nums`}>{fmt.duration(r.avg_seconds)}</td>
                  <td className={`${td} tabular-nums`}>{fmt.duration(r.p90_seconds)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      ) : null}
    </>
  );
}
