import { Router } from "express";
import { z } from "zod";
import { type Connection, db, rows, sql } from "../../../../packages/database";
import { modes, modesOf } from "../exams/modes";
import { loadPool } from "../exams/pool";
import { CERTIFICATION_KINDS, type CertificationKind, CHECKS, hashOf, type Issue, ISSUE_TEXT, type Pool, scenarioId } from "../exams/resource";
import { handle, none, Problem } from "./http";

/**
 * Exam readiness, approvals and attempts (Phase 8). Read from the published catalogue through the
 * exam engine's own pool, so the portal and learners see the same answer. Nothing here changes
 * catalogue content; approving records one decision about one exact revision.
 */
export const exams = Router();

type Candidate = { kind: CertificationKind; entity: string; title: string; detail: string; digest: string; issues: Issue[]; certified: { id: string; basis: string } | null; seconds: number | null; review: { bank: string; id: string }[] };
function candidates(p: Pool, kind: CertificationKind): Candidate[] {
  const paper = (skill: "reading" | "listening") =>
    p.papers.filter((x) => x.skill === skill).map((x): Candidate => ({ kind, entity: x.id, title: x.name, detail: `${x.source} · ${x.sections.length} ${x.sections.length === 1 ? "section" : "sections"}`, digest: x.digest, issues: x.issues, certified: x.certified, seconds: skill === "listening" ? x.sections.reduce((n, s) => n + (s.duration ?? 0), 0) : null, review: x.sections.map((s) => ({ bank: skill, id: s.id })) }));
  const section = (area: string, ok: (first: number, last: number) => boolean) =>
    p.sections.filter((x) => x.area === area && ok(x.first, x.last)).map((x): Candidate => ({ kind, entity: x.id, title: `Questions ${x.first}–${x.last}`, detail: x.source, digest: x.digest, issues: x.issues, certified: x.certified, seconds: x.duration, review: [{ bank: area === "Listening" ? "listening" : "reading", id: x.id }] }));
  switch (kind) {
    case "reading_paper": return paper("reading");
    case "listening_paper": return paper("listening");
    case "reading_section": return section("Academic Reading", () => true);
    case "listening_part": return section("Listening", (a, b) => b === a + 9 && a % 10 === 1);
    case "writing_task": return p.tasks.map((x) => ({ kind, entity: x.id, title: `Task ${x.part}${x.visual ? ` · ${x.visual}` : ""}`, detail: [x.source, ...x.themes].join(" · "), digest: x.digest, issues: x.issues, certified: x.certified, seconds: null, review: [{ bank: "writing", id: x.id }] }));
    case "speaking_scenario": return p.scenarios.map((x) => ({ kind, entity: x.id, title: x.topic ?? "Scenario", detail: x.origin === "editorial" ? "Curated practice scenario. Not an original IELTS set." : "From one source", digest: x.digest, issues: x.issues, certified: x.certified, seconds: null, review: x.members.map((m) => ({ bank: "speaking", id: m.id })) }));
  }
}

/* ---------------------------------------------------------------- evidence */

type Evidence = { kind: CertificationKind; entity: string; digest: string; v: string; edition: string; checks: Record<string, { method: string; detail: string }>; limitations: string[]; recommended: boolean; manifest: string };
/**
 * What the portal shows about a component. Evidence describes one digest; for any other digest of
 * the same component it is reported as out of date and never counts.
 */
async function withEvidence(list: Candidate[], v: string, tx?: Connection) {
  const all = await rows<Evidence>(sql`select kind, entity, digest, v, edition, checks, limitations, recommended, manifest from exam_evidence order by created`, tx);
  const by = new Map<string, Evidence[]>();
  for (const e of all) by.set(`${e.kind}:${e.entity}`, [...(by.get(`${e.kind}:${e.entity}`) ?? []), e]);
  return list.map((c) => {
    const found = by.get(`${c.kind}:${c.entity}`) ?? [];
    const e = found.find((x) => x.digest === c.digest);
    const checks = CHECKS[c.kind].map((k) => ({ ...k, ...(e?.checks[k.id] ?? { method: null, detail: null }) }));
    return {
      ...c, version: v, module: moduleOf(c.kind), complete: !["reading_section", "listening_part"].includes(c.kind),
      evidence: e ? { edition: e.edition, verified: e.v, manifest: e.manifest, limitations: e.limitations, recommended: e.recommended, checks } : null,
      outdated: !e && found.length > 0,
      /** Checks nobody has recorded yet. While there are any, the component cannot be approved in a batch. */
      missing: checks.filter((k) => !k.method).map((k) => k.text),
    };
  });
}
const moduleOf = (kind: CertificationKind) => (kind.startsWith("listening") || kind === "speaking_scenario" ? "Shared" : "Academic");
type Shown = Awaited<ReturnType<typeof withEvidence>>[number];
const everything = async (pool: Pool, tx?: Connection) => withEvidence(CERTIFICATION_KINDS.flatMap((k) => candidates(pool, k)), pool.v, tx);
/** One place per component, so the numbers of a kind always add up to its total. */
const standing = (c: Shown): "approved" | "synthetic" | "proposed" | "practice" | "withheld" =>
  c.issues.length ? "withheld" : c.certified ? (c.certified.basis === "synthetic" ? "synthetic" : "approved") : c.evidence?.recommended && usable(c) ? "proposed" : "practice";
