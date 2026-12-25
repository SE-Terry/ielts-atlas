"use client";
import * as c from "@atlas/contracts";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, messageOf, qs } from "@/lib/api";
import { formatDuration } from "@/lib/practice";
import { useSkillProgress, useVocabularyProgress } from "@/lib/queries";
import { cx, WideTable } from "@/components/ui";
import { CourseProgress } from "@/components/learn/courses";
import { Empty, Failure, LinkButton, PageHeader, SectionTitle, Skeleton } from "@/components/ui";

const skillName = { writing: "Writing", speaking: "Speaking", reading: "Reading", listening: "Listening" } as const;
const skillInk = {
  writing: { ring: "border-writing-ink/55 text-writing-ink", bar: "bg-writing" },
  speaking: { ring: "border-speaking-ink/55 text-speaking-ink", bar: "bg-speaking" },
  reading: { ring: "border-reading-ink/55 text-reading-ink", bar: "bg-reading" },
  listening: { ring: "border-listening-ink/55 text-listening-ink", bar: "bg-listening" },
} as const;
const code = { writing: "WRITE", speaking: "SPEAK", reading: "READ", listening: "LISTEN" } as const;
const DAY = 86_400_000;

async function all<T>(path: string, schema: { parse: (x: unknown) => T[] } & object, cap = 1000) {
  const out: T[] = [];
  for (let offset = 0; offset < cap; offset += 100) {
    const page = await api<T[]>(`${path}${qs({ limit: 100, offset })}`, { schema: schema as never });
    out.push(...page);
    if (page.length < 100) break;
  }
  return out;
}

function startOfWeek(t: number) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

