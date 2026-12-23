"use client";
import { Upload } from "lucide-react";
import { useParams } from "next/navigation";
import { useRef, useState } from "react";
import { ApiError, api, fmt, useApi, useWrite } from "@/lib/api";
import { Button, Card, Check, ConfirmButton, Dialog, ErrorBox, Loading, Notice, PageHeader, Pill, Select, Stat, Status, Table, cx, td, th } from "@/components/ui";

type Item = { source: string; archive: string | null; name: string; sha256: string | null; bytes: number | null; category: string | null; kind: string | null; bookId: string | null; confidence: string | null; validated: boolean; status: string | null; duplicateOf: string | null; review: string | null; pages: number | null; duration: number | null; inLibrary: { book: string | null; published: boolean } | null };
type Job = {
  id: string;
  label: string;
  book_hint: string | null;
  status: string;
  files: { name: string; size: number; received: number }[];
  result: { items: Item[]; summary: Record<string, number>; stored?: { records?: number; validated?: number } } | null;
  review: Record<string, { bookId: string | null; exclude: boolean; note?: string }>;
  error: string | null;
  created: string;
  finished: string | null;
  running: boolean;
};
type Book = { id: string; metadata: { title: string; edition: string } };
const CHUNK = 16 * 1024 * 1024;

/** Upload one file in chunks; resumes from what the server already has. */
async function uploadFile(job: string, file: File, onProgress: (n: number) => void, signal: AbortSignal) {
  let offset = 0;
  for (;;) {
    const end = Math.min(file.size, offset + CHUNK);
    const res = await fetch(`/api/admin/imports/${job}/files/${encodeURIComponent(file.name)}?offset=${offset}`, {
      method: "PUT",
      headers: { "x-atlas-admin": "1", "x-upload-length": String(file.size), "content-type": "application/octet-stream" },
      body: file.slice(offset, end),
      signal,
    });
    const body = await res.json().catch(() => null);
    if (res.status === 409 && typeof body?.received === "number") {
      offset = body.received;
      onProgress(offset);
      if (offset >= file.size) return;
      continue;
    }
    if (!res.ok) throw new ApiError(res.status, body?.error ?? `Upload failed (${res.status})`);
    offset = body.received;
    onProgress(offset);
    if (body.complete) return;
  }
}