const usable = (c: Shown) => !c.issues.length && c.evidence !== null && !c.missing.length;

async function current() {
  const [p] = await rows<{ v: string }>(sql`select v from publication`);
  if (!p) throw new Problem(409, "No catalogue is published");
  return p.v;
}
const words = (issues: Issue[]) => issues.map((i) => ISSUE_TEXT[i]);

handle(exams, "get", "/exams/readiness", none, none, async () => {
  const v = await current();
  const [pool, m] = await Promise.all([loadPool(v), modes(v)]);
  const shown = await everything(pool);
  const counts = CERTIFICATION_KINDS.map((kind) => {
    const all = shown.filter((c) => c.kind === kind);
    const n = (s: ReturnType<typeof standing>) => all.filter((c) => standing(c) === s).length;
    const issues = new Map<string, number>();
    for (const c of all) for (const i of c.issues) issues.set(i, (issues.get(i) ?? 0) + 1);
    return {
      kind, total: all.length, approved: n("approved"), synthetic: n("synthetic"), proposed: n("proposed"), practice: n("practice"), withheld: n("withheld"),
      issues: [...issues].map(([id, n]) => ({ text: ISSUE_TEXT[id as Issue], n })).sort((a, b) => b.n - a.n),
    };
  });
  // Approvals whose component has since changed or left the catalogue: they no longer count.
  const live = new Set(shown.map((c) => `${c.kind}:${c.entity}:${c.digest}`));
  const approvals = await rows<{ id: string; kind: string; entity: string; digest: string; created: string }>(sql`select id, kind, entity, digest, created::text from exam_certifications where revoked is null and basis='editorial' order by created desc`);
  return { version: v, modes: m.modes, types: m.types, counts, stale: approvals.filter((a) => !live.has(`${a.kind}:${a.entity}:${a.digest}`)) };
});

const kindParam = z.object({ kind: z.enum(CERTIFICATION_KINDS) });
handle(exams, "get", "/exams/candidates/:kind", kindParam, z.object({ state: z.enum(["all", "open", "verified", "blocked", "approved"]).default("open"), q: z.string().trim().max(100).optional(), limit: z.coerce.number().int().min(1).max(100).default(25), offset: z.coerce.number().int().min(0).default(0) }), async ({ p, q }) => {
  const v = await current();
  const all = await withEvidence(candidates(await loadPool(v), p.kind), v);
  const term = q.q?.toLowerCase();
  const list = all.filter((c) => (q.state === "all" || (q.state === "blocked" ? c.issues.length > 0 : q.state === "approved" ? Boolean(c.certified) && !c.issues.length : q.state === "verified" ? usable(c) && !c.certified : !c.issues.length && !c.certified)) && (!term || `${c.title} ${c.detail} ${c.entity}`.toLowerCase().includes(term)));
  return { total: list.length, checks: CHECKS[p.kind], items: list.slice(q.offset, q.offset + q.limit).map((c) => ({ ...c, issues: words(c.issues) })) };
});

type Decision = { kind: CertificationKind; entity: string; digest: string; v: string; members: string[]; topic: string | null; bounds: { startMs: number; endMs: number } | null; evidence: Record<string, unknown> };
/** Record one approval of one revision. Undefined when that revision is already approved. */
async function certify(d: Decision, by: string, tx?: Connection) {
  const [made] = await rows<{ id: string }>(sql`insert into exam_certifications(kind,entity,module,v,digest,members,topic,origin,bounds,basis,evidence,approved_by)
    values(${d.kind},${d.entity},${moduleOf(d.kind)},${d.v},${d.digest},${`{${d.members.map((m) => `"${m.replace(/["\\]/g, "\\$&")}"`).join(",")}}`}::text[],${d.topic},${d.members.length ? "editorial" : "source"},
      ${d.bounds ? JSON.stringify(d.bounds) : null}::jsonb,'editorial',${JSON.stringify(d.evidence)}::jsonb,${by}) on conflict do nothing returning id`, tx);
  return made;
}

/**
 * The proposed set: every recommended revision whose evidence is complete and current, with what
 * approving it would open. Reading this changes nothing.
 */
