/** Offline only. Never serialize references, examiner commentary or scores into a provider request. */
export type CalibrationCase = {
  task: "writing1" | "writing2" | "speaking";
  kind: "complete" | "partial" | "commentary";
  heldOut: boolean;
  records: string[];
  overall?: number;
  criteria?: Record<string, number>;
};
export type Observation = {
  provider: string;
  band?: number;
  criteria?: Record<string, number>;
  invalid?: boolean;
  unsupportedQuotes?: number;
  grounded?: number;
  checked?: number;
  /** Optional Task 1 visual factual-claim verification counts from assessment output. */
  claimsVerified?: number;
  claimsContradicted?: number;
  claimsUnverifiable?: number;
  usd?: number;
  ms?: number;
};
export type Evaluation = { reference: CalibrationCase; reviews: Observation[] };

export function exclusions(cases: CalibrationCase[]) {
  const records = new Set<string>();
  for (const item of cases.filter((c) => c.heldOut)) {
    if (!item.records.length || item.records.some((r) => !r.trim()))
      throw new Error("Missing holdout identifiers");
    for (const r of item.records) records.add(r);
  }
  return [...records];
}
const mean = (a: number[]) => (a.length ? a.reduce((n, x) => n + x, 0) / a.length : null);
const rate = (a: number[], pred: (x: number) => boolean) =>
  a.length ? a.filter(pred).length / a.length : null;
const metric = (a: number[]) => ({
  n: a.length,
  mae: mean(a.map(Math.abs)),
  bias: mean(a),
  exact: rate(a, (x) => Math.abs(x) === 0),
  within05: rate(a, (x) => Math.abs(x) <= 0.5),
  within10: rate(a, (x) => Math.abs(x) <= 1.0),
});
const total = (a: (number | undefined)[]) =>
  a.some((x) => x !== undefined) ? a.reduce<number>((n, x) => n + (x ?? 0), 0) : null;
const valid = (b?: number): b is number => b !== undefined && b >= 0 && b <= 9 && Number.isInteger(b * 2);

export function evaluate(cases: Evaluation[]) {
  const held = cases.filter((c) => c.reference.heldOut);
  exclusions(held.map((c) => c.reference));
  const scores = held.flatMap(({ reference, reviews }) => reviews.map((review) => ({ reference, review })));
  const providers = [...new Set(scores.map((s) => s.review.provider))];
  const pairs = held.flatMap(({ reference, reviews }) => {
    if (reference.kind !== "complete") return [];
    const bands = reviews
      .filter((r) => !r.invalid && r.provider !== "consolidated")
      .map((r) => r.band)
      .filter(valid);
    return bands.length === 2 ? [Math.abs(bands[0] - bands[1])] : [];
  });
  return {
    agreement: {
      paired: pairs.length,
      meanGap: mean(pairs),
      exact: pairs.filter((x) => x === 0).length,
      within05: pairs.filter((x) => x <= 0.5).length,
      within10: pairs.filter((x) => x <= 1.0).length,
      severe: pairs.filter((x) => x >= 1.5).length,
    },
    providers: Object.fromEntries(
      providers.map((p) => {
        const rows = scores.filter((x) => x.review.provider === p);
        const complete = rows.filter((x) => x.reference.kind === "complete" && !x.review.invalid);
        const errors = complete.flatMap(({ review: r, reference: c }) =>
          valid(r.band) && valid(c.overall) ? [{ actual: c.overall, error: r.band - c.overall }] : [],
        );
        const criteria = [...new Set(complete.flatMap((x) => Object.keys(x.reference.criteria ?? {})))];
        const obs = rows.map((x) => x.review);
        const grounding = obs.filter((r) => r.checked !== undefined && r.grounded !== undefined);
        const checked = total(grounding.map((r) => r.checked));
        const task1Obs = complete.filter((x) => x.reference.task === "writing1").map((x) => x.review);
        const claimsVerified = total(task1Obs.map((r) => r.claimsVerified));
        const claimsContradicted = total(task1Obs.map((r) => r.claimsContradicted));
        const claimsUnverifiable = total(task1Obs.map((r) => r.claimsUnverifiable));
        const claimsTotal =
          claimsVerified !== null || claimsContradicted !== null || claimsUnverifiable !== null
            ? (claimsVerified ?? 0) + (claimsContradicted ?? 0) + (claimsUnverifiable ?? 0)
            : null;
        return [
          p,
          {
            overall: metric(errors.map((x) => x.error)),
            ranges: [
              errors.filter((x) => x.actual <= 5.5),
              errors.filter((x) => x.actual > 5.5 && x.actual < 8),
              errors.filter((x) => x.actual >= 8),
            ].map((a) => metric(a.map((x) => x.error))),
            criteria: Object.fromEntries(
              criteria.map((k) => [
                k,
                metric(
                  complete.flatMap(({ review: r, reference: c }) => {
                    const x = r.criteria?.[k],
                      y = c.criteria?.[k];
                    return valid(x) && valid(y) ? [x - y] : [];
                  }),
                ),
              ]),
            ),
            visualFactualAccuracy: {
              claimsChecked: claimsTotal,
              claimsVerified,
              claimsContradicted,
              claimsUnverifiable,
              verificationRate: claimsTotal && claimsTotal > 0 ? (claimsVerified ?? 0) / claimsTotal : null,
            },
            schemaFailures: obs.filter((r) => r.invalid).length,
            unsupportedQuotes: total(obs.map((r) => r.unsupportedQuotes)),
            grounding: checked ? (total(grounding.map((r) => r.grounded)) ?? 0) / checked : null,
            usd: total(obs.map((r) => r.usd)),
            latencyMs: mean(obs.flatMap((r) => (r.ms === undefined ? [] : [r.ms]))),
          },
        ];
      }),
    ),
  };
}
