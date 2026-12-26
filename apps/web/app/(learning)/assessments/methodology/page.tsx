import type { Metadata } from "next";
import { PageHeader, SectionTitle, WideTable } from "@/components/ui";

export const metadata: Metadata = { title: "How AI estimates work" };

// Figures from the Phase 5 Writing calibration (2026-12-18). Keep in step with
// docs/assessment-calibration.md and CALIBRATION_NOTICE in packages/ai/assessment/writing.ts.
const BY_BAND = [
  { group: "5.5 or below", n: "7", gemini: "−0.1", local: "−0.1" },
  { group: "6 to 7", n: "5", gemini: "−0.9", local: "−0.8" },
  { group: "8 or above", n: "4 / 3", gemini: "−2.1", local: "−1.8" },
];
const BY_TASK = [
  { group: "Task 1 (both modules)", n: "9 / 9", gemini: "−0.6", local: "−0.5" },
  { group: "Task 2 (both modules)", n: "7 / 6", gemini: "−1.2", local: "−0.9" },
];

function BiasTable({ caption, group, rows }: { caption: string; group: string; rows: typeof BY_BAND }) {
  return (
    <WideTable label="Comparison table">
      <table className="w-full text-sm">
        <caption className="pb-2 text-left text-ink-muted">
          {caption}. Differences are in bands; “Scripts” counts the scripts each reviewer completed (Gemini / local).
        </caption>
        <thead>
          <tr className="border-b border-rule text-left text-ink-muted">
            <th scope="col" className="py-2 pr-3 font-bold">{group}</th>
            <th scope="col" className="py-2 pr-3 text-right font-bold">Scripts</th>
            <th scope="col" className="py-2 pr-3 text-right font-bold">Gemini</th>
            <th scope="col" className="py-2 text-right font-bold">Local Qwen</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.group} className="border-b border-rule/60">
              <th scope="row" className="py-2 pr-3 text-left font-normal text-ink">{r.group}</th>
              <td className="py-2 pr-3 text-right tabular-nums">{r.n}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{r.gemini}</td>
              <td className="py-2 text-right tabular-nums">{r.local}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </WideTable>
  );
}

export default function Page() {
  return (
    <>
      <PageHeader
        title="How AI estimates work"
        lede="What an AI assessment is, how it is made, and how far to trust it."
        back={{ href: "/assessments", label: "Assessments" }}
      />
      <div className="max-w-prose space-y-10 text-ink">
        <section aria-labelledby="what" data-tour="method-what" className="space-y-3">
          <SectionTitle id="what">What you get</SectionTitle>
          <p className="font-bold">Every assessment is an AI-generated learning estimate, not an official IELTS examiner score.</p>
          <p>
            Two AI reviewers can assess the same answer independently: <strong>Google Gemini</strong> (only with your consent) and{" "}
            <strong>a local Qwen model</strong> running on this server. Each gives its own <em>independent estimate</em>. Where they differ by a
            band or more, each looks again at the disputed criteria. A <em>consolidated estimate</em> then chooses, for each criterion, a band
            within the range the reviewers gave, based on the quoted evidence. It never simply averages them.
          </p>
          <p>
            Both reviewers use the official IELTS band descriptors, word for word. Quotations from your answer are checked against your text,
            and any quotation that is not in your answer is removed before you see the report.
          </p>
          <p>
            <strong>Official examiner scores</strong> appear only on published example scripts in the Library, where they are labelled as the
            examiner&apos;s band. They are never produced by AI.
          </p>
        </section>

        <section aria-labelledby="writing" data-tour="method-writing" className="space-y-3">
          <SectionTitle id="writing">How close Writing estimates were in an early test</SectionTitle>
          <p className="font-bold">
            These figures describe the reviewers as they were on 18 December 2026. The current ones have not been measured against examiners, so
            their accuracy is not known.
          </p>
          <p>
            We compared AI estimates with the published examiner bands of 16 official example scripts (Academic and General Training, Task 1 and
            Task 2) that the AI had not seen. A negative number means the AI gave a lower band than the examiner.
          </p>
          <BiasTable caption="Average difference from the examiner's band, by examiner band" group="Examiner band" rows={BY_BAND} />
          <BiasTable caption="Average difference from the examiner's band, by task" group="Task" rows={BY_TASK} />
          <p>
            Over all 16 scripts, Gemini was on average 0.9 bands lower than the examiner and the local model 0.7 bands lower (one local review did
            not complete). The estimates were close for scripts marked 5.5 or below and were lower for stronger scripts.{" "}
            <strong>If your writing is strong, an examiner may well give a higher band than your estimate.</strong> The combined estimate was no
            closer to the examiner than the single ones.
          </p>
          <p className="text-ink-muted">
            16 scripts is a small sample: these figures show a tendency, not a precise correction, so no band is corrected automatically. When the two
            reviewers agree, that is not proof that the estimate is right; in testing they often agreed with each other and both differed from the
            examiner.
          </p>
        </section>

        <section aria-labelledby="speaking" className="space-y-3">
          <SectionTitle id="speaking">Speaking estimates are preliminary</SectionTitle>
          <p>
            Speaking estimates have not yet been checked against examiner-marked Speaking recordings. Gemini listens to your recording; the local
            model reads a machine transcript and simple measurements such as speech rate and pauses, so it never scores pronunciation. One short
            answer is not your Speaking band.
          </p>
        </section>

        <section aria-labelledby="limits" data-tour="method-limits" className="space-y-3">
          <SectionTitle id="limits">Other limits</SectionTitle>
          <ul className="list-disc space-y-1 pl-5">
            <li>One task is not your Writing band, and one answer is not your Speaking band.</li>
            <li>
              For Academic Task 1, do not rely on the reviewers to check your facts against the chart, map or process. Both reviewers get the
              picture if Atlas drew it or it is one of a few official samples. A picture from private material goes to the local model only, never
              to Gemini. Each report says what each reviewer was given: the original picture, Atlas&apos;s data about it as text, or neither. Being
              given it does not mean it was read correctly, and data as text is not the same as seeing the picture. The oldest reports do not
              record this. Compare your figures and details with the picture yourself.
            </li>
            <li>AI can miss mistakes or flag correct language. Use the feedback to practise, and check doubtful points with a teacher.</li>
          </ul>
        </section>
      </div>
    </>
  );
}