export default function ImportPage() {
  const { id } = useParams<{ id: string }>();
  const job = useApi<Job>(["import", id], `/imports/${id}`, { refetchInterval: 3000 });
  const books = useApi<Book[]>(["textbooks"], "/textbooks");
  const keys = [["import", id], ["imports"], ["overview"]];
  const inspect = useWrite(() => api(`/imports/${id}/inspect`, { method: "POST", json: {} }), keys);
  const store = useWrite(() => api(`/imports/${id}/store`, { method: "POST", json: {} }), keys);
  const cancel = useWrite(() => api(`/imports/${id}/cancel`, { method: "POST", json: {} }), keys);
  const cleanup = useWrite(() => api(`/imports/${id}/staging`, { method: "DELETE" }), keys);
  const removeFile = useWrite((name: string) => api(`/imports/${id}/files/${encodeURIComponent(name)}`, { method: "DELETE" }), keys);
  const review = useWrite((decisions: Job["review"]) => api(`/imports/${id}/review`, { method: "POST", json: { decisions } }), keys);
  const [progress, setProgress] = useState<Record<string, { done: number; size: number; error?: string }>>({});
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [confirmStore, setConfirmStore] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function upload(files: FileList | File[]) {
    setBusy(true);
    abort.current = new AbortController();
    for (const f of Array.from(files)) {
      setProgress((p) => ({ ...p, [f.name]: { done: 0, size: f.size } }));
      try {
        await uploadFile(id, f, (n) => setProgress((p) => ({ ...p, [f.name]: { done: n, size: f.size } })), abort.current.signal);
      } catch (e) {
        setProgress((p) => ({ ...p, [f.name]: { done: p[f.name]?.done ?? 0, size: f.size, error: (e as Error).name === "AbortError" ? "Paused" : (e as Error).message } }));
        if ((e as Error).name === "AbortError") break;
      }
    }
    setBusy(false);
    job.refetch();
  }

  if (job.isPending) return <Loading />;
  if (job.isError) return <ErrorBox error={job.error} retry={() => job.refetch()} />;
  const j = job.data;
  const uploading = j.status === "uploading";
  const complete = j.files.length > 0 && j.files.every((f) => f.received === f.size);
  const decide = (sha: string, patch: Partial<{ bookId: string | null; exclude: boolean }>) => review.mutate({ [sha]: { bookId: j.review[sha]?.bookId ?? null, exclude: j.review[sha]?.exclude ?? false, ...patch } });
  const s = j.result?.summary;
  return (
    <>
      <PageHeader
        title={j.label}
        lede={<span className="flex flex-wrap items-center gap-2"><Status value={j.status} /> {j.running ? <Pill tone="info">Intake running now</Pill> : null} {j.book_hint ? `Intended for ${j.book_hint}` : null}</span>}
        back={{ href: "/imports", label: "Import Centre" }}
        actions={
          <>
            {["uploading", "waiting", "validating", "reviewing", "storing", "failed"].includes(j.status) ? (
              <ConfirmButton label="Cancel import" title="Cancel this import" confirm="Cancel import" busy={cancel.isPending} onConfirm={() => cancel.mutate(undefined)}>
                Any running check stops and this import cannot continue. Uploaded copies stay in staging until you remove them; nothing already stored is affected.
              </ConfirmButton>
            ) : null}
            {["completed", "partially_completed", "cancelled", "failed"].includes(j.status) && j.files.length ? (
              <ConfirmButton label="Remove staged copies" title="Remove the staged copies" confirm="Remove copies" busy={cleanup.isPending} onConfirm={() => cleanup.mutate(undefined)}>
                Deletes the uploaded copies of this import from staging. Files already stored in the library and your original files elsewhere are not touched. This cannot be undone.
              </ConfirmButton>
            ) : null}
          </>
        }
      />
      <div className="mb-4 flex flex-col gap-2">
        <ErrorBox error={inspect.error ?? store.error ?? cancel.error ?? cleanup.error ?? removeFile.error ?? review.error} />
        {j.error ? <Notice tone="warn">Last run stopped: {j.error}</Notice> : null}
      </div>

      <ol className="mb-5 flex flex-wrap gap-2 text-sm" aria-label="Steps">
        {[
          ["Upload", ["uploading"]],
          ["Check", ["waiting", "validating"]],
          ["Review", ["reviewing"]],
          ["Store", ["storing"]],
          ["Done", ["completed", "partially_completed"]],
        ].map(([name, states], i) => (
          <li key={name as string} className={cx("rounded-full border px-3 py-1", (states as string[]).includes(j.status) ? "border-primary bg-primary-tint font-bold text-primary-ink" : "border-rule text-ink-muted")} aria-current={(states as string[]).includes(j.status) ? "step" : undefined}>
            {i + 1}. {name as string}
          </li>
        ))}
      </ol>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card title={`Files (${j.files.length})`}>
          {uploading ? (
            // biome-ignore lint/a11y/noStaticElementInteractions: drop target only; the Choose files button inside is the keyboard path
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                if (!busy) upload(e.dataTransfer.files);
              }}
              className={cx("mb-3 flex flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center text-sm", drag ? "border-primary bg-primary-tint" : "border-rule-strong/50")}
            >
              <Upload aria-hidden className="size-6 text-ink-muted" />
              <p>Drop PDFs, recordings or archives here</p>
              <p className="text-xs text-ink-muted">PDF, MP3, M4A, WAV, AAC, FLAC, Ogg, ZIP, RAR, 7z, TXT, MD, CSV, JSON. Large files upload in 16 MB pieces and resume if interrupted.</p>
              <input ref={input} type="file" multiple className="sr-only" id="file-input" onChange={(e) => e.target.files && upload(e.target.files)} />
              <span className="flex gap-2">
                <Button variant="primary" disabled={busy} onClick={() => input.current?.click()}>Choose files</Button>
                {busy ? <Button onClick={() => abort.current?.abort()}>Pause</Button> : null}
              </span>
            </div>
          ) : null}
          {j.files.length || Object.keys(progress).length ? (
            <ul className="flex flex-col gap-2 text-sm">
              {[...new Set([...j.files.map((f) => f.name), ...Object.keys(progress)])].map((name) => {
                const server = j.files.find((f) => f.name === name);
                const p = progress[name];
                const size = server?.size ?? p?.size ?? 0;
                const done = Math.max(server?.received ?? 0, p?.done ?? 0);
                return (
                  <li key={name} className="rounded-lg border border-rule px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate font-semibold" title={name}>{name}</span>
                      {uploading && server && !busy ? (
                        <Button variant="quiet" onClick={() => removeFile.mutate(name)} aria-label={`Remove ${name}`}>Remove</Button>
                      ) : null}
                    </div>
                    <progress className="mt-1 h-1.5 w-full accent-[var(--primary)]" max={size || 1} value={done} aria-label={`${name} uploaded`} />
                    <span className="text-xs text-ink-muted">
                      {fmt.bytes(done)} of {fmt.bytes(size)}
                      {p?.error ? <span className="text-wrong"> · {p.error}. Choose the same file again to resume.</span> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">No files yet.</p>
          )}
          {["uploading", "failed", "reviewing"].includes(j.status) ? (
            <Button className="mt-3" variant={uploading ? "primary" : "secondary"} disabled={!complete || busy} busy={inspect.isPending} onClick={() => inspect.mutate(undefined)}>
              {uploading ? "Check files" : "Check again"}
            </Button>
          ) : null}
        </Card>

        <Card
          title="Intake result"
          actions={
            j.status === "reviewing" ? (
              <Button variant="primary" onClick={() => setConfirmStore(true)}>Store in the library storage…</Button>
            ) : undefined
          }
        >
          {!j.result ? (
            <p className="text-sm text-ink-muted">{["waiting", "validating"].includes(j.status) ? "The intake is checking the files. You can leave this page; it keeps running." : "Upload the files and choose Check files."}</p>
          ) : (
            <>
              {s ? (
                <div className="mb-3 grid grid-cols-3 gap-1 sm:grid-cols-6">
                  <Stat label="Files" value={s.files} />
                  <Stat label="Distinct" value={s.distinct} />
                  <Stat label="Validated" value={s.validated} />
                  <Stat label="Duplicates" value={s.duplicates} />
                  <Stat label="Unresolved" value={s.unresolved} />
                  <Stat label="In library" value={s.inLibrary} />
                </div>
              ) : null}
              {j.result.stored ? <Notice>Stored: {j.result.stored.validated} of {j.result.stored.records} records verified into private textbook storage.</Notice> : null}
              <Table caption="Files found by the intake" className="mt-2 shadow-none">
                <thead>
                  <tr>
                    <th className={th}>File</th>
                    <th className={th}>Detected</th>
                    <th className={th}>Check</th>
                    <th className={th}>Your decision</th>
                  </tr>
                </thead>
                <tbody>
                  {j.result.items.map((it) => {
                    const d = it.sha256 ? j.review[it.sha256] : undefined;
                    return (
                      <tr key={`${it.source}-${it.sha256}`} className={d?.exclude ? "opacity-60" : undefined}>
                        <td className={`${td} max-w-64`}>
                          <span className="block truncate font-semibold" title={it.source}>{it.name}</span>
                          {it.archive ? <span className="block text-xs text-ink-muted">inside an archive</span> : null}
                          <span className="block font-mono text-xs text-ink-muted">{it.sha256?.slice(0, 12) ?? "no hash"} · {fmt.bytes(it.bytes)}</span>
                        </td>
                        <td className={`${td} text-xs`}>
                          {it.category ?? it.kind ?? "—"}
                          <span className="block">{it.bookId ?? "no textbook"} {it.confidence ? <Pill tone={it.confidence === "supported" ? "good" : "warn"}>{it.confidence}</Pill> : null}</span>
                          {it.pages ? <span className="block text-ink-muted">{it.pages} pages</span> : null}
                          {it.duration ? <span className="block text-ink-muted">{fmt.duration(it.duration)}</span> : null}
                        </td>
                        <td className={`${td} text-xs`}>
                          {it.validated ? <Pill tone="good">Valid</Pill> : <Pill tone="bad">Not validated</Pill>}
                          {it.duplicateOf ? <span className="block text-ink-muted">Duplicate of {it.duplicateOf.split("!").pop()}</span> : null}
                          {it.inLibrary ? <span className="block text-ink-muted">Already in library ({it.inLibrary.book ?? "—"})</span> : null}
                          {it.review ? <span className="block text-wrong">{it.review}</span> : null}
                        </td>
                        <td className={td}>
                          {it.sha256 && j.status === "reviewing" ? (
                            <div className="flex flex-col gap-1">
                              <Select aria-label={`Textbook for ${it.name}`} value={d?.bookId ?? ""} onChange={(e) => decide(it.sha256 as string, { bookId: e.target.value || null })}>
                                <option value="">Leave unassigned</option>
                                {books.data?.map((b) => (
                                  <option key={b.id} value={b.id}>{b.metadata.title} ({b.metadata.edition})</option>
                                ))}
                              </Select>
                              {!it.archive ? <Check label="Exclude" checked={!!d?.exclude} onChange={(e) => decide(it.sha256 as string, { exclude: e.target.checked })} /> : null}
                            </div>
                          ) : d ? (
                            <span className="text-xs">{d.exclude ? "Excluded" : d.bookId ?? "Unassigned"}</span>
                          ) : (
                            <span className="text-xs text-ink-muted">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </>
          )}
        </Card>
      </div>
      <Dialog
        open={confirmStore}
        onClose={() => setConfirmStore(false)}
        title="Store these files"
        footer={
          <>
            <Button onClick={() => setConfirmStore(false)}>Cancel</Button>
            <Button variant="primary" busy={store.isPending} onClick={() => store.mutate(undefined, { onSuccess: () => setConfirmStore(false) })}>Store</Button>
          </>
        }
      >
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Validated originals are copied into private textbook storage by their checksum. Files already stored are not copied twice.</li>
          <li>Excluded files stay in staging and are not stored.</li>
          <li>Nothing is published. Your textbook decisions are saved with this import for the library registration step (see the handoff notes).</li>
        </ul>
      </Dialog>
    </>
  );
}