handle(exams, "get", "/exams/proposal", none, none, async () => {
  const pool = await loadPool(await current());
  const all = await everything(pool);
  const items = all.filter((c) => standing(c) === "proposed");
  const chosen = new Set(items.map((c) => `${c.kind}:${c.entity}`));
  const given = <T extends { id: string; certified: unknown }>(kind: CertificationKind, x: T): T => (chosen.has(`${kind}:${x.id}`) ? { ...x, certified: { id: "proposed", basis: "editorial" } } : x);
  const after = modesOf({
    ...pool,
    papers: pool.papers.map((x) => given(x.skill === "reading" ? "reading_paper" : "listening_paper", x)),
    tasks: pool.tasks.map((x) => given("writing_task", x)),
    scenarios: pool.scenarios.map((x) => given("speaking_scenario", x)),
  });
  const before = modesOf(pool);
  return {
    version: pool.v, manifests: [...new Set(items.map((c) => c.evidence?.manifest))],
    items: items.map((c) => ({ ...c, issues: [] })),
    // Recommended earlier, but the content has changed or was withdrawn since it was verified.
    changed: all.filter((c) => c.outdated).length,
    opens: after.modes.filter((m) => m.tier === "exam").map((m) => ({ kind: m.kind, now: before.modes.some((b) => b.kind === m.kind && b.tier === "exam" && b.available), after: m.available, reason: m.reason })),
    combine: { now: before.combine.exam, after: after.combine.exam },
  };
});

/**
 * Approve an exact list of verified revisions, all or nothing. The technical checks were done once
 * and are on record, so the owner decides instead of repeating them. Anything without complete,
 * current evidence is refused: it has to be reviewed on its own.
 */
const batch = z.strictObject({
  items: z.array(z.strictObject({ kind: z.enum(CERTIFICATION_KINDS), entity: z.string().min(1).max(200), digest: z.string().regex(/^[a-f0-9]{64}$/) })).min(1).max(300),
  /** The number the owner saw. A list that changed on the way is refused. */
  count: z.number().int().positive(),
  note: z.string().trim().min(3).max(1000),
});
handle(exams, "post", "/exams/approvals/batch", none, batch, async ({ q, owner, audit }) => {
  if (q.count !== q.items.length || new Set(q.items.map((i) => `${i.kind}:${i.entity}`)).size !== q.items.length) throw new Problem(422, "The list does not match the number you confirmed");
  const done = await db.transaction(async (tx) => {
    const [p] = await rows<{ v: string }>(sql`select v from publication for share`, tx);
    if (!p) throw new Problem(409, "No catalogue is published");
    const pool = await loadPool(p.v, tx);
    const known = new Map((await everything(pool, tx)).map((c) => [`${c.kind}:${c.entity}`, c]));
    const refused = q.items.flatMap((i) => {
      const c = known.get(`${i.kind}:${i.entity}`);
      const why = !c ? "is not in the published catalogue" : c.digest !== i.digest ? "changed since you opened the list" : c.certified ? "is already approved"
        : c.issues.length ? `is not usable: ${words(c.issues).join("; ")}` : !usable(c) ? `has no complete verification record: ${c.missing.join("; ") || "none"}` : null;
      return why ? [{ kind: i.kind, entity: i.entity, reason: `${c?.title ?? i.entity} ${why}` }] : [];
    });
    if (refused.length) throw new Problem(409, `Nothing was approved. ${refused.slice(0, 3).map((r) => r.reason).join(". ")}${refused.length > 3 ? `. And ${refused.length - 3} more.` : "."}`, refused);
    for (const i of q.items) {
      const c = known.get(`${i.kind}:${i.entity}`) as Shown;
      const s = i.kind === "speaking_scenario" ? pool.scenarios.find((x) => x.id === i.entity) : undefined;
      const made = await certify({ ...i, v: p.v, members: s?.members.map((m) => m.id) ?? [], topic: s?.topic ?? null, bounds: null, evidence: { checks: CHECKS[i.kind].map((k) => k.id), note: q.note, manifest: c.evidence?.manifest, batch: q.items.length } }, owner.id, tx);
      if (!made) throw new Problem(409, "Nothing was approved. One of these was approved by someone else a moment ago.");
    }
    return p.v;
  });
  await audit({ action: "exam.approve_batch", type: "exam_component", target: `${q.items.length} components`, summary: { version: done, note: q.note, total: q.items.length, items: Object.fromEntries(CERTIFICATION_KINDS.map((k) => [k, q.items.filter((i) => i.kind === k).map((i) => `${i.entity}@${i.digest.slice(0, 12)}`)]).filter(([, l]) => l.length)) } });
  return { approved: q.items.length };
});

