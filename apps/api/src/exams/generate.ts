/**
 * Deterministic composition of Academic examinations. Pure: the same request, seed, catalogue pool
 * and learner history always give the same composition. No database, clock or AI.
 * See docs/phase8-exam-engine.md.
 */
import { createHash } from "node:crypto";
import type { ExamKind, ExamSkill, ExamTier, ExamTiming, Provenance, QuestionTypeId } from "../../../../packages/contracts/exams";
import { OBJECTIVE_COMPETENCIES, type QuestionType, typeName } from "../learning/evidence";
import { FORMAT, listeningSeconds, ORDER, speakingSeconds } from "./format";
import { type Certified, hashOf, type Issue, type Paper, type Pool, type Section, type Task } from "./resource";

export const GENERATOR = 1;
export type Exposure = Record<string, { count: number; last: string }>;
export type Need = { id: string; state: "insufficient" | "developing" | "needs_work" | "strength"; samples: number };
export type Request = {
  kind: ExamKind;
  tier: ExamTier;
  timing: ExamTiming;
  seed: string;
  skills?: ExamSkill[];
  skill?: "reading" | "listening";
  type?: QuestionTypeId;
};
export type Context = { pool: Pool; exposure: Exposure; recentVisuals: string[]; needs: Need[] };

export type CSection = { id: string; source: string; test: string | null; first: number; last: number; groups: string[]; digest: string; audio: string | null; clip: { startMs: number; endMs: number } | null; duration: number | null };
export type CTask = { id: string; part: 1 | 2; canonical: string; visual: string | null; asset: string | null; page: number | null; minutes: number; minWords: number; digest: string };
export type CPart = { id: string; part: 1 | 2 | 3; seconds: number; prepare: number; digest: string };
export type Component = {
  skill: ExamSkill;
  provenance: Provenance;
  title: string;
  detail: string;
  seconds: number | null;
  repeat: boolean;
  /** A complete 40-question test in approved form: the only thing a raw score is compared to bands for. */
  complete: boolean;
  paper: { id: string; name: string; source: string; digest: string } | null;
  sections: CSection[];
  tasks: CTask[];
  speaking: { scenario: string | null; topic: string | null; origin: "source" | "editorial" | "practice"; parts: CPart[] } | null;
};
export type Composition = {
  generator: number;
  module: "Academic";
  kind: ExamKind;
  tier: ExamTier;
  timing: ExamTiming;
  seed: string;
  v: string;
  title: string;
  notes: string[];
  components: Component[];
};
export type Reason = { code: string; skill: ExamSkill | null; text: string };
export type Outcome = { ok: true; composition: Composition } | { ok: false; reasons: Reason[] };

const NAME: Record<ExamSkill, string> = { listening: "Listening", reading: "Reading", writing: "Writing", speaking: "Speaking" };
export const TITLES: Record<ExamKind, string> = {
  full: "Academic mock examination",
  reading: "Academic Reading",
  listening: "Listening",
  writing: "Academic Writing",
  speaking: "Speaking",
  combination: "Combined sections",
  question_type: "Question-type test",
  adaptive: "Adaptive set",
};
const rank = (seed: string, id: string) => createHash("sha256").update(`${seed}|${id}`).digest("hex");
/** Practice may use an entry whose key page or transcript is not stored; an examination may not. */
const SOFT: Issue[] = ["missing_key", "missing_transcript"];
const practiceReady = (x: { issues: Issue[] }) => x.issues.every((i) => SOFT.includes(i));
const approved = <T extends { certified: Certified; issues: Issue[] }>(x: T) => x.certified !== null && x.issues.length === 0;
const label = (c: Certified, normal: Provenance): Provenance => (c?.basis === "synthetic" ? "synthetic" : normal);

class Picker {
  constructor(
    private seed: string,
    private exposure: Exposure,
  ) {}
  seen(ids: string[]) {
    return ids.reduce((n, id) => Math.max(n, this.exposure[id]?.count ?? 0), 0);
  }
  /** Never attempted first, then least attempted, then longest ago, then the seed. */
  sort<T>(list: T[], ids: (x: T) => string[], bias: (x: T) => number = () => 0): T[] {
    const last = (x: T) => ids(x).reduce((d, id) => ((this.exposure[id]?.last ?? "") > d ? (this.exposure[id]?.last ?? "") : d), "");
    return list
      .map((x) => ({ x, seen: this.seen(ids(x)), last: last(x), bias: bias(x), r: rank(this.seed, ids(x)[0]) }))
      .sort((a, b) => a.seen - b.seen || a.last.localeCompare(b.last) || a.bias - b.bias || a.r.localeCompare(b.r))
      .map((e) => e.x);
  }
}

