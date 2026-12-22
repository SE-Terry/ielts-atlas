import { randomInt } from "node:crypto";
import * as c from "../../../../packages/contracts";
import { type Connection, db, rows, sql } from "../../../../packages/database";
import { notAvailable, preferences } from "../assessments";
import { FORMAT } from "../exams/format";
import { modes } from "../exams/modes";
import { savePractice, startPractice } from "../practice";
import { Problem, route } from "../routes";
import { speakingScenarios } from "../scenarios";
import { requireCompanion } from "./config";
import { education } from "./education";
import { refuseDuringExam } from "./guard";
import { coachPart } from "./speaking-coach";

/**
 * Virtual examiner for practice: guided (with help) and mock interview (without). It leads an
 * ordinary Speaking practice through its three parts and remembers the place, so a reload or
 * another device continues there. Recordings, submission, transcription and assessment are the
 * existing ones. Examinations under test conditions are not run here: exams/ keeps its certified
 * material, its clock and its approval gate.
 */
type Phase = c.Interview["phase"];
type Row = { id: string; mode: "guided" | "interview"; topic: string; practice_id: string; part: number; question: number; phase: Phase; revision: number; elapsed: number; created: string; finished: string | null; status: string };
const select = sql`select i.id, i.mode, i.topic, i.practice_id, i.part, i.question, i.phase, i.revision, extract(epoch from now() - i.phase_started)::float8 elapsed, i.created::text created, i.finished::text finished, p.status
  from speaking_interviews i join practices p on p.id = i.practice_id`;
const changed = () => new Problem(409, "This interview moved on in another window. The page shows the current place.");

async function find(owner: string, id: string, tx?: Connection) {
  const [r] = await rows<Row>(sql`${select} where i.id = ${id} and i.owner = ${owner} ${tx ? sql`for update of i` : sql``}`, tx);
  if (!r) throw new Problem(404, "Not found");
  // Handed in or withdrawn from the ordinary practice page: the interview is over too.
  if (r.status !== "in_progress" && r.phase !== "done") r.phase = "done";
  return r;
}

const questionsOf = (practice: string, tx?: Connection) =>
  rows<{ ordinal: number; part: number; cue: string | null; questions: string[] }>(sql`select s.ordinal, p.part, p.cue, p.questions from selections s join prompts p on p.v = s.v and p.id = s.entity where s.session_id = ${practice} order by s.ordinal`, tx);

async function view(owner: string, id: string): Promise<c.Interview> {
  const r = await find(owner, id);
  const lessons = r.mode === "guided" ? await education() : null;
  const [prompts, recordings, jobs] = await Promise.all([
    questionsOf(r.practice_id),
    rows<{ id: string; ordinal: number; seconds: number }>(sql`select distinct on (ordinal) id, ordinal, duration_s::float8 seconds from speech_recordings where session_id = ${r.practice_id} and owner = ${owner} order by ordinal, created desc`),
    rows<{ id: string; ordinal: number; status: string }>(sql`select distinct on (v.ordinal) j.id, v.ordinal, j.status from assessment_jobs j join submission_revisions v on v.id = j.revision_id where v.session_id = ${r.practice_id} and j.owner = ${owner} order by v.ordinal, j.created desc`),
  ]);
  return {
    id: r.id, mode: r.mode, topic: r.topic, practice: r.practice_id, part: r.part, question: r.question, phase: r.phase, revision: r.revision, created: r.created, finished: r.finished,
    prepareLeft: r.phase === "prepare" ? Math.max(0, FORMAT.speaking.parts[1].prepare - r.elapsed) : null,
    parts: prompts.map((p) => {
      const format = FORMAT.speaking.parts[p.part - 1];
      const recording = recordings.find((x) => x.ordinal === p.ordinal);
      const job = jobs.find((x) => x.ordinal === p.ordinal);
      // A mock interview shows only the part the learner has reached, as an examiner would.
      const reached = r.mode === "guided" || r.phase === "done" || p.part < r.part || (p.part === r.part && r.phase !== "intro");
      return {
        part: p.part, ordinal: p.ordinal, cue: reached ? p.cue : null, questions: reached ? p.questions : [], seconds: format.seconds, prepare: format.prepare,
        recording: recording ? { id: recording.id, seconds: recording.seconds } : null, assessment: job ? { id: job.id, status: job.status } : null,
        coaching: r.mode === "guided" ? coachPart(p.part, p.questions, lessons) : null,
      };
    }),
  };
}

async function open(owner: string) {
  requireCompanion(owner);
  if (!(await preferences(owner)).speakingAudio) notAvailable(owner, "The Speaking examiner");
  await refuseDuringExam(owner, "Speaking practice");
}

route("GET", "speaking/examiner", c.empty, c.empty, c.interviewLobby, async ({ owner, v }) => {
  requireCompanion(owner);
  await refuseDuringExam(owner, "Speaking practice");
  const [topics, exams, prefs, recent] = await Promise.all([
    speakingScenarios(v),
    modes(v),
    preferences(owner),
    rows<c.InterviewSummary>(sql`select i.id, i.mode, i.topic, i.part, case when p.status = 'in_progress' then i.phase else 'done' end phase, i.created::text created, i.finished::text finished,
        (select count(distinct ordinal)::int from speech_recordings r where r.session_id = i.practice_id) recorded
      from speaking_interviews i join practices p on p.id = i.practice_id where i.owner = ${owner} and p.status <> 'abandoned' order by i.created desc limit 8`),
  ]);
  const strict = exams.modes.find((m) => m.kind === "speaking" && m.tier === "exam");
  return { topics: topics.map((t) => t.topic), recording: prefs.speakingAudio, recent, strict: { available: Boolean(strict?.available), reason: strict?.available ? null : (strict?.reason ?? "No Speaking examination is available yet.") } };
});

