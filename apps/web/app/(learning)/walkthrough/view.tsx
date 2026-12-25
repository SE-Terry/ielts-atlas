"use client";
import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, cx, PageHeader, Tag } from "@/components/ui";
import { useWalkthrough } from "@/components/walkthrough/provider";
import { api, messageOf } from "@/lib/api";
import { useCompanion } from "@/lib/companion";
import { useAIPreferences, useMe } from "@/lib/queries";
import { markKey, type Marks, readMarks } from "@/lib/walkthrough/marks";
import { offered, type Section, type Tour, tourForPath } from "@/lib/walkthrough/tours";

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

export function Walkthrough() {
  const walk = useWalkthrough();
  const me = useMe();
  const key = me.data ? markKey(me.data.email) : null;
  const companion = useCompanion();
  const ai = useAIPreferences();
  const sections = offered({ tutor: companion.tutor, speakingAudio: companion.on && Boolean(ai.data?.speakingAudio) });
  const [seen, setSeen] = useState<Marks>({});
  const [last, setLast] = useState<{ tour: Tour; path: string } | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);

  useEffect(() => {
    if (key) setSeen(readMarks(key));
  }, [key]);
  // Come back to the place in the list where the learner left it, and offer the page they came from.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the screen opens
  useEffect(() => {
    const back = walk.back();
    if (back) {
      const button = document.getElementById(`start-${back}`);
      button?.scrollIntoView({ block: "center", behavior: "instant" });
      button?.focus({ preventScroll: true });
    }
    const path = walk.last();
    const tour = path ? tourForPath(path) : undefined;
    if (path && tour) setLast({ tour, path });
  }, []);

  async function start(tour: Tour) {
    if (!key || opening) return;
    setOpening(tour.id);
    setProblem(null);
    try {
      const path = tour.find ? await tour.find.path((p) => api(p)) : tour.pages[0];
      if (path) return walk.start({ tour, path, from: "hub", key });
      setProblem({ id: tour.id, text: tour.find?.none ?? "There is nothing to show yet." });
    } catch (e) {
      setProblem({ id: tour.id, text: messageOf(e) });
    }
    setOpening(null);
  }

  return (
    <>
      <PageHeader title="Walkthrough" lede="Short tours of every screen in Atlas. Each one takes less than a minute and lights up the parts one by one." />
      {last ? (
        <div className="cover mb-8 flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-2xl px-5 py-5 shadow-2 sm:px-7 sm:py-6">
          <div className="min-w-0">
            <p className="text-lg font-extrabold tracking-tight">You came from {last.tour.title}</p>
            <p className="mt-0.5 text-sm text-on-cover-muted">See what is on that page and what you can do there.</p>
          </div>
          <Button variant="primary" disabled={!key} onClick={() => key && walk.start({ ...last, from: "page", key })}>
            Show me the page I was on
          </Button>
        </div>
      ) : null}
      <div className="grid grid-cols-1 items-start gap-x-12 gap-y-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <nav aria-label="Sections" className="min-w-0 lg:sticky lg:top-20">
          {/* One row to swipe on a phone, so the first tour stays in sight. */}
          <ul className="max-sm:scroll-fade-x relative -mx-4 flex gap-2 px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-x-4 sm:gap-y-0 sm:p-0 lg:-ml-3 lg:grid-cols-1">
            {sections.map((s) => {
              const n = s.tours.filter((t) => seen[t.id]).length;
              return (
                <li key={s.id} className="shrink-0 sm:border-b sm:border-rule lg:border-0">
                  <a href={`#${s.id}`} className="flex min-h-11 items-center justify-between gap-2.5 rounded-full border border-rule-strong px-4 text-sm font-bold whitespace-nowrap hover:text-primary-ink sm:rounded-lg sm:border-0 sm:px-0 sm:py-1.5 sm:whitespace-normal lg:px-3 lg:hover:bg-surface-hover">
                    {s.title}
                    <span className={cx("shrink-0 text-xs font-normal tabular-nums", n === s.tours.length ? "text-primary-ink" : "text-ink-muted")}>
                      <span aria-hidden>
                        {n}/{s.tours.length}
                      </span>
                      <span className="sr-only">{`, ${n} of ${s.tours.length} seen`}</span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="space-y-12">
          {sections.map((s) => (
            <Part key={s.id} section={s} seen={seen} ready={Boolean(key)} opening={opening} problem={problem} onStart={start} />
          ))}
        </div>
      </div>
    </>
  );
}

function Part({ section, seen, ready, opening, problem, onStart }: {
  section: Section;
  seen: Marks;
  ready: boolean;
  opening: string | null;
  problem: { id: string; text: string } | null;
  onStart: (tour: Tour) => void;
}) {
  const n = section.tours.filter((t) => seen[t.id]).length;
  const all = n === section.tours.length;
  return (
    <section id={section.id} aria-labelledby={`${section.id}-title`} className="scroll-mt-20">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <div className="min-w-0">
          <h2 id={`${section.id}-title`} className="text-lg font-extrabold tracking-tight">
            {section.title}
          </h2>
          <p className="text-sm text-ink-muted">{section.about}</p>
        </div>
        <p className={cx("flex items-center gap-1.5 text-sm tabular-nums", all ? "font-bold text-primary-ink" : "text-ink-muted")}>
          {all ? <Check aria-hidden className="size-4" /> : null}
          {n ? `${n} of ${section.tours.length} seen` : plural(section.tours.length, "tour")}
        </p>
      </div>
      <ul className="divide-y divide-rule rounded-2xl border border-rule bg-surface px-4 shadow-1 sm:px-5">
        {section.tours.map((t) => (
          <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3.5">
            <div className="min-w-0">
              <h3 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-base font-bold">
                {t.title}
                {t.example ? <Tag>Example</Tag> : null}
                {seen[t.id] ? (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-primary-ink">
                    <Check aria-hidden className="size-3.5" /> Seen
                  </span>
                ) : null}
              </h3>
              <p className="mt-0.5 text-sm text-ink-muted">{t.about}</p>
            </div>
            <Button
              id={`start-${t.id}`}
              size="sm"
              disabled={!ready}
              busy={opening === t.id}
              variant={section.id === "start" && !n && t === section.tours[0] ? "primary" : "secondary"}
              aria-label={`${seen[t.id] ? "Start again" : "Start"}: ${t.title}`}
              onClick={() => onStart(t)}
            >
              {seen[t.id] ? "Again" : "Start"}
            </Button>
            {problem?.id === t.id ? (
              <p role="status" className="col-span-2 text-sm text-ink">
                {problem.text}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
