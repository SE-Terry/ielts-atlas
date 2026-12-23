"use client";
import { useQueryClient } from "@tanstack/react-query";
import { api, fmt, useApi } from "@/lib/api";
import { Button, Card, ErrorBox, Loading, Notice, PageHeader, Pill, Stat, Status, Table, td, th } from "@/components/ui";

type Health = {
  checked: string;
  services: { id: string; label: string; ok: boolean; detail: string; ms: number | null; unit: string | null }[];
  host: {
    cpu: { busy: number | null; load: number[] };
    memory: { total: number; available: number; swapTotal: number; swapFree: number };
    gpu: { name: string; utilization: number; memoryUsedMiB: number; memoryTotalMiB: number } | null;
    disks: { path: string; total: number | null; free: number | null }[];
  };
  database: { bytes: number };
  queue: { open: number; runs_waiting: number; runs_running: number; imports: number };
};
type Storage = { checked: string } & Record<string, { path: string; bytes: number | null } | string>;
type File = { name: string; bytes: number; modified: string } | null;
type Backups = { location: string | null; lastRun: { result: string | null; finished: string | null; exitStatus: string | null }; database: File; configuration: File; educational: File; recordings: File; counts: { main: number; recordings: number }; restoreVerification: null };

const pct = (used: number, total: number) => (total ? Math.round((used / total) * 100) : 0);
const ageDays = (iso: string) => (Date.now() - new Date(iso).getTime()) / 86_400_000;