const cSection = (s: Section, groups = s.groups): CSection => ({
  id: s.id, source: s.source, test: s.test, first: Math.min(...groups.map((g) => g.first)), last: Math.max(...groups.map((g) => g.last)),
  groups: groups.map((g) => g.id), digest: s.digest, audio: s.audio, clip: s.bounds, duration: s.duration,
});
const questions = (sections: CSection[], pool: Pool) =>
  sections.reduce((n, c) => n + (pool.sections.find((s) => s.id === c.id)?.groups.filter((g) => c.groups.includes(g.id)).reduce((m, g) => m + g.items, 0) ?? 0), 0);
const audioSeconds = (sections: CSection[]) => sections.reduce((n, s) => n + (s.duration ?? 0), 0);

function objectiveTime(skill: "reading" | "listening", timing: ExamTiming, sections: CSection[], count: number, complete: boolean): number | null {
  if (timing === "untimed") return null;
  if (skill === "reading") return complete ? FORMAT.reading.seconds : count * 90;
  // Timed practice may replay, so it allows half as much again; an examination plays once.
  return listeningSeconds(audioSeconds(sections) * (timing === "strict" ? 1 : 1.5));
}

/* ---------------------------------------------------------------- objective */

const paperIds = (p: Paper) => [p.id, ...p.sections.map((s) => s.id)];
function fromPaper(p: Paper, req: Request, pick: Picker, provenance: Provenance): Component {
  const sections = p.sections.map((s) => cSection(s));
  return {
    skill: p.skill, provenance, repeat: pick.seen(paperIds(p)) > 0, complete: true,
    title: p.skill === "reading" ? "Academic Reading" : "Listening",
    detail: p.skill === "reading" ? "One original paper: 3 passages, 40 questions" : "One original test: 4 parts, 40 questions",
    seconds: objectiveTime(p.skill, req.timing, sections, 40, true),
    paper: { id: p.id, name: p.name, source: p.source, digest: p.digest }, sections, tasks: [], speaking: null,
  };
}

/** Independently approved parts whose original numbers join up to exactly 1-40, from different tests. */
export function assemble(list: Section[], count: number): Section[] | null {
  const walk = (chosen: Section[], next: number): Section[] | null => {
    if (chosen.length === count) return next === 41 ? chosen : null;
    for (const s of list) {
      if (s.first !== next || chosen.some((c) => c.id === s.id || (c.test !== null && c.test === s.test) || (c.audio !== null && c.audio === s.audio))) continue;
      const done = walk([...chosen, s], s.last + 1);
      if (done) return done;
    }
    return null;
  };
  return walk([], 1);
}

