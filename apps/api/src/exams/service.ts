/**
 * Phase 8 exam sessions. The server owns composition, timing, order, saving, scoring and the queue
 * of AI estimates. Learner work is stored in ordinary practices rows (see migration 081).
 */
import type { z } from "zod";
import * as c from "../../../../packages/contracts";
import * as E from "../../../../packages/contracts/exams";
import { type Connection, db, rows, sql } from "../../../../packages/database";
import { sections as loadSections } from "../materials";
import { one, Problem } from "../routes";
import { type Item, score } from "../scoring";
import { questionType, typeName } from "../learning/evidence";
import { ALLOWANCE, FORMAT } from "./format";
import { check, type Component, type Composition, type Context, type Exposure, generate, type Request, TITLES } from "./generate";
import { poolFor } from "./pool";
import { randomUUID } from "node:crypto";

type Submission = z.infer<typeof c.submission>;
export type ExamRow = {
  id: string; owner: string; module: "Academic"; kind: E.ExamKind; tier: E.ExamTier; timing: E.ExamTiming; v: string; seed: string;
  composition: Composition; status: "ready" | "in_progress" | "completed" | "cancelled"; assess_requested: string | null; created: string; started: string | null; finished: string | null;
};
export type ComponentRow = {
  exam_id: string; position: number; skill: E.ExamSkill; seconds: number | null; status: z.infer<typeof E.componentStatus>; practice_id: string | null;
  started: string | null; finished: string | null; remaining: number | null; late: boolean; revision: number; progress: E.ComponentProgress; result: Summary | null;
};
export type Summary = { raw: number; maximum: number; unanswered: number; types: { type: string; name: string; correct: number; total: number }[] } | { words: number[]; recordings: number };

const examSelect = sql`select id, owner, module, kind, tier, timing, v, seed, composition, status, assess_requested::text, created::text, started::text, finished::text from exams`;
const componentSelect = sql`select exam_id, position, skill, seconds, status, practice_id, started::text, finished::text,
  extract(epoch from deadline-now())::float8 remaining, coalesce(now()>deadline+make_interval(secs=>${ALLOWANCE.network}),false) late, revision, progress, result from exam_components`;
const closed = () => new Problem(409, "This section is closed. Your saved answers were kept.");

export async function loadExam(owner: string, id: string, tx: Connection = db, lock = false) {
  const exam = await one<ExamRow>(sql`${examSelect} where id=${id} and owner=${owner} ${lock ? sql`for update` : sql``}`, tx);
  const components = await rows<ComponentRow>(sql`${componentSelect} where exam_id=${id} order by position`, tx);
  return { exam, components };
}

/* ------------------------------------------------------------- composition */

async function context(owner: string, v: string, adaptive: boolean): Promise<Context> {
  const [pool, seen, visuals] = await Promise.all([
    poolFor(v),
    rows<{ entity: string; count: number; last: string }>(sql`
      select entity, count(distinct id)::int count, max(started)::text last from (
        select s.entity, p.id, p.started from practices p join selections s on s.session_id=p.id where p.owner=${owner} and p.status<>'abandoned'
        union all
        -- A created exam reserves its material, so two exams made in a row do not match.
        select x->>'id', e.id, e.created from exams e, jsonb_array_elements(e.composition->'components') k,
          lateral (select * from jsonb_array_elements(k->'sections') union all select * from jsonb_array_elements(k->'tasks')
            union all select * from jsonb_array_elements(case when jsonb_typeof(k->'speaking')='object' then k->'speaking'->'parts' else '[]' end)) y(x)
          where e.owner=${owner} and e.status in ('ready','in_progress')) u group by entity`),
    rows<{ visual: string }>(sql`select p.visual from practices s join selections x on x.session_id=s.id join prompts p on p.v=s.v and p.id=x.entity
      where s.owner=${owner} and s.skill='writing' and p.part=1 and p.visual is not null order by s.started desc limit 4`),
  ]);
  const exposure: Exposure = Object.fromEntries(seen.map((r) => [r.entity, { count: r.count, last: r.last }]));
  let needs: Context["needs"] = [];
  if (adaptive) {
    const { loadEvidence, loadProfile } = await import("../learning/store");
    needs = (await loadEvidence(owner, await loadProfile(owner))).competencies.map((x) => ({ id: x.id, state: x.state, samples: x.samples }));
  }
  return { pool, exposure, recentVisuals: visuals.map((r) => r.visual), needs };
}