export function Progress() {
  const skills = useSkillProgress();
  const vocab = useVocabularyProgress();
  const sessions = useQuery({ queryKey: ["history", "all-for-progress"], queryFn: () => all<c.Practice>("practice", c.practice.array()) });
  const reviews = useQuery({ queryKey: ["cards", "history", "all"], queryFn: () => all<c.ReviewHistory[number]>("vocabulary/reviews/history", c.reviewHistory, 2000) });

  const weekStart = startOfWeek(Date.now());
  const weeks = Array.from({ length: 12 }, (_, i) => weekStart - (11 - i) * 7 * DAY);
  const weekly = weeks.map((w) => {
    const minutes = (sessions.data ?? [])
      .filter((s) => s.status === "completed" && s.finished && Date.parse(s.started) >= w && Date.parse(s.started) < w + 7 * DAY)
      .reduce((n, s) => n + (Date.parse(s.finished as string) - Date.parse(s.started)) / 60000, 0);
    return { label: new Date(w).toLocaleDateString(undefined, { day: "numeric", month: "short" }), minutes: Math.round(minutes) };
  });
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 30 }, (_, i) => today.getTime() - (29 - i) * DAY);
  const daily = days.map((d) => ({
    label: new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short" }),
    reviews: (reviews.data ?? []).filter((r) => Date.parse(r.reviewed) >= d && Date.parse(r.reviewed) < d + DAY).length,
  }));
  const nothing = skills.data?.every((s) => s.started === 0) && vocab.data?.reviews === 0;

  return (
    <>
      <PageHeader title="Progress" actions={<><LinkButton href="/learning/review">Weekly review</LinkButton><LinkButton href="/workbook/history">Workbook history</LinkButton></>} lede="Built only from your own sessions and reviews. Writing and Speaking are saved, not scored, so they count time and tasks only." />
      <CourseProgress />
      {skills.error || vocab.error ? (
        <Failure message={messageOf(skills.error ?? vocab.error)} retry={() => { skills.refetch(); vocab.refetch(); }} />
      ) : !skills.data || !vocab.data ? (
        <Skeleton className="h-64" />
      ) : nothing ? (
        <Empty title="No progress to show yet" icon="info" illustration="passport-desk" action={<LinkButton href="/">Choose something to practise</LinkButton>}>
          Complete a practice session or review some words, and your totals and charts appear here.
        </Empty>
      ) : (
        <div className="space-y-12">
          <section aria-labelledby="skills" data-tour="progress-skills">
            <SectionTitle id="skills">By skill</SectionTitle>
            <ul aria-hidden className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {skills.data.map((s) => (
                <li key={s.skill} className="rounded-2xl border border-rule bg-surface p-4 shadow-1 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className={cx(
                        "grid size-12 place-items-center rounded-lg border-2 text-[0.625rem] font-extrabold tracking-[0.08em]",
                        s.completed ? cx(skillInk[s.skill].ring, "-rotate-[8deg]") : "border-dashed border-rule-strong text-ink-faint",
                      )}
                    >
                      {code[s.skill]}
                    </span>
                    <span className="text-right">
                      <span className="block text-[1.75rem] leading-none font-extrabold tracking-tight tabular-nums">{s.completed}</span>
                      <span className="text-xs text-ink-muted">completed</span>
                    </span>
                  </div>
                  <p className="mt-4 font-bold">{skillName[s.skill]}</p>
                  <p className="text-[0.8125rem] text-ink-muted">{s.seconds ? formatDuration(s.seconds) : "No time recorded"}</p>
                  {s.maximum > 0 ? (
                    <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-surface-sunk">
                      <span className={cx("block h-full rounded-full", skillInk[s.skill].bar)} style={{ width: `${(s.correct / s.maximum) * 100}%` }} />
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
            <WideTable label="Practice by skill" className="rounded-2xl border border-rule bg-surface px-4 shadow-1 sm:px-5">
              <table className="w-full border-collapse text-sm sm:min-w-[36rem] max-sm:[&_:is(th,td):nth-child(3)]:hidden">
                <thead>
                  <tr className="border-b border-rule-strong/60 text-left text-xs text-ink-muted">
                    <th scope="col" className="py-2 pr-3 font-bold">Skill</th>
                    <th scope="col" className="py-2 pr-3 text-right font-bold">Completed</th>
                    <th scope="col" className="py-2 pr-3 text-right font-bold">Time</th>
                    <th scope="col" className="py-2 pr-3 text-right font-bold">Correct answers</th>
                  </tr>
                </thead>
                <tbody>
                  {skills.data.map((s) => (
                    <tr key={s.skill} className="border-b border-rule">
                      <th scope="row" className="py-2.5 pr-3 text-left font-bold">{skillName[s.skill]}</th>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {s.completed}
                        {s.started > s.completed ? <span className="text-ink-muted"> of {s.started} started</span> : null}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{s.seconds ? formatDuration(s.seconds) : "—"}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {s.maximum > 0 ? (
                          <>
                            {s.correct} of {s.maximum}{" "}
                            <span className="text-ink-muted">({Math.round((s.correct / s.maximum) * 100)}%)</span>
                          </>
                        ) : s.skill === "writing" || s.skill === "speaking" ? (
                          <span className="text-ink-muted">Not scored</span>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </WideTable>
          </section>
          <section aria-labelledby="time" data-tour="progress-time">
            <SectionTitle id="time" aside="Completed sessions, last 12 weeks">
              Practice time per week
            </SectionTitle>
            {sessions.isPending ? <Skeleton className="h-64" /> : sessions.error ? <Failure message={messageOf(sessions.error)} /> : (
              <>
                <Chart data={weekly} dataKey="minutes" unit="min" name="Minutes practised" category="Week of" axis="Minutes" />
                <p className="mt-2 text-xs text-ink-muted">Time runs from start to submission and is rounded to whole minutes, so sessions shorter than a minute count as 0.</p>
              </>
            )}
          </section>
          <section aria-labelledby="vocab" data-tour="progress-words">
            <SectionTitle id="vocab">Vocabulary</SectionTitle>
            <dl className="mb-6 flex flex-wrap gap-x-10 gap-y-3">
              {[
                ["Words in deck", vocab.data.cards],
                ["Due now", vocab.data.due],
                ["Words reviewed", vocab.data.studied],
                ["Reviews in total", vocab.data.reviews],
              ].map(([l, v]) => (
                <div key={l} className="flex flex-col-reverse">
                  <dt className="text-xs text-ink-muted">{l}</dt>
                  <dd className="text-2xl font-extrabold tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
            {reviews.isPending ? <Skeleton className="h-64" /> : reviews.error ? <Failure message={messageOf(reviews.error)} /> : (
              <>
                <h3 className="mb-2 text-sm font-bold text-ink-muted">Reviews per day, last 30 days</h3>
                <Chart data={daily} dataKey="reviews" unit="" name="Reviews" category="Day" fill="var(--vocabulary)" />
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}

function Chart({ data, dataKey, unit, name, category, fill = "var(--chart-1)", axis }: { data: { label: string }[]; dataKey: string; unit: string; name: string; category: string; fill?: string; axis?: string }) {
  const total = data.reduce((n, d) => n + Number((d as Record<string, unknown>)[dataKey] ?? 0), 0);
  if (!total)
    return (
      <p className="rounded-2xl border border-dashed border-rule-strong/60 bg-surface/60 px-5 py-6 text-sm text-ink-muted">
        Nothing to draw yet. The chart appears once there is something to count.
      </p>
    );
  return (
    <figure className="min-w-0 rounded-2xl border border-rule bg-surface p-4 shadow-1 sm:p-5">
      <div className="h-64 w-full" role="img" aria-label={`${name}: bar chart, ${total} in total. A table version follows.`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }} barCategoryGap={2}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--rule-strong)" }} tick={{ fill: "var(--ink-muted)", fontSize: 12 }} interval="preserveStartEnd" minTickGap={16} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "var(--ink-muted)", fontSize: 12 }} width={44} label={axis ? { value: axis, angle: -90, position: "insideLeft", fill: "var(--ink-muted)", fontSize: 12 } : undefined} />
            <Tooltip
              cursor={{ fill: "var(--primary-tint)", opacity: 0.6 }}
              contentStyle={{ background: "var(--surface-raised)", border: "1px solid var(--rule-strong)", borderRadius: 10, color: "var(--ink)", fontSize: 13 }}
              labelStyle={{ color: "var(--ink-muted)" }}
              formatter={(v) => [`${v}${unit ? ` ${unit}` : ""}`, name]}
              labelFormatter={(l) => `${category} ${l}`}
            />
            <Bar dataKey={dataKey} fill={fill} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-sm">
        <summary className="inline-flex min-h-10 cursor-pointer items-center text-primary-ink">Show as a table</summary>
        <table className="mt-2 w-full max-w-md text-sm">
          <thead>
            <tr className="text-left text-xs text-ink-muted">
              <th scope="col" className="py-1 font-bold">{category}</th>
              <th scope="col" className="py-1 text-right font-bold">{name}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.label} className="border-t border-rule">
                <td className="py-1">{d.label}</td>
                <td className="py-1 text-right tabular-nums">{String((d as Record<string, unknown>)[dataKey])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

