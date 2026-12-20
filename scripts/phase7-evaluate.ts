/**
 * Phase 7 recommendation evaluation (brief §57). Runs the deterministic planner for ten synthetic
 * profiles against the real catalogue, courses and books of the isolated Phase 7 development
 * database, and writes a report plus example outputs under reports/ (git-ignored).
 * Read-only: nothing is written to the database.
 *
 *   node --env-file=.env.phase7-dev --import tsx scripts/phase7-evaluate.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import type { LearningFields } from "../packages/contracts/learning";
import { pool } from "../packages/database";
import { version } from "../apps/api/src/routes";
import { buildEvidence, type EvidenceInput, type ObjectiveRecord, type ReportRecord } from "../apps/api/src/learning/evidence";
import { addDays, type EngineInput, plan } from "../apps/api/src/learning/engine";
import { loadBooks, loadCandidates, loadCourses } from "../apps/api/src/learning/store";

const db = new URL(String(process.env.DATABASE_URL));
if (db.host !== "127.0.0.1:55491" || !["/atlas_p7_dev", "/atlas_p7_rc"].includes(db.pathname)) throw new Error("Phase 7 development database only");

const TODAY = new Date().toISOString().slice(0, 10);
const owner = "phase7-evaluation";
const v = await version();
const [candidates, courses, books] = await Promise.all([loadCandidates(owner, v, "Academic"), loadCourses(owner), loadBooks(owner)]);

const base: LearningFields = {
  objective: "exam", level: null, official: null, skillTargets: {}, examPlan: "none", days: [1, 2, 3, 4, 5], minutes: 45, sessionMinutes: null,
  unavailable: [], style: "mixed", emphasis: "balanced", focus: [], series: "auto", startingResource: null, onboarding: { status: "completed", step: 5 },
};
const objective = (skill: "reading" | "listening", type: ObjectiveRecord["items"][number]["type"], rate: number, sessions = 4): ObjectiveRecord[] =>
  Array.from({ length: sessions }, (_, i) => ({
    session: `eval-${skill}-${type}-${i}`, skill, entity: `e-${skill}-${i}`, at: addDays(TODAY, -3 - i * 4) + "T10:00:00Z", first: true, diagnostic: false,
    items: Array.from({ length: 8 }, (_, k) => ({ type, correct: k < Math.round(8 * rate) })),
  }));
const writing = (n: number, b: [number, number, number, number], cats: string[] = []): ReportRecord[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `00000000-0000-4000-8000-00000000000${i}`, skill: "writing", at: addDays(TODAY, -2 - i * 5) + "T10:00:00Z", heardAudio: false, annotations: cats,
    criteria: [["task_response", b[0]], ["coherence_cohesion", b[1]], ["lexical_resource", b[2]], ["grammatical_range_accuracy", b[3]]].map(([criterion, band]) => ({ criterion: String(criterion), band: Number(band) })),
  }));
const speaking = (n: number, b: [number, number, number, number | null], heard = false): ReportRecord[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `00000000-0000-4000-9000-00000000000${i}`, skill: "speaking", at: addDays(TODAY, -1 - i * 6) + "T10:00:00Z", heardAudio: heard, annotations: [],
    criteria: [["fluency_coherence", b[0]], ["lexical_resource", b[1]], ["grammatical_range_accuracy", b[2]], ["pronunciation", b[3]]].map(([criterion, band]) => ({ criterion: String(criterion), band: band as number | null })),
  }));

type Case = { name: string; fields: Partial<LearningFields>; target: number | null; exam: number | null; evidence?: Partial<EvidenceInput>; tweak?: (i: EngineInput) => void };
const cases: Case[] = [
  { name: "Foundation learner", fields: { level: "starting", style: "textbook", minutes: 30, emphasis: "vocabulary" }, target: 5, exam: null },
  { name: "Targeting about band 5", fields: { level: "building", examPlan: "booked" }, target: 5, exam: 90 },
  { name: "Targeting about band 6.5", fields: { level: "confident", examPlan: "booked", minutes: 60 }, target: 6.5, exam: 60 },
  { name: "Targeting a higher band", fields: { level: "advanced", examPlan: "booked", minutes: 60, official: { overall: 7 } }, target: 7.5, exam: 30, evidence: { official: { overall: 7 } } },
  { name: "No examination date", fields: { objective: "proficiency", level: "building" }, target: null, exam: null },
  { name: "Limited study availability", fields: { level: "building", days: [2, 6], minutes: 15 }, target: 6, exam: null },
  { name: "Strong Reading, weaker Writing", fields: { level: "confident" }, target: 6.5, exam: null,
    evidence: { objective: [...objective("reading", "verification", 0.9), ...objective("reading", "matching", 0.85)], reports: writing(3, [5.5, 5, 5.5, 5], ["cohesion", "grammar"]) } },
  { name: "Strong Writing, weaker Speaking", fields: { level: "confident" }, target: 7, exam: null,
    evidence: { reports: [...writing(3, [7, 7, 7, 6.5]), ...speaking(3, [5, 6, 6, 6])] } },
  { name: "Substantial textbook progress", fields: { level: "confident", style: "textbook" }, target: 6.5, exam: 75,
    tweak: (i) => { i.courses = i.courses.map((c) => (c.id === "intermediate" ? { ...c, enrolled: true, active: true, session: "eval", remainingMinutes: 40, next: c.next } : c)); i.books = i.books.map((b) => ({ ...b, started: b.id === "complete-5" })); } },
  { name: "Many vocabulary reviews due", fields: { level: "building", minutes: 30 }, target: 6, exam: null,
    tweak: (i) => { i.vocab = { due: 180, cards: 900, dueOn: { [addDays(TODAY, 1)]: 60, [addDays(TODAY, 2)]: 45 }, secondsPerCard: 12 }; } },
];

const out: string[] = [];
const examples: Record<string, unknown> = {};
const fmt = (n: number) => `${n} min`;
out.push("# Phase 7 recommendation evaluation", "", `Generated ${new Date().toISOString()} against the isolated Phase 7 development catalogue (${candidates.length} eligible practice items, ${courses.length} courses, ${books.length} books; ${books.filter((b) => b.available).length} books with readable pages).`, "",
  "This evaluates the implementation: that the deterministic rules produce sensible, explained, bounded plans for representative profiles. It is not evidence of educational effectiveness, and the planner is not a validated prediction model.", "");
const summary: string[][] = [["Profile", "Stage", "Starting resource (basis)", "Required/week vs budget", "Remediation items", "Skills (min/week)"]];

for (const c of cases) {
  const fields = { ...base, ...c.fields };
  const ev = buildEvidence({ now: `${TODAY}T08:00:00Z`, objective: [], reports: [], reviews: [], workbook: [], official: fields.official, level: fields.level, target: c.target, ...c.evidence });
  const input: EngineInput = {
    seed: `eval:${c.name}`, today: TODAY, horizon: 7,
    profile: { ...fields, module: "Academic", target: c.target, exam: c.exam === null ? null : addDays(TODAY, c.exam), preferred: fields.focus },
    ai: { writing: true, speakingAudio: false }, evidence: ev, candidates, exposure: {}, lastPractised: {}, open: [], courses, books,
    vocab: { due: 0, cards: 0, dueOn: {}, secondsPerCard: null }, durations: {}, reports: [], diagnostics: [],
    // Median of each synthetic Writing report's mean criterion band (the API uses estimatedTaskBand).
    aiMedian: (() => {
      const w = (c.evidence?.reports ?? []).filter((r) => r.skill === "writing").map((r) => Math.round((r.criteria.reduce((n, x) => n + (x.band ?? 0), 0) / r.criteria.length) * 2) / 2).sort((a, b) => a - b);
      return w.length ? w[w.length >> 1] : null;
    })(),
    locked: [],
  };
  c.tweak?.(input);
  const t0 = performance.now();
  const p = plan(input);
  const ms = performance.now() - t0;
  const all = p.days.flatMap((d) => d.items.map((x) => ({ ...x, day: d.date })));
  const required = all.filter((x) => x.required);
  const budget = p.days.reduce((n, d) => n + d.budget, 0);
  const bySkill: Record<string, number> = {};
  for (const x of required) bySkill[x.skill ?? "guided"] = (bySkill[x.skill ?? "guided"] ?? 0) + x.minutes;
  const remediation = all.filter((x) => x.reason.code.startsWith("remediate"));
  const stage = p.stages.find((s) => s.id === p.stage);
  summary.push([c.name, `${p.stage} ${stage?.title}`, `${p.programme.primary.title} (${p.programme.basis})`, `${required.reduce((n, x) => n + x.minutes, 0)} / ${budget}`, String(remediation.length), Object.entries(bySkill).map(([k, m]) => `${k} ${m}`).join(", ")]);
  out.push(`## ${c.name}`, "",
    `- **Profile:** level ${fields.level ?? "unknown"}, target ${c.target ?? "none"}, exam ${c.exam === null ? "none" : `in ${c.exam} days`}, ${fields.days.length || 7} days a week × ${fields.minutes ?? 30} min, style ${fields.style}.`,
    `- **Roadmap stage:** ${p.stage} — ${stage?.title}. ${stage?.why ?? ""}`,
    `- **Starting resource:** ${p.programme.primary.title} (${p.programme.primary.kind}; basis: ${p.programme.basis}). ${p.programme.basisText}`,
    `  - Reasons: ${p.programme.primary.reasons.join(" ")}`,
    `  - Caveats: ${p.programme.primary.caveats.join(" ") || "none"}`,
    `  - Alternatives: ${p.programme.alternatives.map((a) => `${a.title}${a.available ? "" : " (not readable here yet)"}`).join("; ")}`,
    `- **Required minutes over 7 days:** ${required.reduce((n, x) => n + x.minutes, 0)} of a ${budget}-minute budget; optional extras: ${all.length - required.length}.`,
    `- **Skill distribution (required minutes):** ${Object.entries(bySkill).map(([k, m]) => `${k} ${fmt(m)}`).join(", ") || "none"}.`,
    `- **Weakness remediation:** ${remediation.length ? remediation.map((x) => `${x.kind} (${x.reason.code})`).join("; ") : "none: no area meets the evidence threshold"}.`,
    `- **Evidence limitations:** ${ev.competencies.filter((x) => x.state === "insufficient").length} of ${ev.competencies.length} areas have too little evidence to judge.`,
    `- **Constraints shown to the learner:** ${p.constraints.join(" ") || "none"}`,
    `- **Planning time:** ${ms.toFixed(1)} ms.`,
    "", "First study day:", "",
    ...p.days.find((d) => d.study)!.items.map((x) => `  - ${x.required ? "" : "(optional) "}${x.title} — ${x.minutes} min. *Why:* ${x.reason.text}`),
    "");
  examples[c.name] = { profile: input.profile, stage: p.stage, programme: p.programme, constraints: p.constraints, days: p.days };
}
out.splice(5, 0, "## Summary", "", ...summary.map((r, i) => `| ${r.join(" | ")} |${i === 0 ? `\n|${r.map(() => "---").join("|")}|` : ""}`), "");
out.push("## Unavailable resources", "", `Books whose pages are not readable here are never the primary suggestion; they are listed as alternatives with "not available to read here yet", and a companion Atlas course is suggested instead. Readable books in this catalogue: ${books.filter((b) => b.available).map((b) => b.title).join(", ") || "none"}.`, "");
mkdirSync("reports/phase7-examples", { recursive: true });
writeFileSync("reports/phase7-recommendation-evaluation.md", out.join("\n"));
writeFileSync("reports/phase7-examples/evaluation-plans.json", JSON.stringify(examples, null, 2));
console.log(summary.map((r) => r.join(" | ")).join("\n"));
await pool.end();
