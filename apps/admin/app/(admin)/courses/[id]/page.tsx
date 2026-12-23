"use client";
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, useApi, useWrite } from "@/lib/api";
import { Button, Card, Check, Dialog, ErrorBox, Field, Input, Loading, Notice, PageHeader, Pill, Select, Textarea, cx } from "@/components/ui";

/** Supported activity kinds: exactly the existing Workbook schema (packages/contracts/learn.ts). */
const KINDS = ["single", "multiple", "tfng", "ynng", "blank", "completion", "matching", "ordering", "short", "formation", "error", "correction", "vocabulary", "grammar", "writing", "speaking", "reflection", "listening", "reading"] as const;
const SELF = new Set(["writing", "speaking", "reflection"]);
const CHOICE = new Set(["single", "tfng", "ynng", "multiple", "ordering", "matching"]);

type Activity = { id: string; title: string; skill: string; kind: string; prompt: string; learn: string; example: string; hint: string; explanation: string; options?: string[]; answers?: string[]; audio?: string; word?: string; optional?: boolean; practice?: string };
type Lesson = { id: string; title: string; activities: Activity[] };
type Unit = { id: string; title: string; lessons: Lesson[] };
type Body = { id: string; title: string; series: string; description: string; version: number; level: string; band: string; skills: string[]; objectives: string[]; minutes: number; prerequisites: string[]; source: string; units: Unit[] };
type Course = { id: string; version: number; body: Body; versions: { version: number; published: boolean; learners: number; attempts: number }[] };

