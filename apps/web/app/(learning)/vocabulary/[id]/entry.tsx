"use client";
import type { DictionarySense } from "@atlas/contracts";
import { ApiError, messageOf } from "@/lib/api";
import { useDeck, useEntry, useEntrySenses, useLearn, useSources, useSuspend } from "@/lib/queries";
import { SaveButton } from "@/components/bookmark";
import { VocabNav, matchLabel } from "@/components/vocab-nav";
import { Button, Empty, Failure, LinkButton, Notice, PageHeader, SectionTitle, Skeleton, Tag } from "@/components/ui";
import Link from "next/link";

export function Entry({ id }: { id: string }) {
  const entry = useEntry(id);
  const senses = useEntrySenses(id);
  const deck = useDeck();
  const learn = useLearn();
  const suspend = useSuspend();
  if (entry.isPending)
    return (
      <div role="status" aria-label="Loading word" className="space-y-4">
        <Skeleton className="h-10 w-1/3" />
        <Skeleton className="h-48" />
      </div>
    );
  if (entry.error)
    return entry.error instanceof ApiError && entry.error.status === 404 ? (
      <Empty title="Word not found" action={<LinkButton href="/vocabulary">Back to Vocabulary</LinkButton>} />
    ) : (
      <Failure message={messageOf(entry.error)} retry={() => entry.refetch()} />
    );
  const e = entry.data;
  const card = deck.data?.find((c) => c.id === e.id);
  const active = card && !card.suspended;
  return (
    <>
      <PageHeader
        back={{ href: "/vocabulary", label: "Vocabulary" }}
        title={e.word}
        lede={[e.part_of_speech, e.guideword?.toLowerCase(), `CEFR ${e.level}`].filter(Boolean).join(" · ")}
        actions={
          <>
            <SaveButton id={e.id} label={e.word} />
            {deck.isPending ? null : active ? (
              <Button busy={suspend.isPending} onClick={() => suspend.mutate(e.id)}>
                Remove from review
              </Button>
            ) : (
              <Button variant="primary" busy={learn.isPending} onClick={() => learn.mutate({ id: e.id, sense: e.sense_id ?? undefined })}>
                {card ? "Return to review deck" : "Add to review deck"}
              </Button>
            )}
          </>
        }
      />
      <VocabNav />
      {learn.error || suspend.error ? (
        <p role="alert" className="mb-4 text-sm text-wrong">
          {messageOf(learn.error ?? suspend.error)}
        </p>
      ) : null}
      {active ? (
        <p className="mb-6 text-sm text-ink-muted tabular-nums">
          In your deck · reviewed {card.state.reps} {card.state.reps === 1 ? "time" : "times"} · next due{" "}
          {new Date(card.due).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
        </p>
      ) : null}
      <div className="grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]">
        <section aria-labelledby="senses">
          <SectionTitle id="senses" aside={<Tag tone={e.status === "exact_match" ? "ready" : "plain"}>{matchLabel[e.status]}</Tag>}>
            Meaning
          </SectionTitle>
          {e.status !== "exact_match" ? (
            <div className="mb-4">
              <Notice>
                {e.status === "unmatched"
                  ? "No dictionary sense was matched to this word list entry."
                  : "The senses below are dictionary candidates. The matching was automatic, so check which one fits the guide word."}
              </Notice>
            </div>
          ) : null}
          {senses.isPending ? (
            <Skeleton className="h-32" />
          ) : senses.error ? (
            <Failure message={messageOf(senses.error)} retry={() => senses.refetch()} />
          ) : senses.data.length === 0 ? (
            <p className="text-ink-muted">No dictionary senses are available.</p>
          ) : (
            <ol className="space-y-4">
              {senses.data.map((s) => (
                <Sense key={s.id} sense={s} />
              ))}
            </ol>
          )}
        </section>
        <aside className="space-y-8">
          {e.lexemes.length ? (
            <section aria-labelledby="forms">
              <SectionTitle id="forms">Pronunciation and forms</SectionTitle>
              <dl className="space-y-3 text-sm">
                {e.lexemes.map((l) => (
                  <div key={l.id}>
                    <dt className="font-bold">
                      {l.lemma} <span className="font-normal text-ink-muted">{l.pos}</span>
                    </dt>
                    {l.ipa.map((i) => (
                      <dd key={i.text + (i.variety ?? "")}>
                        <span lang="en-fonipa">/{i.text}/</span>
                        {i.variety ? <span className="ml-1 text-ink-muted">{i.variety}</span> : null}
                      </dd>
                    ))}
                    {l.forms.length ? <dd className="text-ink-muted">{l.forms.join(", ")}</dd> : null}
                  </div>
                ))}
              </dl>
            </section>
          ) : null}
          {e.topics.length ? (
            <section aria-labelledby="topics">
              <SectionTitle id="topics">Topics</SectionTitle>
              <ul className="flex flex-wrap gap-2 text-sm">
                {e.topics.map((t) => (
                  <li key={t}>
                    <Link href={`/vocabulary?topic=${encodeURIComponent(t)}`} className="text-primary-ink underline underline-offset-4">
                      {t}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}

export function Sense({ sense, words }: { sense: DictionarySense; words?: boolean }) {
  const sources = useSources();
  const publisher = sources.data?.find((x) => x.id === sense.source)?.publisher ?? sense.source;
  return (
    <li className="rounded-md border border-rule bg-surface px-4 py-3">
      {sense.confirmed ? (
        <p className="mb-1 text-xs font-bold text-correct">Matched sense</p>
      ) : null}
      {words && sense.members.length ? <p className="mb-1 font-bold">{sense.members.slice(0, 6).join(", ")}</p> : null}
      {sense.definitions.map((d) => (
        <p key={d} className="font-serif text-[1.0625rem]">
          {d}
        </p>
      ))}
      {sense.examples.length ? (
        <ul className="mt-2 space-y-1 text-ink-muted">
          {sense.examples.slice(0, 3).map((x) => (
            <li key={x} className="italic">
              “{x}”
            </li>
          ))}
        </ul>
      ) : null}
      {!words && sense.members.length > 1 ? <p className="mt-2 text-sm text-ink-muted">Also: {sense.members.slice(0, 8).join(", ")}</p> : null}
      <p className="mt-2 text-xs text-ink-muted">
        Source: <a href={sense.link} rel="noreferrer noopener" target="_blank" className="underline underline-offset-2">{publisher}</a>, {sense.permission.split(/\.\s/)[0]}
      </p>
    </li>
  );
}
