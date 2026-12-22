"use client";
import type { ExamActive, ExamDetail, ExamSkill, ExamTiming, Provenance } from "@atlas/contracts/exams";
import { useRouter } from "next/navigation";
import { Notice } from "@/components/ui";
import { SaveStatus } from "@/components/practice/chrome";
import type { ExamDraft } from "@/lib/exams";

export const SKILL: Record<ExamSkill, string> = { listening: "Listening", reading: "Reading", writing: "Writing", speaking: "Speaking" };
export const SHAPE: Record<ExamSkill, string> = { listening: "4 parts, 40 questions", reading: "3 passages, 40 questions", writing: "2 tasks", speaking: "3 parts" };
export const FILL: Record<ExamSkill, string> = { listening: "bg-listening", reading: "bg-reading", writing: "bg-writing", speaking: "bg-speaking" };
export const MARK: Record<ExamSkill, string> = { listening: "L", reading: "R", writing: "W", speaking: "S" };
export const PROVENANCE: Record<Provenance, string> = {
  certified_paper: "Original paper, checked",
  assembled: "Put together from checked parts",
  awaiting_review: "Original paper, check not finished",
  practice_set: "Practice set, not a full paper",
  synthetic: "Synthetic test material",
};
export const TIMING: Record<ExamTiming, string> = { strict: "Test conditions", timed: "Timed practice", untimed: "Untimed practice" };

export type Workspace = { exam: ExamDetail; active: ExamActive; clock: { started: string; seconds: number | null }; refresh: () => void };

export const hours = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`);
export const bandText = (b: { low: number; high: number }) => (b.low === b.high ? b.low.toFixed(1) : `${b.low.toFixed(1)}–${b.high.toFixed(1)}`);

/** Common notices inside a workspace: recovered answers, and another window that saved first. */
export function DraftNotices({ draft, noun }: { draft: Pick<ExamDraft<unknown>, "recovered" | "conflict">; noun: string }) {
  const router = useRouter();
  if (draft.conflict)
    return (
      <div className="mb-4">
        <Notice tone="warn" title="This section is open in another window">
          Newer {noun} were saved there, so this window has stopped saving.{" "}
          <button type="button" className="min-h-6 font-bold underline underline-offset-4" onClick={() => (router.refresh(), window.location.reload())}>
            Load the newest {noun}
          </button>
        </Notice>
      </div>
    );
  if (!draft.recovered) return null;
  return (
    <div className="mb-4">
      <Notice title={`Unsaved ${noun} recovered`}>This device had newer {noun} than the server. They are back and being saved now.</Notice>
    </div>
  );
}

export function SaveLine({ draft, error }: { draft: Pick<ExamDraft<unknown>, "state" | "savedAt" | "conflict">; error: string | null }) {
  return (
    <>
      {draft.conflict ? null : <SaveStatus state={draft.state} savedAt={draft.savedAt} />}
      {error ? (
        <span role="alert" className="text-sm font-bold text-wrong">
          {error}
        </span>
      ) : null}
    </>
  );
}
