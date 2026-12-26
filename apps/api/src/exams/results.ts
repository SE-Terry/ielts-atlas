/**
 * Exam results: raw scores as recorded at submission, AI estimates as they arrive, and band
 * estimates only where the evidence supports them. Everything here is an estimate of this
 * application, never an official result. See docs/phase8-scoring.md.
 */
import type { z } from "zod";
import type * as c from "../../../../packages/contracts";
import type * as E from "../../../../packages/contracts/exams";
import { log, rows, sql } from "../../../../packages/database";
import { preferences, startAssessment } from "../assessments";
import { Problem } from "../routes";
import { questionType } from "../learning/evidence";
import { capacity } from "./capacity";
import { MIN_WORDS, nearestHalf, overallBand, type Range, rawToBand, writingBand } from "./format";
import { type Component, TITLES } from "./generate";
import { type ComponentRow, content, entityIds, type ExamRow, loadExam, type Summary, withdrawnIds } from "./service";

const NAME: Record<E.ExamSkill, string> = { listening: "Listening", reading: "Reading", writing: "Writing", speaking: "Speaking" };
type Report = { estimatedTaskBand?: number; pronunciationEvidence?: string; criteria?: { criterion: string; name?: string; band: number | null }[] } | null;
type Job = { id: string; session: string; ordinal: number; status: string; result: Report };
const DONE = ["completed", "completed_with_uncertainty"];
const CLOSED = [...DONE, "partially_completed", "failed", "cancelled"];

type Linked = { row: ComponentRow; x: Component; links: E.AssessmentLink[]; reports: (Report | null)[]; responses: string[] };

async function link(exam: ExamRow, components: ComponentRow[]): Promise<Linked[]> {
  const productive = components.filter((r) => r.practice_id && (r.skill === "writing" || r.skill === "speaking"));
  if (!productive.length) return [];
  const ids = `{${productive.map((r) => r.practice_id).join(",")}}`;
  const [jobs, saved, recordings] = await Promise.all([
    rows<Job>(sql`select distinct on (r.session_id, r.ordinal) j.id, r.session_id session, r.ordinal, j.status, j.result
      from assessment_jobs j join submission_revisions r on r.id=j.revision_id where j.owner=${exam.owner} and r.session_id=any(${ids}::uuid[]) order by r.session_id, r.ordinal, j.created desc`),
    rows<{ session_id: string; payload: { kind: string; responses?: string[] } }>(sql`select session_id, payload from submissions where session_id=any(${ids}::uuid[])`),
    rows<{ id: string; session_id: string; ordinal: number; seconds: number }>(sql`select distinct on (session_id, ordinal) id, session_id, ordinal, duration_s::float8 seconds
      from speech_recordings where owner=${exam.owner} and session_id=any(${ids}::uuid[]) order by session_id, ordinal, created desc`),
  ]);
  return productive.map((row) => {
    const x = exam.composition.components[row.position];
    const responses = saved.find((s) => s.session_id === row.practice_id)?.payload.responses ?? [];
    const parts = x.speaking ? x.speaking.parts.map((p) => `Part ${p.part}`) : x.tasks.map((t) => `Task ${t.part}`);
    const reports: (Report | null)[] = [];
    const links = parts.map((label, ordinal): E.AssessmentLink => {
      const job = jobs.find((j) => j.session === row.practice_id && j.ordinal === ordinal);
      const rec = recordings.find((r) => r.session_id === row.practice_id && r.ordinal === ordinal);
      const words = row.skill === "writing" ? (responses[ordinal]?.match(/\S+/gu)?.length ?? 0) : null;
      const finished = job && DONE.includes(job.status);
      reports.push(finished || job?.status === "partially_completed" ? (job?.result ?? null) : null);
      const state = job
        ? finished ? "done" : job.status === "partially_completed" ? "partial" : CLOSED.includes(job.status) ? "failed" : "running"
        : row.skill === "speaking" ? (rec ? (exam.assess_requested ? "waiting" : "none") : "nothing")
          : !words ? "nothing" : words < MIN_WORDS ? "short" : exam.assess_requested ? "waiting" : "none";
      return { ordinal, label, state, assessment: job?.id ?? null, band: finished ? (job.result?.estimatedTaskBand ?? null) : null, words, recording: rec?.id ?? null, seconds: rec?.seconds ?? null };
    });
    return { row, x, links, reports, responses };
  });
}

