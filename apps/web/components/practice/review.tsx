"use client";
import type { PracticeDetail, Productive, Script } from "@atlas/contracts";
import Link from "next/link";
import { resourceName } from "@/lib/titles";
import { useQuestion, useResource, useSamples } from "@/lib/queries";
import { formatDuration } from "@/lib/practice";
import { AskTutor } from "@/components/companion/ask";
import { LinkButton, Notice, PageHeader, SectionTitle, Tag } from "@/components/ui";
import { AssessmentRequest, SpeakingAssessmentRequest } from "@/components/ai/request";
import { useAIPreferences, useRecordings } from "@/lib/queries";
import { FindSamples } from "./find-samples";
import { ObjectiveReview } from "./objective";
import { cleanQuestion } from "./speaking";
import { TaskPrompt, tidy } from "./writing";

const skillHome = { writing: "/writing", speaking: "/speaking", reading: "/reading", listening: "/listening" } as const;

export function SessionReview({ session, expired }: { session: PracticeDetail; expired?: boolean }) {
  const finished = session.finished ? Date.parse(session.finished) : null;
  const seconds = finished ? Math.round((finished - Date.parse(session.started)) / 1000) : null;
  const when = new Date(session.started).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const status =
    session.status === "completed" ? "Submitted" : session.status === "abandoned" ? "Withdrawn without submitting" : "Time expired";
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader
        back={{ href: "/history", label: "History" }}
        title={`${session.skill[0].toUpperCase()}${session.skill.slice(1)} practice`}
        lede={
          <span className="tabular-nums">
            {status} · started {when}
            {seconds !== null ? ` · ${formatDuration(seconds)}` : ""}
          </span>
        }
        actions={
          <>
            {session.status === "completed" && session.submission?.result ? <AskTutor about={{ type: "practice", id: session.id }} label="Ask about these results" /> : null}
            <LinkButton href={skillHome[session.skill]}>Practise again</LinkButton>
          </>
        }
      />
      {expired ? (
        <div className="mb-6">
          <Notice tone="warn">This session&apos;s time limit has passed, so it can no longer be changed.</Notice>
        </div>
      ) : null}
      {session.status === "abandoned" ? (
        <div className="mb-6">
          <Notice>This session was withdrawn. Its last draft is shown below if one was saved.</Notice>
        </div>
      ) : null}
      {session.skill === "reading" || session.skill === "listening" ? (
        session.submission?.result ? (
          <ObjectiveReview session={session} />
        ) : (
          <Notice tone="warn">No answers were submitted in this session.</Notice>
        )
      ) : (
        <ProductiveReview session={session} />
      )}
    </main>
  );
}

function ProductiveReview({ session }: { session: PracticeDetail }) {
  const prompts = session.content as Productive[];
  const payload = session.submission?.payload;
  const responses = payload?.kind === "written" ? payload.responses : [];
  const aiWriting = Boolean(useAIPreferences().data?.enabled);
  const evaluation = session.submission?.evaluation;
  return (
    <div className="space-y-12">
      <Notice title="Not assessed">
        {evaluation === "draft" ? "Only a draft was saved. " : "Your answer is saved. "}
        Practice itself gives no band.{" "}
        {session.skill === "writing" && session.status === "completed" && aiWriting
          ? "You can ask for AI feedback below, or compare your answer with the examiner-marked samples and the official band descriptors."
          : "Compare it with the examiner-marked samples and the official band descriptors below."}
      </Notice>
      {session.skill === "writing" && session.status === "completed" && responses[0]?.trim() ? <AssessmentRequest session={session.id} /> : null}
      {prompts.map((prompt, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the same prompt can appear twice with different questions
        <section key={`${prompt.id}-${i}`} aria-labelledby={`p-${i}`} className="space-y-6">
          <SectionTitle id={`p-${i}`} aside={session.submission?.words != null && prompts.length === 1 && (session.skill !== "speaking" || session.submission.words > 0) ? `${session.submission.words} words` : undefined}>
            {prompts.length > 1 ? `${i + 1}. ` : ""}
            {prompt.area}
          </SectionTitle>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-bold text-ink-muted">Task</h3>
              {prompt.cue ? (
                <div className="whitespace-pre-line font-serif leading-relaxed">{tidy(prompt.cue)}</div>
              ) : prompt.questions.length ? (
                <ol className="list-decimal space-y-1 pl-5 font-serif">
                  {(session.selection[i]?.index != null ? [prompt.questions[session.selection[i].index as number]] : prompt.questions).map((q) => (
                    <li key={q}>{cleanQuestion(q)}</li>
                  ))}
                </ol>
              ) : (
                <TaskPrompt body={prompt.body} asset={prompt.asset} page={prompt.page} label={prompt.area} />
              )}
            </div>
            <div>
              <h3 className="mb-2 text-sm font-bold text-ink-muted">{session.skill === "writing" ? "Your answer" : "Your notes"}</h3>
              {responses[i]?.trim() ? (
                <div className="whitespace-pre-wrap rounded-md border border-rule bg-surface px-4 py-3 leading-relaxed">{responses[i]}</div>
              ) : (
                <p className="text-ink-muted">Nothing was written for this prompt.</p>
              )}
            </div>
          </div>
          {session.skill === "writing" ? <WritingReferences id={session.selection[0].id} /> : null}
          {session.skill === "speaking" && session.status === "completed" ? <SpeakingFeedback session={session.id} ordinal={i} /> : null}
        </section>
      ))}
    </div>
  );
}

