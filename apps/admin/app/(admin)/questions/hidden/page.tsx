"use client";
import Link from "next/link";
import { useState } from "react";
import { api, fmt, useApi, useWrite } from "@/lib/api";
import { Editor } from "@/components/catalog-editor";
import { KindTabs } from "@/components/kind-tabs";
import { Button, Card, Dialog, Empty, ErrorBox, Field, Loading, PageHeader, Pill, Select, Table, td, th } from "@/components/ui";

type State = "hidden" | "repaired" | "withdrawn";
type Item = {
  /** The hidden record itself; `id` is what the editor opens, which for Reading and Listening is its section. */
  row: string;
  id: string;
  kind: string;
  area: string;
  source: string;
  text: string;
  problem: string;
  usable: boolean;
  state: State;
};
type Coverage = { datasets: { area: string; unit: string; total: number; ready: number }[]; items: Item[] };

const views = [
  ["open", "Still to fix"],
  ["usable", "Looks complete"],
  ["work", "Needs correcting"],
  ["done", "Decided, waiting to publish"],
] as const;
type View = (typeof views)[number][0];
const inView = (i: Item, view: View) => {
  if (view === "done") return i.state !== "hidden";
  return i.state === "hidden" && (view === "open" || i.usable === (view === "usable"));
};
const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n).replace(/\s\S*$/, "")}…` : t);

/** One line, to name the buttons of a row. */
const brief = (t: string) => clip(t.replace(/\s+/g, " "), 60);

export default function CoveragePage() {
  const c = useApi<Coverage>(["catalog-coverage"], "/catalog-coverage");
  const [area, setArea] = useState("");
  const [view, setView] = useState<View>("open");
  const [open, setOpen] = useState<Item | null>(null);
  const accept = useWrite(
    (i: Item) => api("/catalog-edits", { method: "POST", json: { op: "update", kind: "prompt", entity: i.id, changes: { ready: true }, note: "Complete as it is" } }),
    [["catalog-coverage"], ["catalog-revision"], ["catalog"], ["overview"]],
  );
  if (c.isPending || c.isError)
    return (
      <>
        <Header />
        {c.isPending ? <Loading /> : <ErrorBox error={c.error} retry={() => c.refetch()} />}
      </>
    );
  const { datasets, items } = c.data;
  const inArea = items.filter((i) => !area || i.area === area);
  // The quick decisions come first.
  const shown = inArea.filter((i) => inView(i, view)).sort((a, b) => Number(b.usable) - Number(a.usable));
  const decided = items.filter((i) => i.state !== "hidden").length;
  return (
    <>
      <Header />
      <Table caption="What learners can use, by dataset">
        <thead>
          <tr>
            <th className={th}>Dataset</th>
            <th className={`${th} text-right`}>Hidden</th>
            <th className={`${th} text-right`}>Shown to learners</th>
            <th className={`${th} text-right`}>In the catalogue</th>
          </tr>
        </thead>
        <tbody>
          {datasets.map((d) => (
            <tr key={d.area}>
              <td className={td}>
                <span className="font-semibold">{d.area}</span>
                <span className="block text-xs text-ink-muted">{d.unit}</span>
              </td>
              <td className={`${td} text-right tabular-nums`}>{d.total > d.ready ? <Pill tone="warn">{fmt.n(d.total - d.ready)}</Pill> : 0}</td>
              <td className={`${td} text-right tabular-nums`}>
                {fmt.n(d.ready)}
                <span className="block text-xs text-ink-muted">{d.total ? `${Math.floor((d.ready / d.total) * 1000) / 10}%` : "—"}</span>
              </td>
              <td className={`${td} text-right tabular-nums`}>{fmt.n(d.total)}</td>
            </tr>
          ))}
        </tbody>
      </Table>

      <Card
        className="mt-5"
        title={`Fix list (${items.length - decided} still to fix)`}
        actions={
          <Link className="tap text-sm font-semibold text-primary-ink hover:underline" href="/questions/revision">
            {decided ? `Publish ${decided} decided` : "Publish revision"}
          </Link>
        }
      >
        <p className="mb-3 text-sm text-ink-muted">Learners do not see these. Correct one, or mark it ready if it is complete, then publish a revision to show it.</p>
        <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Dataset">
            {(id) => (
              <Select id={id} value={area} onChange={(e) => setArea(e.target.value)}>
                <option value="">All ({items.length})</option>
                {datasets
                  .filter((d) => d.total > d.ready)
                  .map((d) => (
                    <option key={d.area} value={d.area}>
                      {d.area} ({d.total - d.ready})
                    </option>
                  ))}
              </Select>
            )}
          </Field>
          <Field label="Show">
            {(id) => (
              <Select id={id} value={view} onChange={(e) => setView(e.target.value as View)}>
                {views.map(([k, label]) => (
                  <option key={k} value={k}>
                    {label} ({inArea.filter((i) => inView(i, k)).length})
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <ErrorBox error={accept.error} />
        {shown.length ? (
          <Table caption="Questions learners cannot see" className="shadow-none">
            <thead>
              <tr>
                <th className={th}>Question</th>
                <th className={th}>Why it is hidden</th>
                <th className={th}>Decision</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((i) => (
                <tr key={i.row}>
                  <td className={`${td} min-w-64`}>
                    <span className="block text-xs text-ink-muted">{i.area}</span>
                    <span className="block whitespace-pre-line">{clip(i.text, 900)}</span>
                  </td>
                  <td className={`${td} min-w-48`}>{i.problem}</td>
                  <td className={td}>
                    <span className="flex flex-wrap items-center gap-2">
                      {i.state === "repaired" ? <Pill tone="good">Will be shown</Pill> : i.state === "withdrawn" ? <Pill>Will be removed</Pill> : null}
                      <Button onClick={() => setOpen(i)} aria-label={`Edit: ${brief(i.text)}`}>
                        Edit
                      </Button>
                      {i.usable && i.state === "hidden" ? (
                        <Button variant="primary" busy={accept.isPending && accept.variables?.id === i.id} onClick={() => accept.mutate(i)} aria-label={`Mark ready: ${brief(i.text)}`}>
                          Mark ready
                        </Button>
                      ) : null}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <Empty title={items.length ? "Nothing in this view" : "Nothing is hidden"}>{items.length ? "Choose another dataset or view." : "Learners can use every question in the catalogue."}</Empty>
        )}
      </Card>
      <Dialog open={!!open} onClose={() => setOpen(null)} title="Edit item" wide>
        {open ? (
          <>
            <p className="mb-3 text-sm">{open.problem}</p>
            <Editor kind={open.kind} id={open.id} />
          </>
        ) : null}
      </Dialog>
    </>
  );
}

const Header = () => (
  <>
    <PageHeader title="Question bank" lede="How much of each dataset learners can use, and what keeps the rest hidden." />
    <KindTabs active="hidden" />
  </>
);
