"use client";
import type { Practice, Skill } from "@atlas/contracts";
import { messageOf } from "@/lib/api";
import { formatDuration } from "@/lib/practice";
import { useHistory } from "@/lib/queries";
import { useSessionTitle } from "@/lib/titles";
import { useUrlState } from "@/lib/url";
import { FiledRow, markFor } from "@/components/shelf";
import { Empty, Failure, LinkButton, PageHeader, Pager, RowsSkeleton, Select, Skeleton, Tag } from "@/components/ui";

const LIMIT = 20;

export function History() {
  const { values, set, offset } = useUrlState(["skill"] as const);
  const skill = (["writing", "speaking", "reading", "listening"].includes(values.skill) ? values.skill : undefined) as Skill | undefined;
  const list = useHistory(skill, offset, LIMIT);
  return (
    <>
      <PageHeader
        title="History"
        lede="Every practice session, newest first. Open one to resume it or review your answers."
        actions={
          <div className="w-48">
            <label htmlFor="skill" className="sr-only">
              Skill
            </label>
            <Select id="skill" value={values.skill} onChange={(e) => set({ skill: e.target.value })}>
              <option value="">All skills</option>
              <option value="writing">Writing</option>
              <option value="speaking">Speaking</option>
              <option value="reading">Reading</option>
              <option value="listening">Listening</option>
            </Select>
          </div>
        }
      />
      {list.isPending ? (
        <RowsSkeleton label="Loading history" />
      ) : list.error ? (
        <Failure message={messageOf(list.error)} retry={() => list.refetch()} />
      ) : list.data.length === 0 ? (
        <Empty title={offset ? "No more sessions" : "No practice yet"} action={<LinkButton href="/">Go to Overview</LinkButton>}>
          Sessions appear here as soon as you start one.
        </Empty>
      ) : (
        <>
          <ul className="divide-y divide-rule rounded-2xl border border-rule bg-surface px-4 shadow-1 sm:px-5">
            {list.data.map((s) => (
              <Row key={s.id} session={s} />
            ))}
          </ul>
          <Pager offset={offset} limit={LIMIT} count={list.data.length} onChange={(o) => set({ offset: o })} noun="Sessions" />
        </>
      )}
    </>
  );
}

function Row({ session }: { session: Practice }) {
  const t = useSessionTitle(session);
  const when = new Date(session.started).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const took = session.finished && Date.parse(session.finished) - Date.parse(session.started) >= 60_000 ? formatDuration(Math.round((Date.parse(session.finished) - Date.parse(session.started)) / 1000)) : null;
  const state = session.exam ? (
      <Tag>Part of an exam</Tag>
    ) : session.status === "in_progress" ? (
      <Tag tone="warn">In progress</Tag>
    ) : session.status === "abandoned" ? (
      <Tag>Withdrawn</Tag>
    ) : (
      <Tag tone="ready">Completed</Tag>
    );
  return (
    <FiledRow
      mark={markFor(t.data?.mark ?? session.skill)}
      href={session.exam ? `/exams/${session.exam}` : `/practice/${session.id}`}
      title={
        t.data ? (
          <span className={session.status === "abandoned" ? "text-ink-muted line-through" : undefined}>{t.data.title}</span>
        ) : t.isError ? (
          "Material no longer in the catalogue"
        ) : (
          <Skeleton className="h-12 w-64 max-w-full sm:h-6" />
        )
      }
      detail={[t.data?.detail, when, took].filter(Boolean).join(" · ")}
      state={state}
    />
  );
}
