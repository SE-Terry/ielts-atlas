"use client";
import type { ExamActive, ExamCapacity, ExamDetail, ExamSkill, ExamTiming, Provenance } from "@atlas/contracts/exams";
import { useRouter } from "next/navigation";
import { Notice } from "@/components/ui";
import { SaveStatus } from "@/components/practice/chrome";
import type { ExamDraft } from "@/lib/exams";
import { geminiBack } from "@/lib/gemini";

export const SKILL: Record<ExamSkill, string> = { listening: "Listening", reading: "Reading", writing: "Writing", speaking: "Speaking" };
export const SHAPE: Record<ExamSkill, string> = { listening: "4 parts, 40 questions", reading: "3 passages, 40 questions", writing: "2 tasks", speaking: "3 parts" };
export const FILL: Record<ExamSkill, string> = { listening: "bg-listening", reading: "bg-reading", writing: "bg-writing", speaking: "bg-speaking" };
export const MARK: Record<ExamSkill, string> = { listening: "L", reading: "R", writing: "W", speaking: "S" };
export const PROVENANCE: Record<Provenance, string> = {
  certified_paper: "Original paper, checked",
  assembled: "Put together from checked parts",
  curated_scenario: "Curated practice scenario, not an original IELTS set",
  awaiting_review: "Original paper, check not finished",
  practice_set: "Practice set, not a full paper",
  synthetic: "Synthetic test material",
};
export const TIMING: Record<ExamTiming, string> = { strict: "Test conditions", timed: "Timed practice", untimed: "Untimed practice" };

export type Workspace = { exam: ExamDetail; active: ExamActive; clock: { started: string; seconds: number | null }; refresh: () => void };

export const hours = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`);
export const bandText = (b: { low: number; high: number }) => (b.low === b.high ? b.low.toFixed(1) : `${b.low.toFixed(1)}–${b.high.toFixed(1)}`);

const clock = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
/**
 * What the AI allowance means for `needed` assessments, in order of importance. Used before an exam is
 * set up and before its answers are sent, so nobody finds out afterwards that some have to wait.
 */
export function capacityNotes(c: ExamCapacity, needed: { writing: number; speaking: number }): { short: boolean; lines: string[] } {
  const off = [needed.writing && !c.writing ? "Writing" : "", needed.speaking && !c.speaking ? "Speaking" : ""].filter(Boolean);
  const need = (c.writing ? needed.writing : 0) + (c.speaking ? needed.speaking : 0);
  const lines: string[] = [];
  if (off.length) lines.push(`AI assessment of ${off.join(" and ")} is not available at the moment, so ${off.length > 1 ? "they get" : "it gets"} no estimate.`);
  if (!need) return { short: false, lines };
  const short = need > c.remaining;
  lines.push(
    short
      ? `This needs ${need} AI ${need === 1 ? "assessment" : "assessments"} and you have ${c.remaining} left of ${c.limit} in 24 hours. ${c.remaining ? "The others are" : "They are"} sent automatically as your allowance frees up${c.nextFree ? `, from ${clock(c.nextFree)}` : ""}.`
      : `This uses ${need} of your ${c.limit} AI assessments in 24 hours. You have ${c.remaining} left.`,
  );
  if (c.ahead > 0) lines.push(`${c.ahead} other ${c.ahead === 1 ? "assessment is" : "assessments are"} ahead in the queue, so estimates take longer than usual.`);
  if (c.geminiPause) lines.push(`${geminiBack(c.geminiPause)} Until then, estimates come from Qwen, the AI on this server, alone and are marked as partial.`);
  return { short, lines };
}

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
