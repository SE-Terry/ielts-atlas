"use client";
import { useState } from "react";
import { api, useWrite } from "@/lib/api";
import { Button, Card, Check, ErrorBox, Field, Input, LinkButton, OneTimeSecret, PageHeader, Select } from "@/components/ui";

type Created = { id: string; temporaryPassword: string | null };

export default function NewUser() {
  const [own, setOwn] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const create = useWrite((body: Record<string, unknown>) => api<Created>("/users", { method: "POST", json: body }), [["users"], ["overview"]]);
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const prefs: Record<string, unknown> = {};
    if (f.get("module")) prefs.module = f.get("module");
    if (f.get("target")) prefs.target = Number(f.get("target"));
    if (f.get("exam")) prefs.exam = f.get("exam");
    create.mutate(
      {
        name: f.get("name"),
        email: f.get("email"),
        role: f.get("role"),
        status: f.get("disabled") ? "disabled" : "active",
        ...(own ? { password: f.get("password") } : {}),
        ...(Object.keys(prefs).length ? { preferences: prefs } : {}),
      },
      { onSuccess: setCreated },
    );
  }
  if (created)
    return (
      <>
        <PageHeader title="Account created" back={{ href: "/users", label: "Users" }} />
        <Card>
          <div className="flex max-w-xl flex-col gap-4">
            {created.temporaryPassword ? <OneTimeSecret value={created.temporaryPassword} /> : <p className="text-sm">The account uses the password you entered.</p>}
            <p className="text-sm text-ink-muted">Every published textbook, course and question is available to the new account straight away. There are no per-book permissions.</p>
            <div className="flex gap-2">
              <LinkButton href={`/users/${created.id}`} variant="primary">Open account</LinkButton>
              <Button onClick={() => setCreated(null)}>Create another</Button>
            </div>
          </div>
        </Card>
      </>
    );
  return (
    <>
      <PageHeader title="New learner" lede="Creates a family account in the learner app." back={{ href: "/users", label: "Users" }} />
      <Card>
        <form method="post" onSubmit={submit} className="grid grid-cols-1 max-w-2xl gap-4 sm:grid-cols-2">
          <Field label="Display name">{(id) => <Input id={id} name="name" required maxLength={100} autoComplete="off" />}</Field>
          <Field label="Email (sign-in name)">{(id) => <Input id={id} name="email" type="email" required autoComplete="off" />}</Field>
          <Field label="Role" hint="Owners can also use this portal.">
            {(id, by) => (
              <Select id={id} name="role" defaultValue="learner" aria-describedby={by}>
                <option value="learner">Learner</option>
                <option value="owner">Owner</option>
              </Select>
            )}
          </Field>
          <Field label="IELTS module (optional)">
            {(id) => (
              <Select id={id} name="module" defaultValue="">
                <option value="">Not set</option>
                <option value="Academic">Academic</option>
                <option value="General Training">General Training</option>
              </Select>
            )}
          </Field>
          <Field label="Target band (optional)">{(id) => <Input id={id} name="target" type="number" min={0} max={9} step={0.5} />}</Field>
          <Field label="Exam date (optional)">{(id) => <Input id={id} name="exam" type="date" />}</Field>
          <div className="sm:col-span-2 flex flex-col gap-2">
            <Check label="Set the first password myself (otherwise a temporary one is generated)" checked={own} onChange={(e) => setOwn(e.target.checked)} />
            {own ? (
              <Field label="Password" hint="10 to 128 characters.">
                {(id, by) => <Input id={id} name="password" type="password" minLength={10} maxLength={128} required autoComplete="new-password" aria-describedby={by} />}
              </Field>
            ) : null}
            <Check name="disabled" label="Create as disabled (cannot sign in yet)" />
          </div>
          <p className="sm:col-span-2 text-xs text-ink-muted">A new learner has every learning feature at once, AI included. Nothing has to be switched on for the account.</p>
          <div className="sm:col-span-2">
            <ErrorBox error={create.error} />
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" variant="primary" busy={create.isPending}>
              Create account
            </Button>
          </div>
        </form>
      </Card>
    </>
  );
}