function objective(skill: "reading" | "listening", req: Request, ctx: Context, pick: Picker): Component | Reason {
  const papers = ctx.pool.papers.filter((p) => p.skill === skill);
  const whole = pick.sort(papers.filter(req.tier === "exam" ? approved : practiceReady), paperIds);
  if (req.tier === "exam") {
    const parts = pick.sort(ctx.pool.sections.filter((s) => s.area === (skill === "reading" ? "Academic Reading" : "Listening") && approved(s)), (s) => [s.id]);
    const slots = skill === "reading" ? 3 : 4;
    const joined = assemble(parts, slots);
    // Strategy A first. An assembled paper is used when no complete one exists or all have been attempted.
    const fresh = whole.length > 0 && pick.seen(paperIds(whole[0])) === 0;
    if (whole.length && (fresh || !joined || joined.some((s) => pick.seen([s.id]) > 0))) return fromPaper(whole[0], req, pick, label(whole[0].certified, "certified_paper"));
    if (joined) {
      const sections = joined.map((s) => cSection(s));
      return {
        skill, provenance: joined.some((s) => s.certified?.basis === "synthetic") ? "synthetic" : "assembled", repeat: joined.some((s) => pick.seen([s.id]) > 0), complete: true,
        title: skill === "reading" ? "Academic Reading" : "Listening", detail: `Assembled from ${slots} independently approved ${skill === "reading" ? "passages" : "parts"}, 40 questions`,
        seconds: objectiveTime(skill, req.timing, sections, 40, true), paper: null, sections, tasks: [], speaking: null,
      };
    }
    // Only papers put forward for the owner's decision are waiting. The others stay practice material.
    const open = papers.filter((p) => !p.issues.length && !p.certified);
    const waiting = open.filter((p) => p.review === "proposed").length;
    const rest = open.length - waiting;
    return {
      code: `${skill}_not_approved`, skill,
      text: open.length
        ? `${waiting ? `${waiting} complete ${NAME[skill]} ${waiting === 1 ? "paper is" : "papers are"} waiting for approval${rest ? `, and ${rest} more ${rest === 1 ? "is" : "are"} for practice only` : ""}` : `${rest} complete ${NAME[skill]} ${rest === 1 ? "paper is" : "papers are"} for practice only`}. None can be used under test conditions yet.`
        : `There is no complete ${NAME[skill]} paper in the library yet.`,
    };
  }
  if (whole.length) return fromPaper(whole[0], req, pick, label(whole[0].certified, whole[0].certified ? "certified_paper" : "awaiting_review"));
  // Practice set: separate published exercises, never a whole-test recording next to its own extracts.
  const units = pick.sort(ctx.pool.sections.filter((s) => s.area === (skill === "reading" ? "Academic Reading" : "Listening") && practiceReady(s) && !(s.first === 1 && s.last === 40)), (s) => [s.id]);
  if (!units.length) return { code: `${skill}_no_practice`, skill, text: `There is no published ${NAME[skill]} practice material yet.` };
  const chosen = units.slice(0, skill === "reading" ? 3 : 4);
  return practiceSet(skill, chosen.map((s) => cSection(s)), req, ctx, pick, `${chosen.length} separate ${skill === "reading" ? "passages" : "exercises"}`);
}

function practiceSet(skill: "reading" | "listening", sections: CSection[], req: Request, ctx: Context, pick: Picker, what: string): Component {
  const count = questions(sections, ctx.pool);
  const synthetic = sections.some((c) => ctx.pool.sections.find((s) => s.id === c.id)?.certified?.basis === "synthetic");
  return {
    skill, provenance: synthetic ? "synthetic" : "practice_set", repeat: sections.some((s) => pick.seen([s.id]) > 0), complete: false,
    title: skill === "reading" ? "Academic Reading" : "Listening", detail: `${what}, ${count} questions`,
    seconds: objectiveTime(skill, req.timing, sections, count, false), paper: null, sections, tasks: [], speaking: null,
  };
}

/** Whole question groups of the wanted types, from different sections, unseen first. */
function byType(skill: "reading" | "listening", types: QuestionType[], max: number, ctx: Context, pick: Picker): CSection[] {
  const area = skill === "reading" ? "Academic Reading" : "Listening";
  const pool = ctx.pool.sections.filter((s) => s.area === area && practiceReady(s) && !(s.area === "Listening" && s.first === 1 && s.last === 40) && s.groups.some((g) => types.includes(g.type)));
  return pick
    .sort(pool, (s) => [s.id], (s) => Math.min(...s.groups.filter((g) => types.includes(g.type)).map((g) => types.indexOf(g.type))))
    .slice(0, max)
    .map((s) => cSection(s, s.groups.filter((g) => types.includes(g.type))));
}

/* ------------------------------------------------------- writing, speaking */