/** One name for the first Writing criterion, which IELTS calls Achievement in Task 1 and Response in Task 2. */
const family = (id: string) => (id === "task_achievement" || id === "task_response" ? "task" : id);
export function criteria(skill: "writing" | "speaking", reports: (Report | null)[], weights: number[]): z.infer<typeof E.criterionEstimate>[] {
  const all = new Map<string, { name: string; sum: number; weight: number }>();
  for (const [i, r] of reports.entries())
    for (const x of r?.criteria ?? []) {
      // Pronunciation counts only when a reviewer heard the recording (same rule as Phase 7).
      const usable = x.band !== null && !(x.criterion === "pronunciation" && r?.pronunciationEvidence !== "one_audio_reviewer");
      const id = family(x.criterion);
      const e = all.get(id) ?? { name: id === "task" ? "Task Achievement / Response" : (x.name ?? x.criterion.replaceAll("_", " ")), sum: 0, weight: 0 };
      if (usable) {
        e.sum += (x.band as number) * weights[i];
        e.weight += weights[i];
      }
      all.set(id, e);
    }
  void skill;
  return [...all].map(([criterion, e]) => ({ criterion, name: e.name, band: e.weight ? nearestHalf(e.sum / e.weight) : null }));
}

function productiveBand(l: Linked): { band: Range | null; note: string } {
  const speaking = l.x.skill === "speaking";
  const missing = l.links.filter((k) => k.state === "nothing" || k.state === "short");
  if (missing.length) return { band: null, note: `${missing.map((m) => m.label).join(" and ")} ${missing.length === 1 ? "has" : "have"} no answer long enough to assess, so there is no ${NAME[l.x.skill]} estimate.` };
  if (!l.x.complete) return { band: null, note: "One task is not a whole Writing test, so there is no section estimate." };
  if (l.links.some((k) => k.state === "none")) return { band: null, note: "Not assessed. You can ask for an AI estimate." };
  if (l.links.some((k) => k.state === "running" || k.state === "waiting")) return { band: null, note: "AI estimates are still being prepared." };
  if (l.links.some((k) => k.state !== "done")) return { band: null, note: "Some of the assessment did not finish, so there is no section estimate yet." };
  if (!speaking) {
    const [a, b] = l.links.map((k) => k.band);
    if (a === null || b === null || a === undefined || b === undefined) return { band: null, note: "An assessment gave no band for one task." };
    const w = writingBand(a, b);
    return { band: { low: w, high: w }, note: "AI estimate. Task 2 counts twice as much as Task 1." };
  }
  const list = criteria("speaking", l.reports, l.reports.map(() => 1));
  if (list.length < 4 || list.some((x) => x.band === null))
    return { band: null, note: "Pronunciation was not assessed because no reviewer heard the recordings, so there is no Speaking estimate. The other criteria are shown." };
  // Average before rounding once, over the three parts and four equal criteria.
  const s = nearestHalf(list.reduce((n, x) => n + (x.band as number), 0) / list.length);
  return { band: { low: s, high: s }, note: "AI estimate from your recordings. A real examiner gives one judgement of the whole interview." };
}