export default function SystemPage() {
  const qc = useQueryClient();
  const h = useApi<Health>(["health"], "/system/health", { refetchInterval: 30_000 });
  const s = useApi<Storage>(["storage"], "/system/storage");
  const b = useApi<Backups>(["backups"], "/system/backups");
  async function refresh() {
    qc.setQueryData(["health"], await api<Health>("/system/health?fresh=1"));
  }
  return (
    <>
      <PageHeader
        title="System and backups"
        lede="Read-only status of the services behind IELTS Atlas. Nothing here restarts a service or changes the server."
        actions={<Button onClick={refresh}>Check now</Button>}
      />
      {h.isPending ? (
        <Loading />
      ) : h.isError ? (
        <ErrorBox error={h.error} retry={() => h.refetch()} />
      ) : (
        <>
          <Table caption="Services">
            <thead>
              <tr>
                <th className={th}>Service</th>
                <th className={th}>State</th>
                <th className={th}>Detail</th>
                <th className={th}>Response</th>
              </tr>
            </thead>
            <tbody>
              {h.data.services.map((x) => (
                <tr key={x.id}>
                  <td className={`${td} font-semibold`}>{x.label}</td>
                  <td className={td}><Status value={x.ok ? "ok" : "failed"} /></td>
                  <td className={`${td} text-ink-muted`}>{x.detail}{x.unit && x.unit !== x.detail ? ` · service ${x.unit}` : ""}</td>
                  <td className={`${td} tabular-nums`}>{x.ms === null ? "—" : `${x.ms} ms`}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="mt-1 text-xs text-ink-muted">Checked {fmt.time(h.data.checked)}; refreshed every 30 seconds at most.</p>
          <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-3">
            <Card title="Host">
              <div className="grid grid-cols-2 gap-1">
                <Stat label="CPU busy" value={h.data.host.cpu.busy === null ? "—" : `${h.data.host.cpu.busy}%`} sub={`load ${h.data.host.cpu.load.join(" / ")}`} />
                <Stat label="Memory used" value={`${pct(h.data.host.memory.total - h.data.host.memory.available, h.data.host.memory.total)}%`} sub={`${fmt.bytes(h.data.host.memory.available)} free`} />
                <Stat label="Swap used" value={fmt.bytes(h.data.host.memory.swapTotal - h.data.host.memory.swapFree)} sub={`of ${fmt.bytes(h.data.host.memory.swapTotal)}`} />
                <Stat label="GPU" value={h.data.host.gpu ? `${h.data.host.gpu.utilization}%` : "—"} sub={h.data.host.gpu ? `${(h.data.host.gpu.memoryUsedMiB / 1024).toFixed(1)} of ${(h.data.host.gpu.memoryTotalMiB / 1024).toFixed(0)} GB` : "Not detected"} />
              </div>
            </Card>
            <Card title="Disks and database">
              <ul className="flex flex-col gap-3 text-sm">
                {h.data.host.disks.map((d) => (
                  <li key={d.path}>
                    <div className="flex justify-between">
                      <span className="font-mono">{d.path}</span>
                      <span className="tabular-nums">{d.total ? `${fmt.bytes(d.free)} free of ${fmt.bytes(d.total)}` : "unavailable"}</span>
                    </div>
                    {d.total && d.free !== null ? (
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-sunk" role="progressbar" aria-label={`${d.path} used`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct(d.total - d.free, d.total)}>
                        <div className={pct(d.total - d.free, d.total) > 90 ? "h-full bg-wrong" : "h-full bg-primary"} style={{ width: `${pct(d.total - d.free, d.total)}%` }} />
                      </div>
                    ) : null}
                  </li>
                ))}
                <li className="flex justify-between">
                  <span>Database size</span>
                  <span className="tabular-nums">{fmt.bytes(h.data.database.bytes)}</span>
                </li>
              </ul>
            </Card>
            <Card title="Queues">
              <div className="grid grid-cols-2 gap-1">
                <Stat label="Open assessments" value={h.data.queue.open} href="/ai" />
                <Stat label="Reviews running" value={h.data.queue.runs_running} />
                <Stat label="Reviews waiting" value={h.data.queue.runs_waiting} />
                <Stat label="Imports working" value={h.data.queue.imports} href="/imports" />
              </div>
            </Card>
          </div>
        </>
      )}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="Storage use">
          {s.data ? (
            <ul className="flex flex-col gap-1.5 text-sm">
              {Object.entries(s.data)
                .filter(([k]) => k !== "checked")
                .map(([k, v]) => {
                  const e = v as { path: string; bytes: number | null };
                  return (
                    <li key={k} className="flex justify-between gap-2">
                      <span className="capitalize">
                        {k} <span className="text-xs text-ink-muted">({e.path})</span>
                      </span>
                      <span className="tabular-nums">{e.bytes === null ? "unavailable" : fmt.bytes(e.bytes)}</span>
                    </li>
                  );
                })}
              <li className="text-xs text-ink-muted">Measured {fmt.time(s.data.checked)}; refreshed every 10 minutes.</li>
            </ul>
          ) : s.isError ? (
            <ErrorBox error={s.error} />
          ) : (
            <Loading />
          )}
        </Card>
        <Card title="Backups">
          {b.data ? (
            <div className="flex flex-col gap-3 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                Last scheduled run: <Status value={b.data.lastRun.result === "success" ? "success" : b.data.lastRun.result ?? "unknown"} />
                <span className="text-ink-muted">{b.data.lastRun.finished ?? ""}</span>
              </p>
              <ul className="flex flex-col gap-1.5">
                {(
                  [
                    ["Database", b.data.database],
                    ["Configuration", b.data.configuration],
                    ["Educational data", b.data.educational],
                    ["Recordings and AI data", b.data.recordings],
                  ] as const
                ).map(([name, f]) => (
                  <li key={name} className="flex flex-wrap justify-between gap-2">
                    <span>{name}</span>
                    {f ? (
                      <span className="tabular-nums">
                        {fmt.bytes(f.bytes)} · {fmt.ago(f.modified)} {ageDays(f.modified) > 2 ? <Pill tone="warn">Old</Pill> : null}
                      </span>
                    ) : (
                      <Pill tone="bad">None found</Pill>
                    )}
                  </li>
                ))}
              </ul>
              <Notice>Restore checks are run by hand with deploy/restore-check.sh and are not recorded, so no restore result is shown. Backups cannot be downloaded or restored from the browser.</Notice>
            </div>
          ) : b.isError ? (
            <ErrorBox error={b.error} />
          ) : (
            <Loading />
          )}
        </Card>
      </div>
    </>
  );
}