function writing(req: Request, ctx: Context, pick: Picker, parts: (1 | 2)[] = [1, 2]): Component | Reason {
  const ok = ctx.pool.tasks.filter(req.tier === "exam" ? approved : practiceReady);
  const recent = ctx.recentVisuals;
  // Visual variety: a kind of visual not used recently comes before one that was.
  const first = pick.sort(ok.filter((t) => t.part === 1), (t) => [t.id], (t) => { const i = recent.indexOf(t.visual ?? ""); return i < 0 ? 0 : recent.length - i; });
  const second = pick.sort(ok.filter((t) => t.part === 2), (t) => [t.id]);
  const chosen: Task[] = [];
  if (parts.includes(1) && first.length) chosen.push(first[0]);
  if (parts.includes(2) && second.length) {
    const other = chosen[0];
    const different = second.find((t) => !other || (t.canonical !== other.canonical && !t.themes.some((x) => other.themes.includes(x))));
    chosen.push(different ?? second[0]);
  }
  if (chosen.length !== parts.length) {
    const missing = parts.filter((p) => !chosen.some((c) => c.part === p));
    return {
      code: req.tier === "exam" ? "writing_not_approved" : "writing_no_practice", skill: "writing",
      text: req.tier === "exam" ? `No Academic Writing Task ${missing.join(" or Task ")} is approved for examinations yet.` : `No Academic Writing Task ${missing.join(" or Task ")} is available.`,
    };
  }
  const tasks = chosen.map((t): CTask => {
    const f = FORMAT.writing.tasks[t.part - 1];
    return { id: t.id, part: t.part, canonical: t.canonical, visual: t.visual, asset: t.asset, page: t.page, minutes: f.minutes, minWords: f.minWords, digest: t.digest };
  });
  const minutes = tasks.reduce((n, t) => n + t.minutes, 0);
  return {
    skill: "writing", complete: parts.length === 2, repeat: chosen.some((t) => pick.seen([t.id]) > 0),
    provenance: chosen.some((t) => t.certified?.basis === "synthetic") ? "synthetic" : req.tier === "exam" ? "assembled" : "practice_set",
    title: "Academic Writing", detail: parts.length === 2 ? "Task 1 (visual) and Task 2 (essay)" : `Task ${parts[0]}`,
    seconds: req.timing === "untimed" ? null : minutes * 60, paper: null, sections: [], tasks, speaking: null,
  };
}

function speaking(req: Request, ctx: Context, pick: Picker): Component | Reason {
  const seconds = req.timing === "untimed" ? null : speakingSeconds();
  const build = (members: { id: string; part: 1 | 2 | 3; digest: string }[], topic: string | null, scenario: string | null, origin: "source" | "editorial" | "practice", provenance: Provenance): Component => ({
    skill: "speaking", provenance, complete: true, repeat: members.some((m) => pick.seen([m.id]) > 0), title: "Speaking",
    detail: `Parts 1 to 3${topic ? `, ${topic}` : ""}`, seconds, paper: null, sections: [], tasks: [],
    speaking: { scenario, topic, origin, parts: members.map((m) => ({ id: m.id, part: m.part, digest: m.digest, seconds: FORMAT.speaking.parts[m.part - 1].seconds, prepare: FORMAT.speaking.parts[m.part - 1].prepare })) },
  });
  // Practice may also use a curated scenario that is still waiting for approval. Either way it is labelled as curated.
  const ready = pick.sort(ctx.pool.scenarios.filter(req.tier === "exam" ? approved : practiceReady), (s) => [s.id, ...s.members.map((m) => m.id)], (s) => (approved(s) ? 0 : 1));
  if (ready.length) return build(ready[0].members, ready[0].topic, ready[0].id, ready[0].origin, label(ready[0].certified, ready[0].origin === "source" ? "certified_paper" : "curated_scenario"));
  if (req.tier === "exam") return { code: "speaking_not_approved", skill: "speaking", text: "No complete Speaking scenario (Parts 1 to 3) is approved for examinations yet." };
  // Practice: a cue card with a discussion filed under the same topic by the same source.
  const usable = ctx.pool.speaking.filter((s) => !s.issues.length);
  const key = (s: { source: string; topic: string | null }) => (s.topic ? `${s.source}|${s.topic.trim().toLowerCase()}` : null);
  const topics = new Set(usable.filter((s) => s.part === 3).map(key));
  const cue = pick.sort(usable.filter((s) => s.part === 2 && key(s) && topics.has(key(s))), (s) => [s.id])[0];
  const intro = pick.sort(usable.filter((s) => s.part === 1 && s.topic?.toLowerCase() !== cue?.topic?.toLowerCase()), (s) => [s.id])[0];
  const talk = cue && pick.sort(usable.filter((s) => s.part === 3 && key(s) === key(cue)), (s) => [s.id])[0];
  if (!cue || !intro || !talk) return { code: "speaking_no_practice", skill: "speaking", text: "There are not enough linked Speaking questions for a three-part practice." };
  return build([intro, cue, talk], cue.topic, null, "practice", "practice_set");
}