export async function createExam(owner: string, v: string, q: z.infer<typeof E.examCreate>) {
  const [before] = await rows<{ id: string }>(sql`select id from exams where owner=${owner} and request=${q.request}`);
  if (before) return before.id;
  const [{ n }] = await rows<{ n: number }>(sql`select count(*)::int n from exams where owner=${owner} and created>now()-interval '1 day'`);
  if (n >= 30) throw new Problem(429, "You have created many exams today. Continue one of them, or try again tomorrow.");
  const request: Request = {
    kind: q.kind, tier: q.tier, timing: q.tier === "exam" ? "strict" : (q.timing === "untimed" ? "untimed" : "timed"),
    seed: q.seed ?? randomUUID(), skills: q.skills, skill: q.skill, type: q.type,
  };
  const outcome = generate(request, await context(owner, v, q.kind === "adaptive"));
  if (!outcome.ok) {
    await db.execute(sql`insert into exam_generation_failures(owner, kind, tier, v, reasons) values(${owner}, ${q.kind}, ${q.tier}, ${v}, ${JSON.stringify(outcome.reasons)})`);
    throw new Problem(409, outcome.reasons.map((r) => r.text).join(" "));
  }
  const { composition } = outcome;
  return db.transaction(async (tx) => {
    const [made] = await rows<{ id: string }>(sql`insert into exams(owner, request, kind, tier, timing, v, seed, generator, composition)
      values(${owner}, ${q.request}, ${q.kind}, ${q.tier}, ${request.timing}, ${v}, ${request.seed}, ${composition.generator}, ${JSON.stringify(composition)})
      on conflict(owner, request) do nothing returning id`, tx);
    if (!made) return (await one<{ id: string }>(sql`select id from exams where owner=${owner} and request=${q.request}`, tx)).id;
    for (const [i, x] of composition.components.entries())
      await tx.execute(sql`insert into exam_components(exam_id, position, skill, seconds) values(${made.id}, ${i}, ${x.skill}, ${x.seconds})`);
    return made.id;
  });
}

const MODES: { kind: E.ExamKind; tiers: E.ExamTier[] }[] = [
  { kind: "full", tiers: ["exam", "practice"] },
  { kind: "listening", tiers: ["exam", "practice"] },
  { kind: "reading", tiers: ["exam", "practice"] },
  { kind: "writing", tiers: ["exam", "practice"] },
  { kind: "speaking", tiers: ["exam", "practice"] },
  { kind: "adaptive", tiers: ["practice"] },
];
/** Availability is decided by the generator itself, so a mode is offered only when it can be composed. */
export async function modes(v: string): Promise<E.ExamModes> {
  const pool = await poolFor(v);
  const ctx: Context = { pool, exposure: {}, recentVisuals: [], needs: [] };
  const list: E.ExamMode[] = [];
  for (const m of MODES)
    for (const tier of m.tiers) {
      const r = generate({ kind: m.kind, tier, timing: tier === "exam" ? "strict" : "timed", seed: "modes" }, ctx);
      const parts = r.ok ? r.composition.components : [];
      list.push({
        kind: m.kind, tier, available: r.ok, reason: r.ok ? null : r.reasons.map((x) => x.text).join(" "),
        minutes: r.ok ? Math.round(parts.reduce((n, x) => n + minutesOf(x), 0)) : null, skills: parts.map((x) => x.skill),
      });
    }
  const can = (tier: E.ExamTier) => (["listening", "reading", "writing", "speaking"] as const).filter((s) => list.some((m) => m.kind === s && m.tier === tier && m.available));
  const types = new Map<string, { skill: "reading" | "listening"; type: E.QuestionTypeId; questions: number; groups: number }>();
  for (const s of pool.sections.filter((x) => x.issues.every((i) => i === "missing_key" || i === "missing_transcript") && !(x.area === "Listening" && x.first === 1 && x.last === 40)))
    for (const g of s.groups) {
      if (g.type === "other") continue;
      const skill = s.area === "Listening" ? "listening" : "reading";
      const e = types.get(`${skill}.${g.type}`) ?? { skill, type: g.type, questions: 0, groups: 0 };
      e.questions += g.items;
      e.groups++;
      types.set(`${skill}.${g.type}`, e);
    }
  return {
    module: "Academic", modes: list, combine: { exam: can("exam"), practice: can("practice") },
    types: [...types.values()].map((t) => ({ ...t, name: typeName[t.type] })).sort((a, b) => a.skill.localeCompare(b.skill) || a.name.localeCompare(b.name)),
  };
}
/** The time a learner should plan for: the test's own time, without the recovery allowances. */
export function minutesOf(x: Component) {
  if (x.skill === "reading") return (x.seconds ?? (x.complete ? FORMAT.reading.seconds : 1200)) / 60;
  if (x.skill === "listening") return (x.sections.reduce((n, s) => n + (s.duration ?? 0), 0) + FORMAT.listening.checkSeconds) / 60;
  if (x.skill === "writing") return x.tasks.reduce((n, t) => n + t.minutes, 0);
  return 14;
}

