"use client";
import { tabKeys } from "@/lib/tab-keys";
import { ExternalLink } from "lucide-react";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { api, fmt, qs, useApi, useWrite } from "@/lib/api";
import { Button, Card, Dialog, Empty, ErrorBox, Field, Input, Loading, Notice, PageHeader, Pill, Select, Status, Table, Textarea, cx, segments, td, th } from "@/components/ui";

type Resource = {
  asset: string;
  published: boolean;
  metadata: { title: string; category: string; unit?: string; track?: string; transcript?: string; editionIsbn?: string; linkedAudio?: Record<string, string[]> };
  mime: string;
  size: number;
  duration: number | null;
  delivery: string;
  approved_pages: number | null;
  text_pages: number;
  practices: number;
};
type Detail = { id: string; metadata: Record<string, string | undefined>; resources: Resource[]; revisions: { id: number; kind: string; target: string; at: string; actor: string }[]; usage: { readers: number } };
type Audio = { asset: string; book: string; published: boolean; title: string; track: string | null; unit: string | null; filename: string | null; duration: number | null };
type Mappings = {
  book: string;
  pages: number[];
  linkedAudio: Record<string, string[]>;
  mappings: { id: number; page: number; exercise: string; audio: string | null; state: string; evidence: string; at: string; superseded: string | null; actor: string; audio_title: string | null; audio_track: string | null }[];
};

const tabs = ["Details", "Files", "Audio mapping"] as const;

export default function TextbookPage() {
  const { id } = useParams<{ id: string }>();
  const book = useApi<Detail>(["textbook", id], `/textbooks/${id}`);
  const [tab, setTab] = useState<(typeof tabs)[number]>("Files");
  if (book.isPending) return <Loading />;
  if (book.isError) return <ErrorBox error={book.error} retry={() => book.refetch()} />;
  const d = book.data;
  return (
    <>
      <PageHeader
        title={d.metadata.title ?? d.id}
        lede={`${d.metadata.series ?? ""} · ${d.metadata.level ?? ""} · ${d.metadata.edition ?? ""} · ${d.usage.readers} reader(s)`}
        back={{ href: "/textbooks", label: "Textbooks" }}
      />
      <div role="tablist" onKeyDown={tabKeys} aria-label="Textbook sections" className={cx(segments.track, "mb-4")}>
        {tabs.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t} tabIndex={tab === t ? 0 : -1}
            onClick={() => setTab(t)}
            className={segments.item(tab === t)}
          >
            {t}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={tab}>
        {tab === "Details" ? <Details d={d} /> : tab === "Files" ? <Files d={d} /> : <MappingEditor d={d} />}
      </div>
    </>
  );
}

