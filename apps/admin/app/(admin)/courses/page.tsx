"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, useApi, useWrite } from "@/lib/api";
import { starter } from "@/lib/course";
import { Button, Dialog, Empty, ErrorBox, Field, Input, Loading, PageHeader, Pill, Table, td, th } from "@/components/ui";

type Course = { id: string; latest: number; published_version: number | null; versions: number; title: string; level: string; band: string; units: number; learners: number; attempts: number };

export default function CoursesPage() {
  const list = useApi<Course[]>(["courses"], "/courses");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const create = useWrite((b: { id: string; title: string }) => api(`/courses/${b.id}/versions`, { method: "POST", json: { body: starter(b.id, b.title), basedOn: null } }), [["courses"]]);
  return (
    <>
      <PageHeader
        title="Courses and Workbook"
        lede="Every save makes a new draft version. Publishing makes it the version new learners start; learners part-way through keep their version and attempts."
        actions={<Button variant="primary" onClick={() => setOpen(true)}>New course</Button>}
      />
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorBox error={list.error} retry={() => list.refetch()} />
      ) : !list.data.length ? (
        <Empty title="No courses yet" />
      ) : (
        <Table caption="Courses">
          <thead>
            <tr>
              <th className={th}>Course</th>
              <th className={th}>Band</th>
              <th className={th}>Units</th>
              <th className={th}>Versions</th>
              <th className={th}>Learners</th>
              <th className={th}>Attempts</th>
            </tr>
          </thead>
          <tbody>
            {list.data.map((c) => (
              <tr key={c.id} className="hover:bg-surface-hover">
                <td className={td}>
                  <Link href={`/courses/${c.id}`} className="font-semibold text-primary-ink hover:underline">
                    {c.title}
                  </Link>
                  <span className="block text-xs text-ink-muted">
                    {c.id} · {c.level}
                  </span>
                </td>
                <td className={td}>{c.band}</td>
                <td className={`${td} tabular-nums`}>{c.units}</td>
                <td className={td}>
                  {c.published_version ? <Pill tone="good">v{c.published_version} live</Pill> : <Pill tone="warn">Not published</Pill>}
                  {c.latest !== c.published_version ? <span className="ml-1"><Pill tone="info">v{c.latest} draft</Pill></span> : null}
                </td>
                <td className={`${td} tabular-nums`}>{c.learners}</td>
                <td className={`${td} tabular-nums`}>{c.attempts}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title="New course">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const id = String(f.get("id"));
            create.mutate({ id, title: String(f.get("title")) }, { onSuccess: () => router.push(`/courses/${id}`) });
          }}
        >
          <Field label="Identifier" hint="Lowercase letters, digits and hyphens. Cannot change later.">
            {(id, by) => <Input id={id} name="id" required pattern="[a-z][a-z0-9-]{0,79}" aria-describedby={by} />}
          </Field>
          <Field label="Title">{(id) => <Input id={id} name="title" required />}</Field>
          <ErrorBox error={create.error} />
          <div className="flex justify-end gap-2">
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={create.isPending}>Create draft</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
