import type { ClaimV1, DisclosureV1 } from "@atlas/contracts/ai";
import { VERDICT, evidenceOf } from "@/lib/evidence";
import { SectionTitle } from "@/components/ui";

/** What each reviewer was given, from the server's record. Absent facts are said to be absent. */
export function ReviewEvidence({ disclosure, skill, area }: { disclosure: DisclosureV1 | undefined; skill: string; area: string | null }) {
  const e = evidenceOf(disclosure, skill, area);
  if (!e || (!e.unknown && !e.reviewers.length && !e.notes.length)) return null;
  return (
    <section aria-label="What the reviewers were given" className="max-w-prose text-sm">
      {e.unknown ? (
        <p className="text-ink-muted">Whether a reviewer was given the picture was not recorded for this report. Compare your figures with it yourself.</p>
      ) : (
        <>
          <h2 className="font-bold text-ink">What each reviewer was given</h2>
          <dl className="mt-1.5 divide-y divide-rule">
            {e.reviewers.map((r) => (
              <div key={r.name} className="grid grid-cols-1 gap-x-4 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
                <dt className="font-bold text-ink">{r.name}</dt>
                <dd className="text-ink-muted">{r.text}</dd>
              </div>
            ))}
          </dl>
          {e.notes.length ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-ink">
              {e.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </section>
  );
}

export function Claims({ claims }: { claims: ClaimV1[] }) {
  if (!claims.length) return null;
  return (
    <section aria-labelledby="pr-claims">
      <SectionTitle id="pr-claims">Facts in your answer, as this reviewer read them</SectionTitle>
      <p className="mb-2 max-w-prose text-sm text-ink-muted">These are one AI reviewer&apos;s opinions. Atlas has not checked them.</p>
      <ul className="max-w-prose divide-y divide-rule text-sm">
        {claims.map((c) => (
          <li key={`${c.claim}${c.basis}`} className="py-2.5">
            <p className="text-ink">&ldquo;{c.claim}&rdquo;</p>
            <p className="mt-0.5">
              <span className="font-bold text-ink">{VERDICT[c.verdict]}.</span> <span className="text-ink-muted">{c.basis}</span>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
