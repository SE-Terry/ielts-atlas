"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, fmt, useApi, useWrite } from "@/lib/api";
import { Button, Card, Empty, ErrorBox, Field, Input, Loading, PageHeader, Select, Status, Table, td, th } from "@/components/ui";

type Job = { id: string; label: string; book_hint: string | null; status: string; created: string; updated: string; actor: string | null; files: number; bytes: number; summary: Record<string, number> | null; error: string | null };
type Book = { id: string; metadata: { title: string; edition: string } };

export default function ImportsPage() {
  const jobs = useApi<Job[]>(["imports"], "/imports", { refetchInterval: 5000 });
  const books = useApi<Book[]>(["textbooks"], "/textbooks");
  const router = useRouter();
  const create = useWrite((b: { label: string; bookHint: string | null }) => api<{ id: string }>("/imports", { method: "POST", json: b }), [["imports"]]);
  return (
    <>
      <PageHeader title="Import Centre" lede="Upload textbooks and recordings straight to this server. The existing textbook intake checks, hashes and classifies every file; nothing is published until you decide." />
      <Card title="Start an import" className="mb-5">
        <form
          className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_auto] sm:items-start"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            create.mutate({ label: String(f.get("label")), bookHint: (f.get("book") as string) || null }, { onSuccess: (j) => router.push(`/imports/${j.id}`) });
          }}
        >
          <Field label="Label">{(id) => <Input id={id} name="label" required placeholder="e.g. Complete IELTS 6.5–7.5 class audio" />}</Field>
          <Field label="Intended textbook (optional)" hint="A hint for your review; the intake decides from the files themselves.">
            {(id, by) => (
              <Select id={id} name="book" defaultValue="" aria-describedby={by}>
                <option value="">Not sure</option>
                {books.data?.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.metadata.title} ({b.metadata.edition})
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Button type="submit" variant="primary" className="sm:mt-6" busy={create.isPending}>
            Create and upload
          </Button>
        </form>
        <ErrorBox error={create.error} />
      </Card>
      {jobs.isPending ? (
        <Loading />
      ) : jobs.isError ? (
        <ErrorBox error={jobs.error} retry={() => jobs.refetch()} />
      ) : !jobs.data.length ? (
        <Empty title="No imports yet" />
      ) : (
        <Table caption="Imports">
          <thead>
            <tr>
              <th className={th}>Import</th>
              <th className={th}>Status</th>
              <th className={th}>Files</th>
              <th className={th}>Result</th>
              <th className={th}>Started</th>
            </tr>
          </thead>
          <tbody>
            {jobs.data.map((j) => (
              <tr key={j.id} className="hover:bg-surface-hover">
                <td className={td}>
                  <Link href={`/imports/${j.id}`} className="font-semibold text-primary-ink hover:underline">
                    {j.label}
                  </Link>
                  {j.book_hint ? <span className="block text-xs text-ink-muted">for {j.book_hint}</span> : null}
                </td>
                <td className={td}>
                  <Status value={j.status} />
                  {j.error ? <span className="block max-w-56 truncate text-xs text-wrong" title={j.error}>{j.error}</span> : null}
                </td>
                <td className={`${td} tabular-nums`}>
                  {j.files} · {fmt.bytes(j.bytes)}
                </td>
                <td className={`${td} text-xs`}>
                  {j.summary ? `${j.summary.validated}/${j.summary.files} valid · ${j.summary.duplicates} duplicates · ${j.summary.inLibrary} already in library` : "—"}
                </td>
                <td className={td}>
                  {fmt.time(j.created)}
                  <span className="block text-xs text-ink-muted">{j.actor}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