function move<T>(list: T[], i: number, by: number) {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

export default function CourseEditor() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [version, setVersion] = useState<number | undefined>();
  const c = useApi<Course>(["course", id, version], `/courses/${id}${version ? `?version=${version}` : ""}`);
  const [body, setBody] = useState<Body | null>(null);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState<Activity | null>(null);
  const [copying, setCopying] = useState(false);
  const [withdraw, setWithdraw] = useState<{ version: number; learners: number } | null>(null);
  useEffect(() => {
    if (c.data) {
      setBody(structuredClone(c.data.body));
      setDirty(false);
    }
  }, [c.data]);
  const keys = [["course", id], ["courses"], ["overview"]];
  const save = useWrite((b: Body) => api<{ version: number }>(`/courses/${id}/versions`, { method: "POST", json: { body: b, basedOn: c.data?.versions[0]?.version ?? null } }), keys);
  const check = useWrite((b: Body) => api<{ units: number; lessons: number; activities: number; scored: number; selfReview: number }>(`/courses/${id}/validate`, { method: "POST", json: { body: b } }));
  const publish = useWrite((p: { version: number; published: boolean; acknowledgeLearners?: boolean }) => api(`/courses/${id}/versions/${p.version}/publication`, { method: "POST", json: { published: p.published, acknowledgeLearners: p.acknowledgeLearners } }), keys);
  const duplicate = useWrite((p: { newId: string; b: Body }) => api(`/courses/${p.newId}/versions`, { method: "POST", json: { body: { ...p.b, id: p.newId, title: `${p.b.title} (copy)` }, basedOn: null } }), [["courses"]]);
  if (c.isPending || !body) return <Loading />;
  if (c.isError) return <ErrorBox error={c.error} retry={() => c.refetch()} />;
  const update = (fn: (b: Body) => void) => {
    const next = structuredClone(body);
    fn(next);
    setBody(next);
    setDirty(true);
  };
  const latest = c.data.versions[0];
  const viewing = c.data.versions.find((v) => v.version === c.data.version);
  return (
    <>
      <PageHeader
        title={body.title}
        lede={
          <span className="flex flex-wrap items-center gap-2">
            Viewing version {c.data.version} {viewing?.published ? <Pill tone="good">Published</Pill> : <Pill tone="warn">Draft</Pill>}
            {c.data.version !== latest.version ? <Pill tone="info">Newer version {latest.version} exists</Pill> : null}
          </span>
        }
        back={{ href: "/courses", label: "Courses" }}
        actions={
          <>
            <Button busy={check.isPending} onClick={() => check.mutate(body)}>Check</Button>
            <Button onClick={() => setCopying(true)}>
              <Copy aria-hidden className="size-4" /> Duplicate
            </Button>
            <Button variant="primary" disabled={!dirty} busy={save.isPending} onClick={() => save.mutate(body, { onSuccess: (r) => setVersion(r.version) })}>
              Save as version {latest.version + 1}
            </Button>
          </>
        }
      />
      <div className="mb-4 flex flex-col gap-2">
        <ErrorBox error={save.error ?? check.error ?? publish.error ?? duplicate.error} />
        {check.data ? (
          <Notice>
            Valid: {check.data.units} unit(s), {check.data.lessons} lesson(s), {check.data.activities} activities ({check.data.scored} scored against a key, {check.data.selfReview} self-review).
          </Notice>
        ) : null}
        {dirty ? <Notice tone="warn">Unsaved changes. Saving creates a draft; learners see nothing until you publish it.</Notice> : null}
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex flex-col gap-4">
          <Card title="Course">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Title">{(f) => <Input id={f} value={body.title} onChange={(e) => update((b) => { b.title = e.target.value; })} />}</Field>
              <Field label="Level">{(f) => <Input id={f} value={body.level} onChange={(e) => update((b) => { b.level = e.target.value; })} />}</Field>
              <Field label="Band">{(f) => <Input id={f} value={body.band} onChange={(e) => update((b) => { b.band = e.target.value; })} />}</Field>
              <Field label="Minutes">{(f) => <Input id={f} type="number" min={1} value={body.minutes} onChange={(e) => update((b) => { b.minutes = Number(e.target.value); })} />}</Field>
              <div className="sm:col-span-2">
                <Field label="Description">{(f) => <Textarea id={f} rows={2} value={body.description} onChange={(e) => update((b) => { b.description = e.target.value; })} />}</Field>
              </div>
              <Field label="Objectives (one per line)">{(f) => <Textarea id={f} rows={3} value={body.objectives.join("\n")} onChange={(e) => update((b) => { b.objectives = lines(e.target.value); })} />}</Field>
              <Field label="Skills (one per line)">{(f) => <Textarea id={f} rows={3} value={body.skills.join("\n")} onChange={(e) => update((b) => { b.skills = lines(e.target.value); })} />}</Field>
            </div>
          </Card>
          {body.units.map((u, ui) => (
            <Card
              key={u.id}
              title={`Unit ${ui + 1}`}
              actions={
                <span className="flex gap-1">
                  <IconButton label="Move unit up" onClick={() => update((b) => { b.units = move(b.units, ui, -1); })} icon={ArrowUp} />
                  <IconButton label="Move unit down" onClick={() => update((b) => { b.units = move(b.units, ui, 1); })} icon={ArrowDown} />
                  <IconButton label="Remove unit" disabled={body.units.length === 1} onClick={() => update((b) => { b.units.splice(ui, 1); })} icon={Trash2} />
                </span>
              }
            >
              <Field label="Unit title">{(f) => <Input id={f} value={u.title} onChange={(e) => update((b) => { b.units[ui].title = e.target.value; })} />}</Field>
              {u.lessons.map((l, li) => (
                <div key={l.id} className="mt-4 rounded-lg border border-rule p-3">
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="min-w-48 flex-1">
                      <Field label={`Lesson ${li + 1}`}>{(f) => <Input id={f} value={l.title} onChange={(e) => update((b) => { b.units[ui].lessons[li].title = e.target.value; })} />}</Field>
                    </div>
                    <IconButton label="Move lesson up" onClick={() => update((b) => { b.units[ui].lessons = move(b.units[ui].lessons, li, -1); })} icon={ArrowUp} />
                    <IconButton label="Move lesson down" onClick={() => update((b) => { b.units[ui].lessons = move(b.units[ui].lessons, li, 1); })} icon={ArrowDown} />
                    <IconButton label="Remove lesson" disabled={u.lessons.length === 1} onClick={() => update((b) => { b.units[ui].lessons.splice(li, 1); })} icon={Trash2} />
                  </div>
                  <ol className="mt-3 flex flex-col gap-3">
                    {l.activities.map((a, ai) => (
                      <li key={a.id}>
                        <ActivityEditor
                          a={a}
                          onChange={(next) => update((b) => { b.units[ui].lessons[li].activities[ai] = next; })}
                          onMove={(by) => update((b) => { b.units[ui].lessons[li].activities = move(b.units[ui].lessons[li].activities, ai, by); })}
                          onRemove={l.activities.length > 1 ? () => update((b) => { b.units[ui].lessons[li].activities.splice(ai, 1); }) : undefined}
                          onPreview={() => setPreview(a)}
                        />
                      </li>
                    ))}
                  </ol>
                  <Button
                    className="mt-3"
                    onClick={() =>
                      update((b) => {
                        const n = Date.now().toString(36);
                        b.units[ui].lessons[li].activities.push({ id: `${l.id}-a${n}`.slice(0, 80), title: "New activity", skill: "reading", kind: "reflection", prompt: "Prompt", learn: "What to notice", example: "Example", hint: "Hint", explanation: "Explanation" });
                      })
                    }
                  >
                    <Plus aria-hidden className="size-4" /> Activity
                  </Button>
                </div>
              ))}
              <Button
                className="mt-3"
                onClick={() =>
                  update((b) => {
                    const n = Date.now().toString(36);
                    const lid = `${u.id}-l${n}`.slice(0, 70);
                    b.units[ui].lessons.push({ id: lid, title: "New lesson", activities: [{ id: `${lid}-a1`, title: "Reflect", skill: "reading", kind: "reflection", prompt: "Prompt", learn: "What to notice", example: "Example", hint: "Hint", explanation: "Explanation" }] });
                  })
                }
              >
                <Plus aria-hidden className="size-4" /> Lesson
              </Button>
            </Card>
          ))}
          <Button
            onClick={() =>
              update((b) => {
                const n = Date.now().toString(36);
                const uid = `${b.id}-u${n}`.slice(0, 60);
                b.units.push({ id: uid, title: "New unit", lessons: [{ id: `${uid}-l1`, title: "New lesson", activities: [{ id: `${uid}-l1-a1`, title: "Reflect", skill: "reading", kind: "reflection", prompt: "Prompt", learn: "What to notice", example: "Example", hint: "Hint", explanation: "Explanation" }] }] });
              })
            }
          >
            <Plus aria-hidden className="size-4" /> Unit
          </Button>
        </div>
        <div className="flex flex-col gap-4">
          <Card title="Versions">
            <ul className="flex flex-col gap-2 text-sm">
              {c.data.versions.map((v) => (
                <li key={v.version} className={cx("rounded-lg border p-2", v.version === c.data.version ? "border-primary" : "border-rule")}>
                  <div className="flex items-center justify-between gap-2">
                    <button type="button" className="tap cursor-pointer font-semibold text-primary-ink hover:underline" onClick={() => setVersion(v.version)}>
                      Version {v.version}
                    </button>
                    {v.published ? <Pill tone="good">Published</Pill> : <Pill tone="warn">Draft</Pill>}
                  </div>
                  <p className="text-xs text-ink-muted">
                    {v.learners} learner(s) · {v.attempts} attempt(s)
                  </p>
                  <Button
                    className="mt-1.5 w-full"
                    variant={v.published ? "danger" : "primary"}
                    busy={publish.isPending && publish.variables?.version === v.version}
                    onClick={() => (v.published && v.learners ? setWithdraw({ version: v.version, learners: v.learners }) : publish.mutate({ version: v.version, published: !v.published }))}
                  >
                    {v.published ? "Withdraw" : "Publish"}
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
      <Dialog open={copying} onClose={() => setCopying(false)} title="Duplicate course">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const newId = String(new FormData(e.currentTarget).get("id"));
            duplicate.mutate({ newId, b: body }, { onSuccess: () => router.push(`/courses/${newId}`) });
          }}
        >
          <p className="text-sm text-ink-muted">Copies this version into a new draft course. Learner progress is not copied.</p>
          <Field label="Identifier for the copy" hint="Lowercase letters, digits and hyphens.">
            {(f, by) => <Input id={f} name="id" required pattern="[a-z][a-z0-9-]{0,79}" aria-describedby={by} />}
          </Field>
          <ErrorBox error={duplicate.error} />
          <div className="flex justify-end gap-2">
            <Button onClick={() => setCopying(false)}>Cancel</Button>
            <Button type="submit" variant="primary" busy={duplicate.isPending}>Duplicate</Button>
          </div>
        </form>
      </Dialog>
      <Dialog open={!!preview} onClose={() => setPreview(null)} title="Learner preview">
        {preview ? <ActivityPreview a={preview} /> : null}
      </Dialog>
      <Dialog
        open={!!withdraw}
        onClose={() => setWithdraw(null)}
        title={`Withdraw version ${withdraw?.version}`}
        footer={
          <>
            <Button onClick={() => setWithdraw(null)}>Cancel</Button>
            <Button variant="danger" onClick={() => withdraw && publish.mutate({ version: withdraw.version, published: false, acknowledgeLearners: true }, { onSuccess: () => setWithdraw(null) })}>
              Withdraw anyway
            </Button>
          </>
        }
      >
        <p className="text-sm">
          {withdraw?.learners} learner(s) started this version. Their Workbook disappears from the learner app until you publish it again. Their attempts stay stored.
        </p>
      </Dialog>
    </>
  );
}

function IconButton({ label, icon: Icon, ...p }: { label: string; icon: typeof Plus; onClick: () => void; disabled?: boolean }) {
  return (
    <Button aria-label={label} title={label} className="px-2" {...p}>
      <Icon aria-hidden className="size-4" />
    </Button>
  );
}

function ActivityEditor({ a, onChange, onMove, onRemove, onPreview }: { a: Activity; onChange: (a: Activity) => void; onMove: (by: number) => void; onRemove?: () => void; onPreview: () => void }) {
  const [open, setOpen] = useState(false);
  const set = (patch: Partial<Activity>) => onChange({ ...a, ...patch });
  const keyed = !SELF.has(a.kind);
  return (
    <div className="rounded-lg border border-rule bg-surface-raised">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-9 flex-1 basis-full text-left text-sm font-semibold sm:basis-0 pointer-coarse:min-h-11">
          {a.title} <span className="font-normal text-ink-muted">· {a.kind} · {a.skill}{a.optional ? " · optional" : ""}</span>
        </button>
        <Button onClick={onPreview}>Preview</Button>
        <IconButton label="Move activity up" onClick={() => onMove(-1)} icon={ArrowUp} />
        <IconButton label="Move activity down" onClick={() => onMove(1)} icon={ArrowDown} />
        {onRemove ? <IconButton label="Remove activity" onClick={onRemove} icon={Trash2} /> : null}
      </div>
      {open ? (
        <div className="grid grid-cols-1 gap-3 border-t border-rule p-3 sm:grid-cols-2">
          <Field label="Title">{(f) => <Input id={f} value={a.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
          <Field label="Type">
            {(f) => (
              <Select id={f} value={a.kind} onChange={(e) => set({ kind: e.target.value, ...(SELF.has(e.target.value) ? { answers: undefined } : { answers: a.answers ?? [] }) })}>
                {KINDS.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Skill">{(f) => <Input id={f} value={a.skill} onChange={(e) => set({ skill: e.target.value })} />}</Field>
          <Field label="Recording (track file or audio id)" hint="Listening activities need one.">{(f, by) => <Input id={f} value={a.audio ?? ""} aria-describedby={by} onChange={(e) => set({ audio: e.target.value || undefined })} />}</Field>
          <div className="sm:col-span-2">
            <Field label="Instructions and question">{(f) => <Textarea id={f} rows={4} value={a.prompt} onChange={(e) => set({ prompt: e.target.value })} />}</Field>
          </div>
          {CHOICE.has(a.kind) ? (
            <Field label="Options (one per line)">{(f) => <Textarea id={f} rows={4} value={(a.options ?? []).join("\n")} onChange={(e) => set({ options: lines(e.target.value) })} />}</Field>
          ) : null}
          {keyed ? (
            <Field label="Accepted answers (one per line)" hint={CHOICE.has(a.kind) ? "Each must be one of the options." : "Any one line is accepted."}>
              {(f, by) => <Textarea id={f} rows={4} aria-describedby={by} value={(a.answers ?? []).join("\n")} onChange={(e) => set({ answers: lines(e.target.value) })} />}
            </Field>
          ) : (
            <Notice>Self-review activity: no answer key, never scored automatically.</Notice>
          )}
          <Field label="What to learn">{(f) => <Textarea id={f} rows={2} value={a.learn} onChange={(e) => set({ learn: e.target.value })} />}</Field>
          <Field label="Worked example">{(f) => <Textarea id={f} rows={2} value={a.example} onChange={(e) => set({ example: e.target.value })} />}</Field>
          <Field label="Hint">{(f) => <Textarea id={f} rows={2} value={a.hint} onChange={(e) => set({ hint: e.target.value })} />}</Field>
          <Field label="Explanation">{(f) => <Textarea id={f} rows={2} value={a.explanation} onChange={(e) => set({ explanation: e.target.value })} />}</Field>
          <Check label="Optional (the lesson needs at least one required activity)" checked={!!a.optional} onChange={(e) => set({ optional: e.target.checked || undefined })} />
        </div>
      ) : null}
    </div>
  );
}

function ActivityPreview({ a }: { a: Activity }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-rule bg-paper p-4 text-sm">
      <p className="text-xs font-bold tracking-wide text-ink-muted uppercase">{a.skill}</p>
      <h3 className="text-lg font-bold">{a.title}</h3>
      <p className="whitespace-pre-wrap font-reading leading-relaxed">{a.prompt}</p>
      {a.options?.length ? (
        <ul className="flex flex-col gap-1.5">
          {a.options.map((o) => (
            <li key={o} className="rounded-lg border border-rule bg-surface px-3 py-2">{o}</li>
          ))}
        </ul>
      ) : SELF.has(a.kind) ? (
        <textarea disabled rows={3} className="w-full rounded-lg border border-rule bg-surface" aria-label="Learner's answer area" />
      ) : (
        <input disabled className="h-10 w-full rounded-lg border border-rule bg-surface" aria-label="Learner's answer field" />
      )}
      <details>
        <summary className="tap cursor-pointer text-primary-ink">Hint and example</summary>
        <p className="mt-1">{a.hint}</p>
        <p className="mt-1 text-ink-muted">{a.example}</p>
      </details>
    </div>
  );
}
