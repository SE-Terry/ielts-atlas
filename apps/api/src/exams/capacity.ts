/**
 * How much AI assessment a learner can still ask for, so a mock never exceeds the allowance without
 * saying so. The limits themselves live in the assessment service and are enforced there; this only
 * reads them. See docs/phase8-scoring.md.
 */
import type * as E from "../../../../packages/contracts/exams";
import { spending } from "../../../../packages/ai/budget";
import { rows, sql } from "../../../../packages/database";
import { config, preferences } from "../assessments";
import { MIN_WORDS } from "./format";

/** The most one dual assessment has cost here, so the notice appears before the budget runs dry. */
const ONE_ASSESSMENT_USD = 0.1;

/** `except`: an exam whose own waiting answers are not counted as promised elsewhere. */
export async function capacity(owner: string, except: string | null = null): Promise<E.ExamCapacity> {
  const prefs = await preferences(owner);
  const cloud = prefs.providers.gemini && prefs.cloudConsent && prefs.mode !== "local";
  const [[u], [r], spent] = await Promise.all([
    rows<{ used: number; oldest: string | null; ahead: number }>(sql`select
      count(*) filter (where owner=${owner} and created >= now()-interval '1 day')::int used,
      (min(created) filter (where owner=${owner} and created >= now()-interval '1 day') + interval '1 day')::text oldest,
      count(*) filter (where status not in ('completed','completed_with_uncertainty','partially_completed','failed','cancelled'))::int ahead
      from assessment_jobs`),
    // Answers of handed-in exams that were promised an estimate and have no job yet.
    rows<{ n: number }>(sql`select count(*)::int n from exams e join exam_components x on x.exam_id=e.id cross join lateral (
        select (o-1)::int ordinal from submissions s, jsonb_array_elements_text(case when jsonb_typeof(s.payload->'responses')='array' then s.payload->'responses' else '[]' end) with ordinality t(body,o)
          where x.skill='writing' and s.session_id=x.practice_id and regexp_count(t.body,'\\S+')>=${MIN_WORDS}
        union all select distinct r.ordinal from speech_recordings r where x.skill='speaking' and r.session_id=x.practice_id) a
      where e.owner=${owner} and e.status='completed' and e.assess_requested>now()-interval '7 days' and e.id is distinct from ${except}::uuid
        and not exists(select 1 from submission_revisions v join assessment_jobs j on j.revision_id=v.id where v.session_id=x.practice_id and v.ordinal=a.ordinal)`),
    cloud ? spending() : null,
  ]);
  const limit = prefs.limits.dailyAssessments;
  const limited = spent !== null && (spent.day + ONE_ASSESSMENT_USD > config.AI_DAILY_BUDGET_USD || spent.month + ONE_ASSESSMENT_USD > config.AI_MONTHLY_BUDGET_USD);
  return {
    writing: prefs.enabled, speaking: prefs.speakingAudio, limit, used: u.used, reserved: r.n, remaining: Math.max(0, limit - u.used - r.n), maxPending: prefs.limits.maxPending,
    nextFree: u.oldest, ahead: u.ahead, minutes: { writing: prefs.expectedMinutes, speaking: prefs.speaking.expectedMinutes }, cloud: cloud ? (limited ? "limited" : "ready") : "not_used",
  };
}