export async function results(exam: ExamRow, components: ComponentRow[]): Promise<E.ExamResults> {
  const linked = await link(exam, components);
  const [prefs, room] = await Promise.all([preferences(exam.owner), capacity(exam.owner, exam.id)]);
  const out: E.ComponentResult[] = [];
  for (const row of components) {
    const x = exam.composition.components[row.position];
    const withheld = row.practice_id !== null && (await withdrawnIds(entityIds(x)));
    const base = {
      position: row.position, skill: row.skill, status: row.status, provenance: x.provenance, practice: row.practice_id, allowed: row.seconds,
      seconds: row.started && row.finished ? Math.round((Date.parse(row.finished) - Date.parse(row.started)) / 1000) : null, withheld,
      content: row.practice_id && !withheld ? await content(exam.v, x) : null,
    };
    if (!row.practice_id) {
      out.push({ ...base, objective: null, productive: null, band: null, bandNote: row.status === "withdrawn" ? "This material was corrected or withdrawn before you started it, so the section was closed." : "You did not take this section." });
      continue;
    }
    if (row.skill === "listening" || row.skill === "reading") {
      const s = row.result as Extract<Summary, { raw: number }>;
      const [saved] = await rows<{ result: NonNullable<z.infer<typeof c.receipt>["result"]> }>(sql`select result from submissions where session_id=${row.practice_id}`);
      const meta = await rows<{ id: string; number: number; kind: string | null }>(sql`select i.id, i.number, b.kind from items i join blocks b on b.v=i.v and b.id=i.group_id where i.v=${exam.v} and b.id=any(${`{${x.sections.flatMap((k) => k.groups).join(",")}}`}::text[])`);
      const graded = exam.tier === "exam" && x.complete && s.maximum === 40;
      const band = graded ? rawToBand(row.skill, s.raw) : null;
      out.push({
        ...base, productive: null, band,
        bandNote: band
          ? "Estimated from the average marks IELTS publishes. The marks needed vary slightly between test versions."
          : graded ? "IELTS publishes no average mark this low, so there is no estimate." : "Practice sets are not converted to a band.",
        objective: {
          ...s, transcripts: withheld ? [] : saved.result.transcripts,
          details: withheld ? [] : saved.result.details.map((d) => {
            const m = meta.find((k) => k.id === d.id);
            return { id: d.id, number: m?.number ?? 0, input: d.input ? (Array.isArray(d.input.value) ? d.input.value.join(", ") : String(d.input.value)) : null, correct: d.correct, answer: d.answer, explanation: d.explanation, type: questionType(m?.kind) };
          }),
        },
      });
    } else {
      const l = linked.find((k) => k.row.position === row.position) as Linked;
      const { band, note } = productiveBand(l);
      out.push({ ...base, objective: null, productive: { responses: l.responses, items: l.links, criteria: criteria(l.x.skill as "writing" | "speaking", l.reports, l.x.skill === "writing" ? l.x.tasks.map((t) => t.part) : l.links.map(() => 1)) }, band: exam.tier === "exam" ? band : null, bandNote: exam.tier === "exam" || !band ? note : "Practice sets are not converted to a band. Each answer has its own estimate." });
    }
  }
  const links = linked.flatMap((l) => l.links.map((k) => ({ ...k, skill: l.x.skill })));
  const count = (...s: string[]) => links.filter((k) => s.includes(k.state)).length;
  const open = links.filter((k) => ["none", "waiting", "running"].includes(k.state));
  // Assessments run one after another on this server, so the open work adds up.
  const minutes = open.length ? (([0, 1] as const).map((i) => open.reduce((n, k) => n + (k.skill === "speaking" ? prefs.speaking.expectedMinutes : prefs.expectedMinutes)[i], 0)) as [number, number]) : null;
  const available = links.some((k) => (k.skill === "writing" ? prefs.enabled : prefs.speakingAudio));
  const assess: E.ExamResults["assess"] = {
    available: available && count("none", "waiting") > 0, requested: exam.assess_requested !== null, total: links.filter((k) => !["nothing", "short"].includes(k.state)).length,
    done: count("done", "partial"), running: count("running"), waiting: count("waiting"), minutes,
    note: !available && count("none", "waiting") ? "AI assessment is not available for your account on this server."
      : count("waiting") > room.remaining ? `${count("waiting") - room.remaining} of these answers do not fit in your allowance of ${room.limit} assessments in 24 hours. They are sent automatically as it frees up, so the full results will take longer.`
        : count("waiting") ? `Up to ${prefs.limits.maxPending} answers are assessed at a time. The rest are sent automatically.` : null,
    capacity: room,
  };
  return { components: out, ...overall(exam, out), assess, recommendations: recommend(out) };
}