/* ----------------------------------------------------------------- content */

export async function withdrawnIds(ids: string[], tx: Connection = db) {
  if (!ids.length) return false;
  const list = `{${ids.join(",")}}`;
  return (await rows(sql`select 1 from catalog_edits where op='withdraw' and state<>'discarded' and entity=any(${list}::text[]) limit 1`, tx)).length > 0;
}
export const entityIds = (x: Component) => [x.paper?.id, ...x.sections.flatMap((s) => [s.id, ...s.groups]), ...x.tasks.map((t) => t.id), ...(x.speaking?.parts.map((p) => p.id) ?? [])].filter((i): i is string => Boolean(i));

/** Learner-visible content from the exam's own catalogue version. Never includes keys or transcripts. */
export async function content(v: string, x: Component): Promise<E.ComponentContent> {
  const out: E.ComponentContent = { sections: [], recordings: [], tasks: [], speaking: null };
  if (x.sections.length) {
    const found = await loadSections(v, x.sections.map((s) => s.id));
    out.sections = x.sections.map((s) => {
      const full = found.find((f) => f.id === s.id);
      if (!full) throw new Problem(409, "Part of this exam is no longer in the library.");
      return { ...full, groups: full.groups.filter((g) => s.groups.includes(g.id)) };
    });
    out.recordings = x.sections.filter((s) => s.audio).map((s, i, all) => ({
      asset: s.audio as string, label: all.length > 1 ? `Part ${i + 1}` : "The recording", startMs: s.clip?.startMs ?? null, endMs: s.clip?.endMs ?? null, seconds: s.duration,
    }));
  }
  const ids = [...x.tasks.map((t) => t.id), ...(x.speaking?.parts.map((p) => p.id) ?? [])];
  if (ids.length) {
    const prompts = await rows<{ id: string; body: string; cue: string | null; questions: string[] | null; area: string; asset: string | null; page: number | null; topic: string | null }>(sql`
      select p.id, b.body, p.cue, p.questions, p.area, p.asset, p.page, p.topic from prompts p join canonical b on b.v=p.v and b.id=p.canonical_id where p.v=${v} and p.id=any(${`{${ids.join(",")}}`}::text[])`);
    const get = (id: string) => {
      const p = prompts.find((y) => y.id === id);
      if (!p) throw new Problem(409, "Part of this exam is no longer in the library.");
      return p;
    };
    out.tasks = x.tasks.map((t) => {
      const p = get(t.id);
      return { id: p.id, body: p.body, questions: p.questions ?? [], cue: p.cue, area: p.area, asset: p.asset, page: p.page, part: t.part, minWords: t.minWords, minutes: t.minutes, images: p.asset ? [{ asset: p.asset, page: p.page }] : [] };
    });
    if (x.speaking)
      out.speaking = {
        topic: x.speaking.topic, origin: x.speaking.origin,
        parts: x.speaking.parts.map((s) => {
          const p = get(s.id);
          return { id: p.id, part: s.part, seconds: s.seconds, prepare: s.prepare, cue: p.cue, questions: p.questions ?? [], topic: p.topic };
        }),
      };
  }
  return out;
}

/* ----------------------------------------------------------------- session */

