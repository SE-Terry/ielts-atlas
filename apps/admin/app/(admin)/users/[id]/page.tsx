"use client";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { api, fmt, qs, useApi, useWrite } from "@/lib/api";
import { Answer } from "@/components/requests";
import { Button, Card, Check, Dialog, ErrorBox, Field, Input, Loading, Notice, OneTimeSecret, PageHeader, Pill, Select, Stat, Status, Table, td } from "@/components/ui";

type Detail = {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  status_changed: string | null;
  created: string;
  last: string | null;
  preferences: { module?: string; target?: number; exam?: string };
  ai_mode: string | null;
  cloud_consent_at: string | null;
  ai: { eligible: boolean; writing: boolean; speaking: boolean; tutor: boolean; enrichment: boolean };
  history: Record<string, number>;
};
type Audit = { items: { id: number; at: string; actor_label: string; action: string; outcome: string }[] };

export default function UserPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const u = useApi<Detail>(["user", id], `/users/${id}`);
  const log = useApi<Audit>(["audit", id], `/audit${qs({ target: id, limit: 10 })}`);
  const keys = [["user", id], ["users"], ["audit", id], ["overview"]];
  const save = useWrite((b: Record<string, unknown>) => api(`/users/${id}`, { method: "PATCH", json: b }), keys);
  const status = useWrite((s: string) => api(`/users/${id}/status`, { method: "POST", json: { status: s } }), keys);
  const reset = useWrite((b: { password?: string }) => api<{ temporaryPassword: string | null }>(`/users/${id}/password`, { method: "POST", json: b }), keys);
  const revoke = useWrite(() => api<{ revoked: number }>(`/users/${id}/sessions/revoke`, { method: "POST", json: {} }), keys);
  const remove = useWrite((b: Record<string, unknown>) => api(`/users/${id}`, { method: "DELETE", json: b }), [["users"], ["overview"]]);
  const [dialog, setDialog] = useState<null | "password" | "delete" | "status">(null);
  const [nextStatus, setNextStatus] = useState("disabled");
  const [secret, setSecret] = useState<string | null>(null);
  const [own, setOwn] = useState(false);
  if (u.isPending) return <Loading />;
  if (u.isError) return <ErrorBox error={u.error} retry={() => u.refetch()} />;
  const d = u.data;
  const h = d.history;
  const pending = d.status === "pending";
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const preferences: Record<string, unknown> = { ...d.preferences };
    for (const k of ["module", "exam"] as const) {
      const v = String(f.get(k) ?? "");
      if (v) preferences[k] = v;
      else delete preferences[k];
    }
    const t = String(f.get("target") ?? "");
    if (t) preferences.target = Number(t);
    else delete preferences.target;
    save.mutate({ name: f.get("name"), email: f.get("email"), role: f.get("role"), preferences });
  }
  return (
    <>
      <PageHeader
        title={d.name}
        lede={
          <span className="flex flex-wrap items-center gap-2">
            {d.email} {pending ? <Pill tone="warn" dot>Waiting for approval</Pill> : <Status value={d.status} />} {d.role === "owner" ? <Pill tone="ai">Owner</Pill> : null}
          </span>
        }
        back={{ href: "/users", label: "Users" }}
        actions={pending ? <Answer person={d} onDeclined={() => router.replace("/users")} /> : (
          <>
            <Button onClick={() => setDialog("password")}>Reset password</Button>
            <Button busy={revoke.isPending} onClick={() => revoke.mutate(undefined)}>
              Sign out everywhere
            </Button>
            {d.status === "active" ? (
              <Button variant="danger" onClick={() => setDialog("status")}>
                Disable or archive
              </Button>
            ) : (
              <Button variant="primary" busy={status.isPending} onClick={() => status.mutate("active")}>
                Restore access
              </Button>
            )}
          </>
        )}
      />
      <div className="flex flex-col gap-3">
        {pending ? <Notice>Asked for this account on {fmt.time(d.created)}. They cannot sign in until you approve it. You can correct the name or the email first.</Notice> : null}
        <ErrorBox error={status.error ?? revoke.error ?? reset.error} />
        {revoke.data ? <Notice>{revoke.data.revoked} session(s) ended.</Notice> : null}
      </div>
      <div className="mt-3 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="Account">
          <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2" key={`${d.name}${d.email}${d.role}`}>
            <Field label="Display name">{(fid) => <Input id={fid} name="name" defaultValue={d.name} required />}</Field>
            <Field label="Email (sign-in name)" hint="Changing it signs the learner out.">
              {(fid, by) => <Input id={fid} name="email" type="email" defaultValue={d.email} required aria-describedby={by} />}
            </Field>
            <Field label="Role" hint="The last active owner cannot be demoted.">
              {(fid, by) => (
                <Select id={fid} name="role" defaultValue={d.role} aria-describedby={by}>
                  <option value="learner">Learner</option>
                  <option value="owner">Owner</option>
                </Select>
              )}
            </Field>
            <Field label="IELTS module">
              {(fid) => (
                <Select id={fid} name="module" defaultValue={d.preferences.module ?? ""}>
                  <option value="">Not set</option>
                  <option value="Academic">Academic</option>
                  <option value="General Training">General Training</option>
                </Select>
              )}
            </Field>
            <Field label="Target band">{(fid) => <Input id={fid} name="target" type="number" min={0} max={9} step={0.5} defaultValue={d.preferences.target ?? ""} />}</Field>
            <Field label="Exam date">{(fid) => <Input id={fid} name="exam" type="date" defaultValue={d.preferences.exam ?? ""} />}</Field>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
              <Button type="submit" variant="primary" busy={save.isPending}>
                Save changes
              </Button>
              {save.isSuccess ? <span role="status" className="text-sm text-correct">Saved</span> : null}
            </div>
            <div className="sm:col-span-2">
              <ErrorBox error={save.error} />
            </div>
          </form>
        </Card>
        <div className="flex flex-col gap-5">
          <Card title="Study history (kept when disabled)">
            <div className="grid grid-cols-3 gap-1">
              <Stat label="Practices" value={h.practices} />
              <Stat label="Submissions" value={h.submissions} />
              <Stat label="AI assessments" value={h.assessments} />
              <Stat label="Recordings" value={h.recordings} />
              <Stat label="Word cards" value={h.cards} />
              <Stat label="Reviews" value={h.reviews} />
              <Stat label="Bookmarks" value={h.bookmarks} />
              <Stat label="Workbooks" value={h.workbooks} />
              <Stat label="Notes" value={h.notes} />
            </div>
            <p className="mt-2 px-2 text-xs text-ink-muted">
              Created {fmt.date(d.created)} · last activity {fmt.ago(d.last)} · {h.sessions} open session(s)
            </p>
          </Card>
          <Card title="AI features">
            <p className="text-sm">
              {d.ai.eligible ? (
                <>
                  On, as for every learner. Writing {d.ai.writing ? "on" : "off"}, Speaking {d.ai.speaking ? "on" : "off"}, Tutor {d.ai.tutor ? "on" : "off"}.
                </>
              ) : (
                "Off: AI is switched off on the server, or limited to chosen accounts there."
              )}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Learner's chosen review mode: {d.ai_mode ?? "default"} · cloud consent {d.cloud_consent_at ? fmt.date(d.cloud_consent_at) : "not given"}. AI is switched on or off for
              everybody on the server, not for one account.
            </p>
          </Card>
          <Card title="Recent admin actions">
            {log.data?.items.length ? (
              <Table caption="Recent admin actions on this account" className="shadow-none">
                <tbody>
                  {log.data.items.map((a) => (
                    <tr key={a.id}>
                      <td className={td}>{a.action}</td>
                      <td className={td}>
                        <Status value={a.outcome} />
                      </td>
                      <td className={td}>{fmt.time(a.at)}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <p className="text-sm text-ink-muted">None yet.</p>
            )}
          </Card>
          {d.status !== "active" && !pending && d.role !== "owner" ? (
            <Card title="Permanent deletion">
              <p className="text-sm text-ink-muted">Removes the account and all of its study history. Usually archiving is enough.</p>
              <Button variant="danger" className="mt-3" onClick={() => setDialog("delete")}>
                Delete permanently…
              </Button>
            </Card>
          ) : null}
        </div>
      </div>

      <Dialog
        open={dialog === "status"}
        onClose={() => setDialog(null)}
        title="Disable or archive"
        footer={
          <>
            <Button onClick={() => setDialog(null)}>Cancel</Button>
            <Button variant="danger" busy={status.isPending} onClick={() => status.mutate(nextStatus, { onSuccess: () => setDialog(null) })}>
              {nextStatus === "archived" ? "Archive account" : "Disable account"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-sm">
          <p>The learner is signed out and cannot sign in. All study history stays and returns if you restore access.</p>
          <Field label="New status">
            {(fid) => (
              <Select id={fid} value={nextStatus} onChange={(e) => setNextStatus(e.target.value)}>
                <option value="disabled">Disabled (temporary)</option>
                <option value="archived">Archived (no longer in the family)</option>
              </Select>
            )}
          </Field>
          <ErrorBox error={status.error} />
        </div>
      </Dialog>

      <Dialog
        open={dialog === "password"}
        onClose={() => {
          setDialog(null);
          setSecret(null);
          reset.reset();
        }}
        title="Reset password"
        footer={
          secret ? (
            <Button onClick={() => { setDialog(null); setSecret(null); reset.reset(); }}>Done</Button>
          ) : (
            <>
              <Button onClick={() => setDialog(null)}>Cancel</Button>
              <Button
                variant="primary"
                busy={reset.isPending}
                onClick={() => {
                  const input = document.getElementById("own-password") as HTMLInputElement | null;
                  reset.mutate(own && input ? { password: input.value } : {}, { onSuccess: (r) => setSecret(r.temporaryPassword ?? "") });
                }}
              >
                Reset password
              </Button>
            </>
          )
        }
      >
        {secret !== null ? (
          secret ? <OneTimeSecret value={secret} /> : <Notice>The password was changed to the one you entered.</Notice>
        ) : (
          <div className="flex flex-col gap-3 text-sm">
            <p>The old password stops working and every open session ends. Study history is not affected.</p>
            <Check label="Choose the new password myself" checked={own} onChange={(e) => setOwn(e.target.checked)} />
            {own ? <Field id="own-password" label="New password" hint="10 to 128 characters.">{(fid, by) => <Input id={fid} type="password" minLength={10} autoComplete="new-password" aria-describedby={by} />}</Field> : null}
            <ErrorBox error={reset.error} />
          </div>
        )}
      </Dialog>

      <Dialog
        open={dialog === "delete"}
        onClose={() => setDialog(null)}
        title="Delete account permanently"
        footer={
          <>
            <Button onClick={() => setDialog(null)}>Cancel</Button>
            <Button
              variant="danger"
              busy={remove.isPending}
              onClick={() => {
                const email = (document.getElementById("confirm-email") as HTMLInputElement).value;
                remove.mutate({ confirmEmail: email, acknowledgeHistory: true }, { onSuccess: () => router.replace("/users") });
              }}
            >
              Delete forever
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-sm">
          <Notice tone="warn">
            This cannot be undone. It removes {h.practices} practices, {h.submissions} submissions, {h.assessments} assessments, {h.recordings} recordings, {h.cards} word cards, {h.workbooks} Workbooks and {h.notes} notes.
          </Notice>
          <Field id="confirm-email" label={`Type ${d.email} to confirm`}>{(fid) => <Input id={fid} autoComplete="off" />}</Field>
          <ErrorBox error={remove.error} />
        </div>
      </Dialog>
    </>
  );
}
