/**
 * Load a reviewed verification manifest into exam_evidence, so the owner can decide on it in the
 * portal. This never approves anything. Every entry must describe the exact revision in the
 * published catalogue; one that does not is refused, and then nothing is written.
 *   node --import tsx scripts/exam-evidence-import.ts --list                    candidates and digests, no content
 *   node --import tsx scripts/exam-evidence-import.ts manifest.json [--apply]   check, then write
 * The manifest is private (reports/, not in Git): it names source material, not questions or keys.
 */
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { loadPool } from "../apps/api/src/exams/pool";
import { CERTIFICATION_KINDS, type CertificationKind, CHECKS } from "../apps/api/src/exams/resource";
import { db, pool, rows, sql } from "../packages/database";

const text = z.string().trim().min(3).max(1200);
export const manifestSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9.-]{2,60}$/),
  created: z.string(),
  catalogue: z.string().regex(/^[a-f0-9]{64}$/),
  note: z.string().max(2000).optional(),
  counts: z.record(z.string(), z.number().int()),
  items: z.array(z.strictObject({
    kind: z.enum(CERTIFICATION_KINDS), entity: z.string().min(1).max(200), digest: z.string().regex(/^[a-f0-9]{64}$/), title: z.string().max(200),
    edition: text, checks: z.record(z.string(), z.strictObject({ method: text, detail: text })), limitations: z.array(text).max(8), recommended: z.boolean(),
  })).min(1),
});

const [{ v }] = await rows<{ v: string }>(sql`select v from publication`);
const p = await loadPool(v);
const papers = (skill: string) => p.papers.filter((x) => x.skill === skill).map((x) => ({ id: x.id, digest: x.digest, issues: x.issues, title: x.name, source: x.source }));
const sections = (area: string) => p.sections.filter((x) => x.area === area && (area !== "Listening" || (x.first % 10 === 1 && x.last === x.first + 9))).map((x) => ({ id: x.id, digest: x.digest, issues: x.issues, title: `Questions ${x.first}–${x.last}`, source: x.source }));
const live: Record<CertificationKind, { id: string; digest: string; issues: string[]; title: string; source: string; extra?: unknown }[]> = {
  reading_paper: papers("reading"), listening_paper: papers("listening"), reading_section: sections("Academic Reading"), listening_part: sections("Listening"),
  writing_task: p.tasks.map((x) => ({ id: x.id, digest: x.digest, issues: x.issues, title: `Task ${x.part}`, source: x.source, extra: { visual: x.visual } })),
  speaking_scenario: p.scenarios.map((x) => ({ id: x.id, digest: x.digest, issues: x.issues, title: x.topic ?? "Scenario", source: x.origin, extra: { members: x.members.map((m) => m.id) } })),
};
const [file] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
try {
  if (process.argv.includes("--list")) console.log(JSON.stringify({ v, live }));
  else {
    if (!file) throw new Error("Give a manifest file, or --list");
    const m = manifestSchema.parse(JSON.parse(await readFile(file, "utf8")));
    const problems: string[] = [];
    if (m.catalogue !== v) problems.push(`the manifest is for catalogue ${m.catalogue.slice(0, 12)}, but ${v.slice(0, 12)} is published`);
    if (new Set(m.items.map((i) => `${i.kind}:${i.entity}`)).size !== m.items.length) problems.push("a component is listed twice");
    for (const i of m.items) {
      const c = live[i.kind].find((x) => x.id === i.entity);
      const known = CHECKS[i.kind].map((k) => k.id);
      if (!c) problems.push(`${i.kind} ${i.entity}: not in the catalogue`);
      else if (c.digest !== i.digest) problems.push(`${i.kind} ${i.entity}: the content is not the revision that was verified`);
      else if (i.recommended && c.issues.length) problems.push(`${i.kind} ${i.entity}: recommended, but not usable (${c.issues.join(", ")})`);
      if (Object.keys(i.checks).some((k) => !known.includes(k))) problems.push(`${i.kind} ${i.entity}: unknown check`);
      if (i.recommended && known.some((k) => !i.checks[k])) problems.push(`${i.kind} ${i.entity}: recommended without every required check`);
    }
    for (const k of CERTIFICATION_KINDS) {
      const n = m.items.filter((i) => i.kind === k && i.recommended).length;
      if ((m.counts[k] ?? 0) !== n) problems.push(`${k}: the manifest states ${m.counts[k] ?? 0} recommended, but lists ${n}`);
    }
    if (problems.length) throw new Error(`Refused, nothing written:\n- ${problems.slice(0, 20).join("\n- ")}`);
    const changed = await db.transaction(async (tx) => {
      let n = 0;
      for (const i of m.items)
        n += (await rows(sql`insert into exam_evidence(kind,entity,digest,v,edition,checks,limitations,recommended,manifest)
          values(${i.kind},${i.entity},${i.digest},${v},${i.edition},${JSON.stringify(i.checks)}::jsonb,array(select jsonb_array_elements_text(${JSON.stringify(i.limitations)}::jsonb)),${i.recommended},${m.id})
          on conflict(kind,entity,digest) do update set edition=excluded.edition, checks=excluded.checks, limitations=excluded.limitations, recommended=excluded.recommended, manifest=excluded.manifest
            where (exam_evidence.edition,exam_evidence.checks,exam_evidence.limitations,exam_evidence.recommended,exam_evidence.manifest) is distinct from (excluded.edition,excluded.checks,excluded.limitations,excluded.recommended,excluded.manifest)
          returning 1`, tx)).length;
      if (!process.argv.includes("--apply")) throw Object.assign(new Error("dry run"), { dry: n });
      return n;
    }).catch((e: { dry?: number }) => {
      if (e.dry === undefined) throw e;
      return -1 - e.dry;
    });
    console.log(JSON.stringify({ manifest: m.id, catalogue: v.slice(0, 12), items: m.items.length, recommended: m.counts, applied: changed >= 0, rowsChanged: changed >= 0 ? changed : -1 - changed, approvals: 0 }));
  }
} catch (e) {
  console.error(e instanceof z.ZodError ? z.prettifyError(e) : (e as Error).message);
  process.exitCode = 1;
}
await pool.end();