const itemsOf = (v: string, x: Component, tx: Connection) =>
  rows<Item & { number: number; kind: string | null }>(sql`
    select i.id, i.group_id, i.answer, i.explanation, i.number, b.kind from unnest(${`{${x.sections.flatMap((s) => s.groups).join(",")}}`}::text[]) with ordinality g(id, n)
    join blocks b on b.v=${v} and b.id=g.id join items i on i.v=b.v and i.group_id=b.id order by g.n, i.number`, tx);

/** Reject anything that does not belong to this component. Blank answers are allowed. */
async function checkPayload(exam: ExamRow, x: Component, payload: Submission, tx: Connection) {
  const wrong = () => new Problem(422, "These answers do not belong to this section");
  if (x.sections.length) {
    if (payload.kind !== "objective") throw wrong();
    const ids = new Set((await itemsOf(exam.v, x, tx)).map((i) => i.id));
    if (Object.keys(payload.answers).some((k) => !ids.has(k))) throw wrong();
  } else if (payload.kind !== "written" || payload.responses.length !== (x.speaking ? x.speaking.parts.length : x.tasks.length)) throw wrong();
}
const countWords = (t: string) => t.match(/\S+/gu)?.length ?? 0;

async function store(practice: string, payload: Submission, evaluation: string, result: unknown, tx: Connection) {
  const words = payload.kind === "written" ? payload.responses.reduce((n, t) => n + countWords(t), 0) : null;
  await tx.execute(sql`insert into submissions(session_id,payload,words,evaluation,result) values(${practice},${JSON.stringify(payload)},${words},${evaluation},${result ? JSON.stringify(result) : null})
    on conflict(session_id) do update set payload=excluded.payload,words=excluded.words,evaluation=excluded.evaluation,result=excluded.result,updated=now()`);
}

/** Close a component with the answers already stored. Runs once: the caller holds the exam lock. */
async function close(exam: ExamRow, row: ComponentRow, status: "submitted" | "expired" | "withdrawn", tx: Connection) {
  const x = exam.composition.components[row.position];
  const practice = row.practice_id as string;
  const [saved] = await rows<{ payload: Submission }>(sql`select payload from submissions where session_id=${practice}`, tx);
  let summary: Summary;
  if (x.sections.length) {
    const items = await itemsOf(exam.v, x, tx);
    const payload: Submission = saved?.payload.kind === "objective" ? saved.payload : { kind: "objective", answers: {} };
    const scored = score(items, payload.answers);
    const transcripts = await rows(sql`select id, transcript from sections where v=${exam.v} and id=any(${`{${x.sections.map((s) => s.id).join(",")}}`}::text[]) and transcript is not null order by page`, tx);
    const types = new Map<string, { type: string; name: string; correct: number; total: number }>();
    for (const [i, d] of scored.details.entries()) {
      const type = questionType(items[i].kind);
      const e = types.get(type) ?? { type, name: typeName[type], correct: 0, total: 0 };
      e.total++;
      if (d.correct) e.correct++;
      types.set(type, e);
    }
    summary = { raw: scored.raw, maximum: scored.maximum, unanswered: scored.details.filter((d) => !d.input).length, types: [...types.values()] };
    await store(practice, payload, "objective", { ...scored, transcripts }, tx);
  } else {
    const n = x.speaking ? x.speaking.parts.length : x.tasks.length;
    const payload: Submission = saved?.payload.kind === "written" ? saved.payload : { kind: "written", responses: Array.from({ length: n }, () => "") };
    const [{ recordings }] = await rows<{ recordings: number }>(sql`select count(distinct ordinal)::int recordings from speech_recordings where session_id=${practice}`, tx);
    summary = { words: payload.kind === "written" ? payload.responses.map(countWords) : [], recordings };
    await store(practice, payload, "unassessed", null, tx);
  }
  // An expired section ends at its deadline, not when the server noticed.
  const at = status === "expired" ? sql`least(now(), deadline)` : sql`now()`;
  await tx.execute(sql`update exam_components set status=${status}, finished=${at}, result=${JSON.stringify(summary)} where exam_id=${exam.id} and position=${row.position}`);
  await tx.execute(sql`update practices set status='completed', finished=(select finished from exam_components where exam_id=${exam.id} and position=${row.position}) where id=${practice}`);
  await tx.execute(sql`update exams set status='completed', finished=now() where id=${exam.id} and status='in_progress'
    and not exists(select 1 from exam_components where exam_id=${exam.id} and status in ('waiting','in_progress'))`);
}

