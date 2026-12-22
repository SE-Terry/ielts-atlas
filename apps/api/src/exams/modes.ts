/** Which Academic exams can be composed right now. Shared by the catalogue, the study planner and the admin portal. */
import type * as E from "../../../../packages/contracts/exams";
import { typeName } from "../learning/evidence";
import { FORMAT } from "./format";
import { type Component, type Context, generate } from "./generate";
import { poolFor } from "./pool";
import type { Pool } from "./resource";

const MODES: { kind: E.ExamKind; tiers: E.ExamTier[] }[] = [
  { kind: "full", tiers: ["exam", "practice"] },
  { kind: "listening", tiers: ["exam", "practice"] },
  { kind: "reading", tiers: ["exam", "practice"] },
  { kind: "writing", tiers: ["exam", "practice"] },
  { kind: "speaking", tiers: ["exam", "practice"] },
  { kind: "adaptive", tiers: ["practice"] },
];
/** Availability is decided by the generator itself, so a mode is offered only when it can be composed. */
export const modes = async (v: string): Promise<E.ExamModes> => modesOf(await poolFor(v));
/** The same answer for any pool: the admin portal also asks what a proposed approval would open. */
export function modesOf(pool: Pool): E.ExamModes {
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