/* --------------------------------------------------------------- generation */

const isReason = (x: Component | Reason): x is Reason => "code" in x;
const NEED = { needs_work: 3, insufficient: 2, developing: 1, strength: 0 } as const;

function adaptive(req: Request, ctx: Context, pick: Picker): { parts: (Component | Reason)[]; notes: string[] } {
  const notes: string[] = [];
  const parts: (Component | Reason)[] = [];
  const state = new Map(ctx.needs.map((n) => [n.id, n]));
  const known = ctx.needs.some((n) => n.samples > 0);
  for (const skill of ["listening", "reading"] as const) {
    const comps = OBJECTIVE_COMPETENCIES.filter((c) => c.skill === skill)
      .map((c) => ({ c, need: NEED[state.get(c.id)?.state ?? "insufficient"], weak: state.get(c.id)?.state === "needs_work" }))
      .sort((a, b) => b.need - a.need || rank(req.seed, a.c.id).localeCompare(rank(req.seed, b.c.id)));
    // Up to three areas per skill, the weakest first; strengths only when nothing else is left.
    const chosen = comps.filter((x) => x.need > 0).slice(0, 3);
    const types = (chosen.length ? chosen : comps.slice(0, 1)).flatMap((x) => x.c.types);
    const sections = byType(skill, types, 2, ctx, pick);
    if (!sections.length) continue;
    parts.push(practiceSet(skill, sections, req, ctx, pick, "Chosen from your results"));
    const weak = comps.filter((x) => x.weak).slice(0, 3);
    if (weak.length) notes.push(`${NAME[skill]} concentrates on ${weak.map((x) => x.c.name.replace(/ \(.*/, "").toLowerCase()).join(", ")}, where your results are weakest.`);
  }
  const task = state.get("writing.task")?.state === "needs_work" ? 2 : state.get("writing.task")?.samples ? 1 : Number.parseInt(rank(req.seed, "task").slice(0, 2), 16) % 2 ? 1 : 2;
  const w = writing(req, ctx, pick, [task as 1 | 2]);
  if (!isReason(w)) parts.push(w);
  if (!known) notes.push("You have no results yet, so this set covers a spread of question types. Later sets follow your results.");
  notes.push("The choice adapts between sets, not while you answer.");
  if (!parts.length) parts.push({ code: "adaptive_no_material", skill: null, text: "There is not enough published material for an adaptive set." });
  return { parts, notes };
}

export function generate(req: Request, ctx: Context): Outcome {
  const pick = new Picker(req.seed, ctx.exposure);
  const notes: string[] = [];
  let parts: (Component | Reason)[] = [];
  let title = TITLES[req.kind];
  if ((req.tier === "exam") !== (req.timing === "strict")) return { ok: false, reasons: [{ code: "invalid_timing", skill: null, text: "Examinations use test timing. Practice is timed or untimed." }] };
  if (["question_type", "adaptive"].includes(req.kind) && req.tier === "exam")
    return { ok: false, reasons: [{ code: "practice_only", skill: null, text: "This kind of set is practice, not an examination." }] };
  const one = (s: ExamSkill) => (s === "writing" ? writing(req, ctx, pick) : s === "speaking" ? speaking(req, ctx, pick) : objective(s, req, ctx, pick));
  if (req.kind === "question_type") {
    const { skill, type } = req;
    if (!skill || !type) return { ok: false, reasons: [{ code: "invalid_request", skill: null, text: "Choose a skill and a question type." }] };
    const sections = byType(skill, [type], 3, ctx, pick);
    title = `${typeName[type]} (${NAME[skill]})`;
    parts = sections.length ? [practiceSet(skill, sections, req, ctx, pick, typeName[type])] : [{ code: "type_no_material", skill, text: `There is no published ${NAME[skill]} material with ${typeName[type].toLowerCase()} questions.` }];
  } else if (req.kind === "adaptive") {
    const a = adaptive(req, ctx, pick);
    parts = a.parts;
    notes.push(...a.notes);
  } else if (req.kind === "combination") {
    const skills = ORDER.filter((s) => req.skills?.includes(s));
    if (skills.length < 2 || skills.length !== req.skills?.length) return { ok: false, reasons: [{ code: "invalid_request", skill: null, text: "Choose at least two different skills." }] };
    parts = skills.map(one);
    title = skills.map((s) => NAME[s]).join(" + ");
  } else if (req.kind === "full") {
    parts = ORDER.map(one);
    if (req.tier === "practice") {
      // A rehearsal must still be a whole test: separate exercises do not make one.
      parts = parts.map((p) => (isReason(p) || p.complete ? p : { code: `${p.skill}_no_complete_paper`, skill: p.skill, text: `There is no complete ${NAME[p.skill]} paper in the library yet.` }));
      title = "Full practice test";
    }
  } else parts = [one(req.kind)];

  const reasons = parts.filter(isReason);
  if (reasons.length) return { ok: false, reasons };
  const components = parts as Component[];
  if (components.some((c) => c.repeat)) notes.push("Some of this material is from an earlier attempt, because nothing new of its kind is left.");
  const composition: Composition = { generator: GENERATOR, module: "Academic", kind: req.kind, tier: req.tier, timing: req.timing, seed: req.seed, v: ctx.pool.v, title, notes, components };
  const problems = check(composition, ctx.pool);
  return problems.length ? { ok: false, reasons: problems } : { ok: true, composition };
}