route("POST", "speaking/interviews", c.empty, c.interviewStart, c.interview, async ({ owner, v, q }) => {
  await open(owner);
  const all = await speakingScenarios(v);
  if (!all.length) throw new Problem(409, "No complete Speaking topic is available right now");
  let pick = all.find((s) => s.topic === q.topic);
  if (q.topic && !pick) throw new Problem(404, "This topic is not available");
  if (!pick) {
    // The examiner chooses: a topic this learner has met least often.
    const met = await rows<{ topic: string; n: number }>(sql`select topic, count(*)::int n from speaking_interviews where owner = ${owner} group by topic`);
    const times = (t: string) => met.find((m) => m.topic === t)?.n ?? 0;
    const least = Math.min(...all.map((s) => times(s.topic)));
    const fresh = all.filter((s) => times(s.topic) === least);
    pick = fresh[randomInt(fresh.length)];
  }
  const practice = await startPractice(owner, v, { skill: "speaking", selection: pick.ids.map((id) => ({ id })) });
  const [r] = await rows<{ id: string }>(sql`insert into speaking_interviews(owner, mode, practice_id, topic) values(${owner}, ${q.mode}, ${practice.id}, ${pick.topic}) returning id`);
  return view(owner, r.id);
});
route("GET", "speaking/interviews/:id", c.sessionId, c.empty, c.interview, async ({ owner, p }) => {
  requireCompanion(owner);
  await refuseDuringExam(owner, "Speaking practice");
  return view(owner, p.id);
});

/** The next place after a step, or null when the step does not belong here. */
export function advance(r: Pick<Row, "mode" | "part" | "question" | "phase">, action: c.InterviewMove["action"], questions: number, recorded: boolean): { part: number; question: number; phase: Phase } | "record_first" | null {
  const opening = (part: number) => ({ part, question: 0, phase: (part === 2 ? "prepare" : "ask") as Phase });
  const active = ["ask", "prepare", "speak"].includes(r.phase);
  switch (action) {
    case "begin": return r.phase === "intro" ? opening(r.part) : null;
    case "next": return r.phase === "ask" && r.question + 1 < questions ? { part: r.part, question: r.question + 1, phase: "ask" } : null;
    case "ready": return r.phase === "prepare" ? { part: r.part, question: 0, phase: "speak" } : null;
    // The recording of this part was lost before it was saved (a reload): take the part again.
    case "restart_part": return active && !recorded ? opening(r.part) : null;
    case "finish_part":
    case "skip_part":
      if (!active || (action === "finish_part" && r.phase === "prepare")) return null;
      if (action === "finish_part" && !recorded) return "record_first";
      // Each part starts when the learner is ready for it.
      return r.part < 3 ? { part: r.part + 1, question: 0, phase: "intro" } : { part: 3, question: r.question, phase: "done" };
  }
}

route("POST", "speaking/interviews/:id/move", c.sessionId, c.interviewMove, c.interview, async ({ owner, p, q }) => {
  await open(owner);
  const ended = await db.transaction(async (tx) => {
    const r = await find(owner, p.id, tx);
    if (r.revision !== q.revision) throw changed();
    if (r.phase === "done") throw new Problem(409, "This interview is finished");
    const prompts = await questionsOf(r.practice_id, tx);
    const saved = await rows<{ ordinal: number }>(sql`select distinct ordinal from speech_recordings where session_id = ${r.practice_id} and owner = ${owner}`, tx);
    const here = prompts.find((x) => x.part === r.part);
    const next = advance(r, q.action, here?.questions.length ?? 0, saved.some((s) => s.ordinal === here?.ordinal));
    if (next === "record_first") throw new Problem(409, "Save your recording before you leave this part");
    if (!next) throw changed();
    await rows(sql`update speaking_interviews set part = ${next.part}, question = ${next.question}, phase = ${next.phase}, phase_started = now(), revision = revision + 1, finished = ${next.phase === "done" ? sql`now()` : null} where id = ${r.id}`, tx);
    return next.phase === "done" ? { practice: r.practice_id, recorded: saved.length, parts: prompts.length } : null;
  });
  // Handed in through the ordinary practice, so history, progress and feedback see it like any other.
  if (ended?.recorded) await savePractice(owner, ended.practice, { kind: "written", responses: Array.from({ length: ended.parts }, () => "") }, false, true);
  else if (ended) await db.execute(sql`update practices set status = 'abandoned', finished = now() where id = ${ended.practice} and owner = ${owner} and status = 'in_progress'`);
  return view(owner, p.id);
});

route("POST", "speaking/interviews/:id/end", c.sessionId, c.empty, c.interview, async ({ owner, p }) => {
  await open(owner);
  const r = await find(owner, p.id);
  if (r.status === "in_progress") {
    await db.execute(sql`update speaking_interviews set phase = 'done', phase_started = now(), revision = revision + 1, finished = now() where id = ${r.id} and owner = ${owner}`);
    const prompts = await questionsOf(r.practice_id);
    const [{ n }] = await rows<{ n: number }>(sql`select count(*)::int n from speech_recordings where session_id = ${r.practice_id} and owner = ${owner}`);
    if (n) await savePractice(owner, r.practice_id, { kind: "written", responses: prompts.map(() => "") }, false, true);
    else await db.execute(sql`update practices set status = 'abandoned', finished = now() where id = ${r.practice_id} and owner = ${owner} and status = 'in_progress'`);
  }
  return view(owner, p.id);
});