export function overall(exam: Pick<ExamRow, "tier" | "kind">, parts: E.ComponentResult[]): Pick<E.ExamResults, "overall" | "overallState" | "overallNote"> {
  if (exam.tier !== "exam" || exam.kind !== "full") return { overall: null, overallState: "not_applicable", overallNote: "Only a full mock examination has an overall estimate." };
  const none = (overallState: E.ExamResults["overallState"], overallNote: string) => ({ overall: null, overallState, overallNote });
  if (parts.some((p) => !p.practice)) return none("incomplete", "Not every section was taken, so there is no overall estimate.");
  // A raw mark outside the published range never gets a band, so do not promise an overall estimate.
  const never = parts.filter((p) => !p.band && !p.productive);
  if (never.length) return none("insufficient", `There is no overall estimate, because ${never.map((p) => NAME[p.skill]).join(" and ")} ${never.length === 1 ? "has" : "have"} no section estimate.`);
  const items = parts.flatMap((p) => p.productive?.items ?? []);
  if (items.some((i) => i.state === "running" || i.state === "waiting")) return none("pending", "The overall estimate appears when every AI estimate has arrived.");
  if (items.some((i) => i.state === "none")) return none("not_requested", "Writing and Speaking have not been assessed, so there is no overall estimate yet.");
  const unfinished = items.filter((i) => i.state === "failed" || i.state === "partial").length;
  if (unfinished) return none("insufficient", `There is no overall estimate yet, because ${unfinished === 1 ? "one AI assessment" : `${unfinished} AI assessments`} did not finish. Open the report and try again; finished parts are not assessed a second time.`);
  if (parts.some((p) => !p.band)) return none("insufficient", `There is no overall estimate, because the AI reports did not support a section estimate for ${parts.filter((p) => !p.band).map((p) => NAME[p.skill]).join(" and ")}.`);
  return { overall: overallBand(parts.map((p) => p.band as Range)), overallState: "estimated", overallNote: "Average of the four section estimates, rounded to the nearest half band as IELTS does. This is not an official result." };
}

function recommend(parts: E.ComponentResult[]): E.ExamResults["recommendations"] {
  const out: E.ExamResults["recommendations"] = [];
  for (const p of parts) {
    if (p.objective) {
      const weak = p.objective.types.filter((t) => t.type !== "other" && t.total >= 3 && t.correct / t.total < 0.6).sort((a, b) => a.correct / a.total - b.correct / b.total)[0];
      if (weak) out.push({ skill: p.skill, text: `Practise ${weak.name.toLowerCase()} in ${NAME[p.skill]}: ${weak.correct} of ${weak.total} correct here.`, href: `/exams?skill=${p.skill}&type=${weak.type}#question-types` });
      if (p.objective.unanswered >= 4) out.push({ skill: p.skill, text: `${p.objective.unanswered} ${NAME[p.skill]} questions were left blank. There is no penalty for a wrong answer, so always write something.`, href: p.skill === "reading" ? "/reading" : "/listening" });
    }
    if (p.productive) {
      const low = p.productive.criteria.filter((x) => x.band !== null).sort((a, b) => (a.band as number) - (b.band as number))[0];
      const best = Math.max(...p.productive.criteria.map((x) => x.band ?? 0));
      if (low && best - (low.band as number) >= 0.5) out.push({ skill: p.skill, text: `${low.name} was your lowest ${NAME[p.skill]} criterion in these estimates.`, href: p.productive.items.find((i) => i.assessment)?.assessment ? `/assessments/${p.productive.items.find((i) => i.assessment)?.assessment}` : `/${p.skill}` });
      const under = p.skill === "writing" ? p.productive.items.filter((i) => i.words !== null && i.words < (i.label === "Task 1" ? 150 : 250)) : [];
      if (under.length) out.push({ skill: "writing", text: `${under.map((i) => i.label).join(" and ")} ${under.length === 1 ? "was" : "were"} under the minimum length, which lowers the score in the real test.`, href: "/writing" });
    }
  }
  return out.slice(0, 5);
}

/* --------------------------------------------------------------- AI queue */

/**
 * Send waiting answers to the existing assessment service, as far as its own limits allow. An
 * answer that already has a job is never sent again, whatever its outcome; a failed job is retried
 * from its report. Returns the reason sending stopped, if it did.
 */
export async function sendWaiting(exam: ExamRow, components: ComponentRow[]): Promise<Problem | null> {
  const linked = await link(exam, components);
  const queue = linked.flatMap((l) => l.links.filter((k) => k.state === "waiting" || k.state === "none").map((k) => ({ session: l.row.practice_id as string, ordinal: k.ordinal })));
  for (const q of queue)
    try {
      await startAssessment(exam.owner, q);
    } catch (e) {
      if (e instanceof Problem) return e;
      throw e;
    }
  return null;
}