/** Close any section whose time has passed. Safe to call repeatedly and from two requests at once. */
export async function settle(owner: string, id: string) {
  const due = await rows(sql`select 1 from exam_components x join exams e on e.id=x.exam_id where e.id=${id} and e.owner=${owner} and x.status='in_progress' and now()>x.deadline+make_interval(secs=>${ALLOWANCE.network})`);
  if (!due.length) return;
  await db.transaction(async (tx) => {
    const { exam, components } = await loadExam(owner, id, tx, true);
    for (const row of components) if (row.status === "in_progress" && row.late) await close(exam, row, "expired", tx);
  });
}

export async function startComponent(owner: string, id: string, position: number) {
  await settle(owner, id);
  const { exam: seen } = await loadExam(owner, id);
  // Checked again at launch: a corrected or withdrawn component is refused, never swapped.
  const pool = await poolFor(seen.v);
  const [{ v: current }] = await rows<{ v: string }>(sql`select v from publication`);
  const live = current === seen.v ? pool : await poolFor(current);
  return db.transaction(async (tx) => {
    const { exam, components } = await loadExam(owner, id, tx, true);
    const row = components[position];
    if (!row) throw new Problem(404, "Not found");
    if (row.status === "in_progress") return; // starting twice changes nothing
    if (row.status !== "waiting") throw closed();
    if (exam.status === "completed" || exam.status === "cancelled") throw new Problem(409, "This exam is finished.");
    if (components.some((x) => x.status === "in_progress")) throw new Problem(409, "Finish the section that is open first.");
    if (components.some((x) => x.position < position && x.status === "waiting")) throw new Problem(409, "The sections are taken in order.");
    const problems = check(exam.composition, live, position);
    if (problems.length) {
      await tx.execute(sql`update exam_components set status='withdrawn', finished=now() where exam_id=${id} and position=${position}`);
      await tx.execute(sql`update exams set status='completed', finished=now() where id=${id} and not exists(select 1 from exam_components where exam_id=${id} and status in ('waiting','in_progress'))`);
      return problems.map((p) => p.text).join(" ");
    }
    const x = exam.composition.components[position];
    const practice = await one<{ id: string }>(sql`insert into practices(owner,v,skill,mode,seconds,status) values(${owner},${exam.v},${x.skill},'exam',${x.seconds},'in_progress') returning id`, tx);
    const entities = x.paper ? [x.paper.id] : x.sections.length ? x.sections.map((s) => s.id) : x.speaking ? x.speaking.parts.map((p) => p.id) : x.tasks.map((t) => t.id);
    for (const [ordinal, entity] of entities.entries()) await tx.execute(sql`insert into selections values(${practice.id},${exam.v},${entity},${ordinal},null)`);
    await tx.execute(sql`update exam_components set status='in_progress', practice_id=${practice.id}, started=now(), deadline=now()+make_interval(secs=>${x.seconds}::int) where exam_id=${id} and position=${position}`);
    await tx.execute(sql`update exams set status='in_progress', started=coalesce(started,now()) where id=${id}`);
  });
}

export async function saveDraft(owner: string, id: string, position: number, q: z.infer<typeof E.examDraft>) {
  await settle(owner, id);
  return db.transaction(async (tx) => {
    const { exam, components } = await loadExam(owner, id, tx, true);
    const row = components[position];
    if (!row) throw new Problem(404, "Not found");
    if (row.status !== "in_progress" || row.late) throw closed();
    if (q.revision !== row.revision) throw new Problem(412, "This exam is open in another window with newer answers.");
    if (q.payload) {
      await checkPayload(exam, exam.composition.components[position], q.payload, tx);
      await store(row.practice_id as string, q.payload, "draft", null, tx);
    }
    // The recording only moves forward, so a reload never offers a replay.
    const a = row.progress.heard;
    const b = q.progress.heard;
    const later = !a || (b && (b.clip > a.clip || (b.clip === a.clip && (b.ended || b.at >= a.at) && !(a.ended && !b.ended)))) ? (b ?? a) : a;
    const progress: E.ComponentProgress = { ...row.progress, ...q.progress, ...(later ? { heard: later } : {}) };
    return one<{ revision: number; remaining: number | null }>(sql`update exam_components set revision=revision+1, progress=${JSON.stringify(progress)} where exam_id=${id} and position=${position}
      returning revision, extract(epoch from deadline-now())::float8 remaining`, tx);
  });
}