function WritingReferences({ id }: { id: string }) {
  const question = useQuestion("writing", id);
  const samples = useSamples(id, !!question.data?.samples);
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
      <div>
        <h3 className="mb-2 text-sm font-bold text-ink-muted">Examiner-marked samples for this task</h3>
        {samples.data?.length ? (
          <ul className="space-y-2">
            {samples.data.map((s) => (
              <SampleLink key={s.id} script={s} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">No examiner-marked sample is linked to this question.</p>
        )}
        {question.data ? <FindSamples prompt={question.data} /> : null}
      </div>
      <div>
        <h3 className="mb-2 text-sm font-bold text-ink-muted">Official assessment resources</h3>
        {question.data?.assessment.length ? (
          <ul className="space-y-1">
            {question.data.assessment.map((a) => (
              <li key={a}>
                <ResourceLink id={a} />
              </li>
            ))}
          </ul>
        ) : (
          <Link href="/library" className="tap text-sm text-primary-ink underline underline-offset-4">
            Browse the Library for band descriptors
          </Link>
        )}
      </div>
    </div>
  );
}

export function SampleLink({ script }: { script: Script }) {
  return (
    <li>
      <Link
        href={`/library/scripts/${script.id}`}
        className="flex items-center justify-between gap-3 rounded-md border border-rule bg-surface px-3 py-2.5 hover:border-primary"
      >
        <span className="text-sm">
          {script.author_type.includes("candidate") ? "Candidate script" : "Sample answer"}
          {script.words ? <span className="text-ink-muted"> · {script.words} words</span> : null}
        </span>
        {script.score != null ? <Tag tone="accent">Examiner band {script.score}</Tag> : <Tag>Unbanded</Tag>}
      </Link>
    </li>
  );
}

function SpeakingFeedback({ session, ordinal }: { session: string; ordinal: number }) {
  const ai = useAIPreferences();
  const recordings = useRecordings(session, Boolean(ai.data?.speakingAudio));
  const rec = recordings.data?.find((r) => r.ordinal === ordinal);
  if (!rec) return null;
  return (
    <div className="space-y-3">
      {/* biome-ignore lint/a11y/useMediaCaption: the learner's own recording; the transcript is in the assessment */}
      <audio controls src={`/api/v1/recordings/${rec.id}`} className="w-full max-w-xl" />
      <SpeakingAssessmentRequest session={session} ordinal={ordinal} />
    </div>
  );
}

/** Named after the document: two links with the same words could not be told apart. */
function ResourceLink({ id }: { id: string }) {
  const topic = useResource(id).data?.topic;
  return (
    <Link href={`/library/resources/${id}`} className="tap text-primary-ink underline underline-offset-4">
      {topic ? resourceName(topic) : "Assessment resource"}
    </Link>
  );
}