/**
 * Independent check of a composition against a pool: run on every new composition, and again when a
 * component is about to start. A revised or withdrawn component is reported, never replaced.
 */
export function check(c: Composition, pool: Pool, only?: number): Reason[] {
  const out: Reason[] = [];
  const bad = (skill: ExamSkill, code: string, text: string) => out.push({ code, skill, text });
  for (const [i, x] of c.components.entries()) {
    if (only !== undefined && only !== i) continue;
    const need = c.tier === "exam" ? approved : practiceReady;
    if (x.skill === "reading" || x.skill === "listening") {
      const found = x.sections.map((s) => pool.sections.find((p) => p.id === s.id && p.digest === s.digest && p.area === (x.skill === "reading" ? "Academic Reading" : "Listening")));
      if (!found.length || found.some((s) => !s)) bad(x.skill, "changed", `The ${NAME[x.skill]} material was corrected or removed.`);
      else if (x.paper) {
        const p = pool.papers.find((q) => q.id === x.paper?.id && q.digest === x.paper.digest);
        if (!p || !need(p)) bad(x.skill, "not_eligible", `The ${NAME[x.skill]} paper is no longer available for this kind of exam.`);
      } else if (found.some((s) => s && !need(s) && c.tier === "exam") || found.some((s) => s && !practiceReady(s))) bad(x.skill, "not_eligible", `Part of the ${NAME[x.skill]} material is no longer available.`);
      if (new Set(x.sections.map((s) => s.id)).size !== x.sections.length) bad(x.skill, "duplicate", "The same section was selected twice.");
      if (x.complete) {
        const numbers = x.sections.flatMap((s) => Array.from({ length: s.last - s.first + 1 }, (_, n) => s.first + n));
        if (numbers.length !== 40 || numbers.some((n, k) => n !== k + 1)) bad(x.skill, "numbering", "The paper does not have questions 1 to 40.");
      }
    }
    for (const t of x.tasks) {
      const p = pool.tasks.find((q) => q.id === t.id && q.digest === t.digest);
      if (!p) bad("writing", "changed", `Writing Task ${t.part} was corrected or removed.`);
      else if (!need(p)) bad("writing", "not_eligible", `Writing Task ${t.part} is no longer available for this kind of exam.`);
    }
    if (x.skill === "writing" && new Set(x.tasks.map((t) => t.canonical)).size !== x.tasks.length) bad("writing", "duplicate", "The same Writing task was selected twice.");
    if (x.speaking) {
      const members = x.speaking.parts.map((s) => pool.speaking.find((p) => p.id === s.id && p.digest === s.digest && p.part === s.part));
      if (members.some((m) => !m)) bad("speaking", "changed", "A Speaking part was corrected or removed.");
      else if (members.some((m) => m?.issues.length)) bad("speaking", "not_eligible", "A Speaking part is no longer available.");
      else if (c.tier === "exam") {
        const s = pool.scenarios.find((q) => q.id === x.speaking?.scenario);
        if (!s || !approved(s) || s.digest !== hashOf(x.speaking.parts.map((p) => p.digest))) bad("speaking", "not_eligible", "The Speaking scenario is no longer approved.");
      }
    }
  }
  return out;
}