/** Hand in a section. Repeating the request after a lost response returns the same state. */
export async function submitComponent(owner: string, id: string, position: number, payload: Submission | null) {
  await settle(owner, id);
  await db.transaction(async (tx) => {
    const { exam, components } = await loadExam(owner, id, tx, true);
    const row = components[position];
    if (!row) throw new Problem(404, "Not found");
    if (["submitted", "expired", "withdrawn"].includes(row.status)) return;
    if (row.status !== "in_progress") throw closed();
    if (payload) {
      await checkPayload(exam, exam.composition.components[position], payload, tx);
      await store(row.practice_id as string, payload, "draft", null, tx);
    }
    await close(exam, row, "submitted", tx);
  });
}

/** End the exam now: open work is handed in as saved, sections not started are left out. */
export async function endExam(owner: string, id: string) {
  await settle(owner, id);
  await db.transaction(async (tx) => {
    const { exam, components } = await loadExam(owner, id, tx, true);
    if (exam.status === "completed" || exam.status === "cancelled") return;
    if (exam.status === "ready") {
      await tx.execute(sql`update exam_components set status='skipped' where exam_id=${id}`);
      await tx.execute(sql`update exams set status='cancelled', finished=now() where id=${id}`);
      return;
    }
    await tx.execute(sql`update exam_components set status='skipped' where exam_id=${id} and status='waiting'`);
    for (const row of components) if (row.status === "in_progress") await close(exam, row, "submitted", tx);
    await tx.execute(sql`update exams set status='completed', finished=coalesce(finished,now()) where id=${id}`);
  });
}

/* ------------------------------------------------------------------- views */

export function summary(exam: ExamRow, components: ComponentRow[]): z.infer<typeof E.examSummary> {
  return {
    id: exam.id, module: exam.module, kind: exam.kind, tier: exam.tier, timing: exam.timing, status: exam.status, seed: exam.seed,
    title: exam.composition.title ?? TITLES[exam.kind], created: exam.created, started: exam.started, finished: exam.finished,
    components: components.map((r) => {
      const x = exam.composition.components[r.position];
      return { position: r.position, skill: r.skill, status: r.status, provenance: x.provenance, title: x.title, detail: x.detail, seconds: r.seconds, remaining: r.status === "in_progress" ? r.remaining : null, repeat: x.repeat };
    }),
  };
}

export async function detail(owner: string, id: string) {
  await settle(owner, id);
  let { exam, components } = await loadExam(owner, id);
  let active: E.ExamActive | null = null;
  let open = components.find((x) => x.status === "in_progress");
  if (open && (await withdrawnIds(entityIds(exam.composition.components[open.position])))) {
    // Withdrawn while open: stop showing it, keep the answers.
    const position = open.position;
    await db.transaction(async (tx) => {
      const now = await loadExam(owner, id, tx, true);
      if (now.components[position].status === "in_progress") await close(now.exam, now.components[position], "withdrawn", tx);
    });
    ({ exam, components } = await loadExam(owner, id));
    open = undefined;
  }
  if (open) {
    const x = exam.composition.components[open.position];
    const [saved] = await rows<{ payload: Submission }>(sql`select payload from submissions where session_id=${open.practice_id}`);
    active = {
      position: open.position, skill: open.skill, practice: open.practice_id as string, revision: open.revision, started: open.started as string, seconds: open.seconds,
      remaining: open.remaining, progress: open.progress, payload: saved?.payload ?? null, content: await content(exam.v, x),
    };
  }
  const { results } = await import("./results");
  return { ...summary(exam, components), notes: exam.composition.notes, active, results: exam.status === "completed" ? await results(exam, components) : null };
}

export async function listExams(owner: string, limit: number, offset: number) {
  const exams = await rows<ExamRow>(sql`${examSelect} where owner=${owner} and status<>'cancelled' order by created desc limit ${limit} offset ${offset}`);
  if (!exams.length) return [];
  const all = await rows<ComponentRow>(sql`${componentSelect} where exam_id=any(${`{${exams.map((e) => e.id).join(",")}}`}::uuid[]) order by position`);
  return exams.map((e) => summary(e, all.filter((x) => x.exam_id === e.id)));
}

