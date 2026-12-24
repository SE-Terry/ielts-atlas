"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Requests } from "@/components/requests";
import { fmt, qs, useApi } from "@/lib/api";
import { Empty, ErrorBox, Field, Input, LinkButton, Loading, PageHeader, Pill, Select, Status, Table, td, th } from "@/components/ui";

type User = {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  created: string;
  last: string | null;
  module: string | null;
  ai_mode: string | null;
  ai: { eligible: boolean; writing: boolean; speaking: boolean };
};

function List() {
  const params = useSearchParams();
  const router = useRouter();
  const q = params.get("q") ?? "";
  const status = params.get("status") ?? "";
  const role = params.get("role") ?? "";
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    router.replace(`/users?${next}`);
  };
  const list = useApi<User[]>(["users", q, status, role], `/users${qs({ q, status, role })}`);
  // People who wait for approval have their own place above the list.
  const accounts = list.data?.filter((u) => u.status !== "pending");
  return (
    <>
      <PageHeader
        title="Users"
        lede="Family accounts. Disabling keeps every study record; nothing here shows a password."
        actions={<LinkButton href="/users/new" variant="primary">New learner</LinkButton>}
      />
      <Requests />
      <form className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_10rem_10rem]" onSubmit={(e) => e.preventDefault()}>
        <Field label="Search">{(id) => <Input id={id} type="search" defaultValue={q} placeholder="Name or email" onChange={(e) => set("q", e.target.value)} />}</Field>
        <Field label="Status">
          {(id) => (
            <Select id={id} value={status} onChange={(e) => set("status", e.target.value)}>
              <option value="">Any</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
              <option value="archived">Archived</option>
            </Select>
          )}
        </Field>
        <Field label="Role">
          {(id) => (
            <Select id={id} value={role} onChange={(e) => set("role", e.target.value)}>
              <option value="">Any</option>
              <option value="learner">Learner</option>
              <option value="owner">Owner</option>
            </Select>
          )}
        </Field>
      </form>
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorBox error={list.error} retry={() => list.refetch()} />
      ) : !accounts?.length ? (
        <Empty title="No accounts match">Change the filters, or create a learner.</Empty>
      ) : (
        <Table caption="Accounts">
          <thead>
            <tr>
              <th className={th}>Name</th>
              <th className={th}>Role</th>
              <th className={th}>Status</th>
              <th className={th}>Module</th>
              <th className={th}>AI features</th>
              <th className={th}>Last activity</th>
              <th className={th}>Created</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((u) => (
              <tr key={u.id} className="hover:bg-surface-hover">
                <td className={td}>
                  <Link href={`/users/${u.id}`} className="font-semibold text-primary-ink hover:underline">
                    {u.name}
                  </Link>
                  <span className="block text-xs text-ink-muted">{u.email}</span>
                </td>
                <td className={td}>{u.role === "owner" ? <Pill tone="ai">Owner</Pill> : "Learner"}</td>
                <td className={td}>
                  <Status value={u.status} />
                </td>
                <td className={td}>{u.module ?? <span className="text-ink-faint">—</span>}</td>
                <td className={td}>
                  {u.ai.eligible ? (
                    <span className="text-xs">
                      {[u.ai.writing && "Writing", u.ai.speaking && "Speaking"].filter(Boolean).join(", ") || "Allowed, features off"}
                      {u.ai_mode ? <span className="block text-ink-muted">Mode: {u.ai_mode}</span> : null}
                    </span>
                  ) : (
                    <span className="text-xs text-ink-muted">Not allowed</span>
                  )}
                </td>
                <td className={td}>{fmt.ago(u.last)}</td>
                <td className={td}>{fmt.date(u.created)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}

export default function UsersPage() {
  return (
    <Suspense>
      <List />
    </Suspense>
  );
}
