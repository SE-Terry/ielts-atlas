"use client";
import Link from "next/link";
import { useState } from "react";
import { api, fmt, useApi, useWrite } from "@/lib/api";
import { Button, Dialog, Empty, ErrorBox, Field, Input, Loading, PageHeader, Table, Textarea, td, th } from "@/components/ui";

type Book = {
  id: string;
  metadata: { title: string; series: string; level: string; edition: string; publisher: string };
  resources: number;
  published: number;
  pdfs: number;
  audio: number;
  pages: number;
  seconds: number;
  bytes: number;
  readers: number;
};

export default function TextbooksPage() {
  const list = useApi<Book[]>(["textbooks"], "/textbooks");
  const [open, setOpen] = useState(false);
  const create = useWrite((b: Record<string, unknown>) => api("/textbooks", { method: "POST", json: b }), [["textbooks"], ["overview"]]);
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    create.mutate(Object.fromEntries(Object.entries(f).filter(([, v]) => v !== "")), { onSuccess: () => setOpen(false) });
  }
  return (
    <>
      <PageHeader
        title="Textbooks and audio"
        lede="The family library. Published files are open to every learner; withdrawn files are hidden at once, and reading positions are kept."
        actions={<Button variant="primary" onClick={() => setOpen(true)}>New textbook</Button>}
      />
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorBox error={list.error} retry={() => list.refetch()} />
      ) : !list.data.length ? (
        <Empty title="No textbooks yet">Upload files in the Import Centre, or create a textbook record first.</Empty>
      ) : (
        <Table caption="Textbooks">
          <thead>
            <tr>
              <th className={th}>Textbook</th>
              <th className={th}>Edition</th>
              <th className={th}>Files published</th>
              <th className={th}>PDF pages</th>
              <th className={th}>Audio</th>
              <th className={th}>Storage</th>
              <th className={th}>Readers</th>
            </tr>
          </thead>
          <tbody>
            {list.data.map((b) => (
              <tr key={b.id} className="hover:bg-surface-hover">
                <td className={td}>
                  <Link href={`/textbooks/${b.id}`} className="font-semibold text-primary-ink hover:underline">
                    {b.metadata.title}
                  </Link>
                  <span className="block text-xs text-ink-muted">
                    {b.metadata.series} · {b.metadata.level}
                  </span>
                </td>
                <td className={td}>{b.metadata.edition}</td>
                <td className={`${td} tabular-nums`}>
                  {b.published} / {b.resources}
                </td>
                <td className={`${td} tabular-nums`}>{fmt.n(b.pages)}</td>
                <td className={`${td} tabular-nums`}>
                  {b.audio} {b.audio ? <span className="text-xs text-ink-muted">({fmt.duration(b.seconds)})</span> : null}
                </td>
                <td className={`${td} tabular-nums`}>{fmt.bytes(b.bytes)}</td>
                <td className={`${td} tabular-nums`}>{b.readers}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title="New textbook record">
        <form id="new-book" onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Identifier" hint="Lowercase letters, digits and hyphens, e.g. complete-6-2nd.">
            {(id, by) => <Input id={id} name="id" required pattern="[a-z][a-z0-9-]{0,79}" aria-describedby={by} />}
          </Field>
          <Field label="Title">{(id) => <Input id={id} name="title" required />}</Field>
          <Field label="Series">{(id) => <Input id={id} name="series" required />}</Field>
          <Field label="Level">{(id) => <Input id={id} name="level" required />}</Field>
          <Field label="Publisher">{(id) => <Input id={id} name="publisher" required />}</Field>
          <Field label="Edition">{(id) => <Input id={id} name="edition" required />}</Field>
          <Field label="ISBN (optional)">{(id) => <Input id={id} name="isbn" />}</Field>
          <Field label="Band (optional)">{(id) => <Input id={id} name="band" />}</Field>
          <div className="sm:col-span-2">
            <Field label="Description">{(id) => <Textarea id={id} name="description" rows={3} required />}</Field>
          </div>
          <div className="sm:col-span-2">
            <ErrorBox error={create.error} />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2">
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={create.isPending}>
              Create
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