const approve = z.strictObject({
  kind: z.enum(CERTIFICATION_KINDS),
  /** Component id; for a new Speaking scenario leave it out and send the three prompts. */
  entity: z.string().min(1).max(200).optional(),
  digest: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  members: z.array(z.string().min(1).max(200)).length(3).optional(),
  topic: z.string().trim().min(1).max(200).optional(),
  bounds: z.strictObject({ startMs: z.number().int().min(0), endMs: z.number().int().positive() }).refine((b) => b.endMs - b.startMs >= 60_000, "A part lasts at least a minute").optional(),
  checks: z.array(z.string().max(40)).max(10),
  note: z.string().trim().min(3).max(1000),
});
handle(exams, "post", "/exams/approvals", none, approve, async ({ q, owner, audit }) => {
  const missing = CHECKS[q.kind].filter((c) => !q.checks.includes(c.id));
  if (missing.length) throw new Problem(422, `Confirm every check first: ${missing.map((c) => c.text).join("; ")}`);
  const v = await current();
  const pool = await loadPool(v);
  let entity: string, digest: string, issues: Issue[], topic = q.topic ?? null, members = q.members ?? [];
  if (q.kind === "speaking_scenario" && q.members) {
    const found = q.members.map((id) => pool.speaking.find((s) => s.id === id));
    if (found.some((m, i) => !m || m.part !== i + 1)) throw new Problem(422, "Give one published Part 1, Part 2 and Part 3 prompt, in that order");
    if (!q.topic) throw new Problem(422, "Name the topic the scenario shares");
    entity = scenarioId(q.members);
    digest = hashOf(found.map((m) => m?.digest ?? ""));
    issues = found.flatMap((m) => m?.issues ?? []);
  } else {
    const c = candidates(pool, q.kind).find((x) => x.entity === q.entity);
    if (!c) throw new Problem(404, "This component is not in the published catalogue");
    if (q.digest !== c.digest) throw new Problem(409, "This component changed since you opened it. Review the current version.");
    if (c.certified) throw new Problem(409, "This revision is already approved");
    ({ entity, digest, issues } = c);
    const s = q.kind === "speaking_scenario" ? pool.scenarios.find((x) => x.id === entity) : undefined;
    if (s) [topic, members] = [s.topic, s.members.map((m) => m.id)];
  }
  if (issues.length) throw new Problem(409, `Not usable yet: ${words(issues).join("; ")}`);
  if (q.bounds) {
    if (q.kind !== "listening_part") throw new Problem(422, "Only a Listening part has recording limits");
    const s = pool.sections.find((x) => x.id === entity);
    if (!s?.duration || q.bounds.endMs > s.duration * 1000 + 500) throw new Problem(422, "The limits go past the end of the recording");
  }
  const made = await certify({ kind: q.kind, entity, digest, v, members, topic, bounds: q.bounds ?? null, evidence: { checks: q.checks, note: q.note } }, owner.id);
  if (!made) throw new Problem(409, "This revision is already approved");
  await audit({ action: "exam.approve", type: "exam_component", target: entity, summary: { kind: q.kind, digest, version: v, note: q.note } });
  return { id: made.id, entity };
});

const byId = z.object({ id: z.uuid() });
handle(exams, "post", "/exams/approvals/:id/revoke", byId, z.strictObject({ reason: z.string().trim().min(3).max(500) }), async ({ p, q, owner, audit }) => {
  const [r] = await rows<{ kind: string; entity: string }>(sql`update exam_certifications set revoked=now(), revoked_by=${owner.id}, revoked_reason=${q.reason} where id=${p.id} and revoked is null returning kind, entity`);
  if (!r) throw new Problem(404, "No active approval with this id");
  await audit({ action: "exam.revoke", type: "exam_component", target: r.entity, summary: { kind: r.kind, reason: q.reason } });
  return { ok: true };
});

/** Counts and recent activity. Answers, recordings and reports are not shown here. */
handle(exams, "get", "/exams/activity", none, none, async () => {
  const [totals, recent, failures, jobs] = await Promise.all([
    rows(sql`select kind, tier, count(*)::int n, count(*) filter(where status='completed')::int completed, count(*) filter(where status='in_progress')::int open from exams group by kind, tier order by tier, n desc`),
    rows(sql`select e.id, u.name learner, e.kind, e.tier, e.status, e.created::text, e.finished::text, e.assess_requested is not null assess,
      (select jsonb_agg(jsonb_build_object('skill',c.skill,'status',c.status) order by c.position) from exam_components c where c.exam_id=e.id) sections
      from exams e join "user" u on u.id=e.owner order by e.created desc limit 25`),
    rows(sql`select kind, reasons, count(*)::int n, max(created)::text last from exam_generation_failures where created>now()-interval '30 days' group by kind, reasons order by max(created) desc limit 25`),
    rows(sql`select j.skill, j.status, count(*)::int n from assessment_jobs j join submission_revisions r on r.id=j.revision_id join exam_components c on c.practice_id=r.session_id group by j.skill, j.status order by j.skill, n desc`),
  ]);
  return { totals, recent, failures, jobs };
});