function Details({ d }: { d: Detail }) {
  const save = useWrite((b: Record<string, unknown>) => api(`/textbooks/${d.id}`, { method: "PATCH", json: b }), [["textbook", d.id], ["textbooks"]]);
  const fields = ["title", "series", "level", "edition", "publisher", "isbn", "band", "programme"] as const;
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    save.mutate(Object.fromEntries(Object.entries(f).filter(([k, v]) => v !== "" && v !== (d.metadata[k] ?? ""))));
  }
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Card title="Catalogue record">
        <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {fields.map((k) => (
            <Field key={k} label={k === "isbn" ? "ISBN" : k[0].toUpperCase() + k.slice(1)}>
              {(fid) => <Input id={fid} name={k} defaultValue={d.metadata[k] ?? ""} pattern={k === "programme" ? "[a-z][a-z0-9-]{0,79}" : undefined} />}
            </Field>
          ))}
          <div className="sm:col-span-2">
            <Field label="Description">{(fid) => <Textarea id={fid} name="description" rows={4} defaultValue={d.metadata.description ?? ""} />}</Field>
          </div>
          <div className="sm:col-span-2 flex items-center gap-3">
            <Button type="submit" variant="primary" busy={save.isPending}>
              Save record
            </Button>
            {save.isSuccess ? <span role="status" className="text-sm text-correct">Saved. The previous version is kept in the history.</span> : null}
          </div>
          <div className="sm:col-span-2">
            <ErrorBox error={save.error} />
          </div>
        </form>
      </Card>
      <Card title="Change history">
        {d.revisions.length ? (
          <ul className="divide-y divide-rule text-sm">
            {d.revisions.map((r) => (
              <li key={r.id} className="flex justify-between gap-2 py-1.5">
                <span>{r.kind === "book" ? "Record edited" : `File ${r.target.slice(0, 8)} edited`}</span>
                <span className="text-ink-muted">
                  {r.actor ?? "system"} · {fmt.time(r.at)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">No administrative changes yet. Imported values are the originals.</p>
        )}
      </Card>
    </div>
  );
}

function Files({ d }: { d: Detail }) {
  const keys = [["textbook", d.id], ["textbooks"], ["overview"]];
  const publish = useWrite((b: { asset: string; published: boolean }) => api(`/textbook-resources/${b.asset}/publication`, { method: "POST", json: { published: b.published } }), keys);
  const edit = useWrite((b: { asset: string; body: Record<string, unknown> }) => api(`/textbook-resources/${b.asset}`, { method: "PATCH", json: b.body }), keys);
  const [editing, setEditing] = useState<Resource | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  if (!d.resources.length) return <Empty title="No files for this textbook">Upload them in the Import Centre.</Empty>;
  return (
    <>
      <ErrorBox error={publish.error} />
      <Table caption="Files of this textbook" className="mt-2">
        <thead>
          <tr>
            <th className={th}>File</th>
            <th className={th}>Kind</th>
            <th className={th}>Size</th>
            <th className={th}>Pages / length</th>
            <th className={th}>Status</th>
            <th className={th}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {d.resources.map((r) => {
            const restricted = /teacher|answer key|restricted/i.test(r.metadata.category);
            return (
              <tr key={r.asset} className="hover:bg-surface-hover">
                <td className={td}>
                  <span className="font-semibold">{r.metadata.title}</span>
                  <span className="block font-mono text-xs text-ink-muted" title={r.asset}>
                    {r.asset.slice(0, 12)}
                    {r.metadata.unit ? ` · unit ${r.metadata.unit}` : ""}
                    {r.metadata.track ? ` · track ${r.metadata.track}` : ""}
                  </span>
                  {playing === r.asset ? (
                    // biome-ignore lint/a11y/useMediaCaption: owner preview of an original recording; transcripts are separate files
                    <audio controls autoPlay src={`/api/admin/media/${r.asset}`} className="mt-2 h-9 w-full max-w-sm" />
                  ) : null}
                </td>
                <td className={td}>
                  {r.metadata.category}
                  {restricted ? <span className="mt-0.5 block"><Pill tone="warn">Private only</Pill></span> : null}
                </td>
                <td className={`${td} tabular-nums`}>{fmt.bytes(r.size)}</td>
                <td className={`${td} tabular-nums`}>{r.mime === "application/pdf" ? `${r.approved_pages ?? 0} approved` : fmt.duration(r.duration)}</td>
                <td className={td}>
                  <Status value={r.published ? "published" : "withdrawn"} />
                  {r.practices ? <span className="block text-xs text-ink-muted">{r.practices} linked practice(s)</span> : null}
                </td>
                <td className={`${td} whitespace-nowrap`}>
                  <span className="flex justify-end gap-1.5">
                    {r.mime.startsWith("audio/") ? (
                      <Button onClick={() => setPlaying(playing === r.asset ? null : r.asset)}>{playing === r.asset ? "Stop" : "Play"}</Button>
                    ) : (
                      <a className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 pointer-coarse:min-h-11 text-sm font-semibold text-primary-ink hover:underline" href={`/api/admin/media/${r.asset}`} target="_blank" rel="noreferrer">
                        Open <ExternalLink aria-hidden className="size-3.5" />
                      </a>
                    )}
                    <Button onClick={() => setEditing(r)}>Edit</Button>
                    <Button
                      variant={r.published ? "danger" : "primary"}
                      disabled={!r.published && restricted}
                      title={!r.published && restricted ? "Teacher resources and answer keys stay private" : undefined}
                      busy={publish.isPending && publish.variables?.asset === r.asset}
                      onClick={() => publish.mutate({ asset: r.asset, published: !r.published })}
                    >
                      {r.published ? "Withdraw" : "Publish"}
                    </Button>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      <Dialog open={!!editing} onClose={() => setEditing(null)} title="Edit file details">
        {editing ? (
          <form
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
              const body = Object.fromEntries(Object.entries(f).filter(([k, v]) => v !== "" && v !== ((editing.metadata as Record<string, unknown>)[k] ?? "")));
              edit.mutate({ asset: editing.asset, body }, { onSuccess: () => setEditing(null) });
            }}
          >
            <Field label="Title">{(fid) => <Input id={fid} name="title" defaultValue={editing.metadata.title} />}</Field>
            <Field label="Category">{(fid) => <Input id={fid} name="category" defaultValue={editing.metadata.category} />}</Field>
            <Field label="Unit">{(fid) => <Input id={fid} name="unit" defaultValue={editing.metadata.unit ?? ""} />}</Field>
            <Field label="Track">{(fid) => <Input id={fid} name="track" defaultValue={editing.metadata.track ?? ""} />}</Field>
            <Field label="Edition ISBN-13">{(fid) => <Input id={fid} name="editionIsbn" pattern="\d{13}" defaultValue={editing.metadata.editionIsbn ?? ""} />}</Field>
            <div className="sm:col-span-2">
              <Field label="Transcript reference">{(fid) => <Textarea id={fid} name="transcript" rows={2} defaultValue={editing.metadata.transcript ?? ""} />}</Field>
            </div>
            <p className="sm:col-span-2 text-xs text-ink-muted">The original file is not changed. The previous details are kept in the history.</p>
            <div className="sm:col-span-2">
              <ErrorBox error={edit.error} />
            </div>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <Button onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" variant="primary" busy={edit.isPending}>
                Save
              </Button>
            </div>
          </form>
        ) : null}
      </Dialog>
    </>
  );
}

function MappingEditor({ d }: { d: Detail }) {
  const pdfs = d.resources.filter((r) => r.mime === "application/pdf");
  const [resource, setResource] = useState(pdfs[0]?.asset ?? "");
  const [search, setSearch] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const m = useApi<Mappings>(["mappings", resource], resource ? `/mappings${qs({ resource })}` : null);
  const audio = useApi<Audio[]>(["audio", d.id, search], `/audio${qs({ book: d.id, q: search })}`);
  const keys = [["mappings", resource], ["textbook", d.id], ["overview"]];
  const save = useWrite((b: Record<string, unknown>) => api("/mappings", { method: "POST", json: b }), keys);
  const remove = useWrite((mid: number) => api(`/mappings/${mid}`, { method: "DELETE" }), keys);
  const [page, setPage] = useState<string>("");
  const [chosen, setChosen] = useState<string>("");
  const [preview, setPreview] = useState<string | null>(null);
  const current = useMemo(() => m.data?.mappings.filter((x) => showHistory || !x.superseded) ?? [], [m.data, showHistory]);
  if (!pdfs.length) return <Empty title="No PDF in this textbook">Mappings connect a PDF page to a recording.</Empty>;
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Card
        title="Page-to-recording mappings"
        actions={
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showHistory} onChange={(e) => setShowHistory(e.target.checked)} className="size-4" /> Show replaced
          </label>
        }
      >
        <Field label="PDF">
          {(fid) => (
            <Select id={fid} value={resource} onChange={(e) => setResource(e.target.value)}>
              {pdfs.map((p) => (
                <option key={p.asset} value={p.asset}>
                  {p.metadata.title}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <p className="mt-2 text-xs text-ink-muted">Only verified mappings are shown to learners. Probable, ambiguous and unresolved rows are notes for you.</p>
        {m.isPending ? (
          <Loading />
        ) : m.isError ? (
          <ErrorBox error={m.error} />
        ) : !current.length ? (
          <p className="mt-3 text-sm text-ink-muted">No mappings for this PDF{Object.keys(m.data.linkedAudio).length ? "" : " yet"}.</p>
        ) : (
          <Table caption="Mappings" className="mt-3 shadow-none">
            <thead>
              <tr>
                <th className={th}>Page</th>
                <th className={th}>Exercise</th>
                <th className={th}>Recording</th>
                <th className={th}>State</th>
                <th className={th}>Evidence</th>
                <th className={th}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {current.map((x) => (
                <tr key={x.id} className={x.superseded ? "opacity-60" : undefined}>
                  <td className={`${td} tabular-nums`}>
                    <a className="text-primary-ink hover:underline" href={`/api/admin/media/${resource}#page=${x.page}`} target="_blank" rel="noreferrer">
                      {x.page}
                    </a>
                  </td>
                  <td className={td}>{x.exercise}</td>
                  <td className={td}>{x.audio ? `${x.audio_title ?? x.audio.slice(0, 10)}${x.audio_track ? ` (${x.audio_track})` : ""}` : "—"}</td>
                  <td className={td}>
                    <Status value={x.superseded ? "replaced" : x.state} />
                  </td>
                  <td className={`${td} max-w-64 text-xs`}>
                    {x.evidence}
                    <span className="block text-ink-muted">
                      {x.actor ?? "import"} · {fmt.date(x.at)}
                    </span>
                  </td>
                  <td className={td}>
                    {!x.superseded ? (
                      <span className="flex gap-1.5">
                        <Button
                          onClick={() => {
                            setPage(String(x.page));
                            setChosen(x.audio ?? "");
                            (document.getElementById("map-exercise") as HTMLInputElement).value = x.exercise;
                          }}
                        >
                          Change
                        </Button>
                        <Button variant="danger" busy={remove.isPending && remove.variables === x.id} onClick={() => remove.mutate(x.id)}>
                          Remove
                        </Button>
                      </span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <ErrorBox error={remove.error} />
      </Card>
      <Card title="Add or correct a mapping">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            save.mutate(
              { resource, page: Number(page), exercise: f.get("exercise"), audio: chosen || null, state: f.get("state"), evidence: f.get("evidence") },
              { onSuccess: () => (e.target as HTMLFormElement).reset() },
            );
          }}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Page (approved pages only)">
              {(fid) => (
                <Select id={fid} value={page} onChange={(e) => setPage(e.target.value)} required>
                  <option value="">Choose a page</option>
                  {(m.data?.pages ?? []).map((p) => (
                    <option key={p} value={p}>
                      Page {p}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field id="map-exercise" label="Printed exercise reference" hint="As printed, e.g. Listening 2 or Ex 4b.">
              {(fid, by) => <Input id={fid} name="exercise" required maxLength={120} aria-describedby={by} />}
            </Field>
          </div>
          <Field label="Find a recording of this textbook">{(fid) => <Input id={fid} type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Title, track or file name" />}</Field>
          <fieldset className="max-h-64 overflow-y-auto rounded-lg border border-rule">
            <legend className="sr-only">Recording</legend>
            {audio.data?.length ? (
              audio.data.map((a) => (
                <div key={a.asset} className={cx("flex items-center justify-between gap-2 border-b border-rule/70 px-3 py-1.5 text-sm last:border-0", chosen === a.asset && "bg-primary-tint")}>
                  <label className="flex min-h-9 flex-1 cursor-pointer items-center gap-2">
                    <input type="radio" name="recording" value={a.asset} checked={chosen === a.asset} onChange={() => setChosen(a.asset)} className="size-4" />
                    <span>
                      {a.title}
                      <span className="block text-xs text-ink-muted">
                        {[a.track && `track ${a.track}`, a.unit && `unit ${a.unit}`, a.filename, fmt.duration(a.duration)].filter(Boolean).join(" · ")}
                        {a.published ? "" : " · not published"}
                      </span>
                    </span>
                  </label>
                  <Button onClick={() => setPreview(preview === a.asset ? null : a.asset)} aria-label={`Preview ${a.title}`}>
                    {preview === a.asset ? "Stop" : "Play"}
                  </Button>
                </div>
              ))
            ) : (
              <p className="px-3 py-3 text-sm text-ink-muted">{audio.isPending ? "Loading recordings…" : "No recordings of this textbook match. Upload missing audio in the Import Centre."}</p>
            )}
          </fieldset>
          {preview ? (
            // biome-ignore lint/a11y/useMediaCaption: owner preview of an original recording
            <audio controls autoPlay src={`/api/admin/media/${preview}`} className="h-9 w-full" />
          ) : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="State" hint="Only verified links reach learners.">
              {(fid, by) => (
                <Select id={fid} name="state" defaultValue="verified" aria-describedby={by}>
                  <option value="verified">Verified</option>
                  <option value="probable">Probable</option>
                  <option value="ambiguous">Ambiguous</option>
                  <option value="unresolved">Unresolved (no recording)</option>
                </Select>
              )}
            </Field>
            <div className="flex items-end">
              {chosen ? <Button onClick={() => setChosen("")}>Clear recording</Button> : <span className="text-xs text-ink-muted">No recording chosen</span>}
            </div>
          </div>
          <Field label="Evidence" hint="What you checked, e.g. 'Heard the track; matches the printed dialogue'.">
            {(fid, by) => <Textarea id={fid} name="evidence" rows={2} required minLength={3} aria-describedby={by} />}
          </Field>
          <Notice>A recording from another textbook or edition is refused, so the Complete 6.5–7.5 mix-up cannot be repeated.</Notice>
          <ErrorBox error={save.error} />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" busy={save.isPending} disabled={!page}>
              Save mapping
            </Button>
            {save.isSuccess ? (
              <span role="status" className="text-sm text-correct">
                Saved. {save.variables?.state === "verified" ? "Learners see this link now." : "Kept as a note; learners do not see it."}
              </span>
            ) : null}
          </div>
        </form>
      </Card>
    </div>
  );
}