export async function requestAssessment(owner: string, id: string, partly = false) {
  const { exam, components } = await loadExam(owner, id);
  if (exam.status !== "completed") throw new Problem(409, "Finish the exam before asking for an assessment");
  if (!exam.assess_requested && !partly) {
    // Say so before anything is queued. Nothing is lost: the learner can still ask for all of them.
    const room = await capacity(owner, id);
    const need = (await link(exam, components)).flatMap((l) => l.links.filter((k) => k.state === "none" && (l.x.skill === "writing" ? room.writing : room.speaking))).length;
    if (need > room.remaining)
      throw new Problem(409, `This needs ${need} AI assessments and you have ${room.remaining} left of ${room.limit} in 24 hours. Confirm to send what fits now; the rest are sent automatically as your allowance frees up.`);
  }
  await rows(sql`update exams set assess_requested=coalesce(assess_requested,now()) where id=${id} and owner=${owner}`);
  const stopped = await sendWaiting({ ...exam, assess_requested: "now" }, components);
  // Limits only slow the queue down. Anything else (consent, availability) means nothing can be sent.
  if (stopped && stopped.status !== 429) {
    await rows(sql`update exams set assess_requested=null where id=${id} and owner=${owner}`);
    throw stopped;
  }
}

/** What examTick has still to send for a learner, so that their list of assessments can show it too. The same week applies. */
export async function waitingAnswers(owner: string): Promise<E.WaitingAnswer[]> {
  const asked = await rows<{ id: string }>(sql`select id from exams where owner=${owner} and status='completed' and assess_requested>now()-interval '7 days' order by assess_requested desc limit 50`);
  const waiting = (await Promise.all(asked.map(async ({ id }) => {
    const { exam, components } = await loadExam(owner, id);
    return (await link(exam, components)).flatMap((l) => l.links.filter((k) => k.state === "waiting").map((k) => ({ exam, row: l.row, session: l.row.practice_id as string, ordinal: k.ordinal, label: k.label })));
  }))).flat();
  if (!waiting.length) return [];
  const questions = await rows<{ session: string; ordinal: number; question: string }>(sql`
    select s.session_id session, s.ordinal, case when p.skill='speaking' then coalesce(p.cue, array_to_string(p.questions, E'\n'), b.body) else concat_ws(E'\n\n', nullif(p.cue, ''), b.body) end question
    from selections s join prompts p on p.v=(select v from publication) and p.id=s.entity and p.ready join canonical b on b.v=p.v and b.id=p.canonical_id
    where s.session_id=any(${`{${[...new Set(waiting.map((w) => w.session))].join(",")}}`}::uuid[])`);
  return waiting.map((w) => ({
    exam: w.exam.id, title: w.exam.composition.title ?? TITLES[w.exam.kind], session: w.session, skill: w.row.skill as "writing" | "speaking",
    area: w.row.skill === "writing" ? `${w.exam.module} Writing ${w.label}` : `Speaking ${w.label}`,
    question: questions.find((x) => x.session === w.session && x.ordinal === w.ordinal)?.question ?? null,
  }));
}

/** Every 20 seconds: close sections that ran out of time, and send the next waiting answers. */
export async function examTick() {
  const { settle } = await import("./service");
  const late = await rows<{ id: string; owner: string }>(sql`select distinct e.id, e.owner from exam_components x join exams e on e.id=x.exam_id where x.status='in_progress' and now()>x.deadline+interval '30 seconds' limit 50`);
  for (const e of late) await settle(e.owner, e.id).catch((err) => log.error({ exam: e.id, reason: err instanceof Error ? err.name : "unknown" }));
  const waiting = await rows<{ id: string; owner: string }>(sql`
    select e.id, e.owner from exams e join "user" u on u.id=e.owner where e.assess_requested>now()-interval '7 days' and e.status='completed' and u.status='active' order by e.assess_requested limit 50`);
  for (const e of waiting) {
    const { exam, components } = await loadExam(e.owner, e.id);
    await sendWaiting(exam, components).catch((err) => log.error({ exam: e.id, reason: err instanceof Error ? err.name : "unknown" }));
  }
}
export function startExamTimer(every = 20_000) {
  let busy = false;
  const t = setInterval(() => {
    if (busy) return;
    busy = true;
    examTick().catch((e) => log.error({ exams: "tick", reason: e instanceof Error ? e.name : "unknown" })).finally(() => {
      busy = false;
    });
  }, every);
  t.unref();
  return () => clearInterval(t);
}
