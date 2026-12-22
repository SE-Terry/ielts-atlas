import { type Connection, rows, sql } from "../database";
import { allowsEducation, type EducationalGrant, type EducationScope } from "./education-access";
import { education } from "./education-package";
import { protectedRecords } from "./protected-records";

/**
 * Which rows of the educational package this learner may use now. Everything is read from the database
 * at the moment of asking: the account, an open exam, the work handed in, withdrawn material, held-out
 * records, the publication and the source policy. Search, direct requests, tutor context and the check
 * before each dispatch all go through here; there is no other way to a `p10c:` row.
 */
export type EducationGate = {
  /** Chunk ids that may be read, for a request that stays here or goes to an external provider. */
  ids: ReadonlySet<string>;
  /** A resource by its canonical id, or null. Unknown, stale and refused look the same. */
  chunkOf: (canonicalId: string) => string | null;
};
const NONE: EducationGate = { ids: new Set(), chunkOf: () => null };

type Row = {
  id: string;
  version: string;
  record: string;
  source: string;
  kind: string;
  locator: string;
  checksum: string;
  permission: string;
  localOnly: boolean;
  module: string;
  cloudPolicy: boolean;
};

export async function educationGate(
  owner: string,
  request: { external: boolean; cloudConsent: boolean; localOnly: boolean },
  tx?: Connection,
): Promise<EducationGate> {
  const lessons = await education();
  if (!lessons) return NONE;
  const [me] = await rows<{ module: string; publication: string; strict: boolean }>(
    sql`select coalesce(p.preferences->>'module','Academic') module, (select v from publication) publication,
        exists(select 1 from exams e where e.owner=u.id and e.tier='exam' and e.status in ('ready','in_progress')) strict
      from "user" u left join profiles p on p.owner=u.id where u.id=${owner} and u.status='active'`,
    tx,
  );
  if (!me || me.strict) return NONE;
  const [found, done, attempts, holdouts, hidden, withdrawn] = await Promise.all([
    // The text is hashed again: a row that was changed in place no longer matches the package.
    rows<Row>(
      sql`select k.id, k.v version, k.record, k.source, k.kind, k.locator, encode(sha256(convert_to(k.content,'UTF8')),'hex') checksum,
          coalesce(k.permission,'') permission, k.local_only "localOnly", coalesce(k.module,'') module,
          exists(select 1 from ai_source_policy s where s.source=k.source and s.cloud_eligible) "cloudPolicy"
        from knowledge_chunks k where k.locator like 'p10c:%' and k.v=${me.publication}`,
      tx,
    ),
    rows<{ version: string; entity: string; skill: string }>(
      sql`select distinct r.v version, x.entity, r.skill from practices r join selections x on x.session_id=r.id and x.v=r.v
          join submissions s on s.session_id=r.id and s.result is not null
        where r.owner=${owner} and r.status='completed' and r.finished is not null and r.v=${me.publication}
          and not exists(select 1 from exam_components c join exams e on e.id=c.exam_id where c.practice_id=r.id and e.status in ('ready','in_progress'))`,
      tx,
    ),
    rows<{ id: string }>(sql`select distinct exercise_id id from wb_exercise_attempts where owner=${owner}`, tx),
    rows<{ record: string }>(sql`select record from ai_holdout`, tx),
    protectedRecords(owner, tx),
    rows<{ entity: string }>(sql`select distinct entity from catalog_edits where op='withdraw' and state<>'discarded'`, tx),
  ]);
  const completed = new Map(done.map((d) => [`${d.skill}:${d.entity}`, d]));
  const attempted = new Set(attempts.map((a) => a.id));
  const gone = new Set(withdrawn.map((w) => w.entity));
  const scope: Omit<EducationScope, "completion" | "reviewAllowed" | "attemptedExercise" | "cloudPolicy"> = {
    authority: { owner, subject: owner, cloudConsent: request.cloudConsent, localOnly: request.localOnly },
    external: request.external,
    module: me.module,
    publication: me.publication,
    activeStrict: me.strict,
    protectedRecords: new Set(hidden),
    holdouts: new Set([...holdouts.map((h) => h.record), ...lessons.heldOut]),
  };
  const allowed = new Map<string, string>();
  const check = (g: EducationalGrant, row: Row) => {
    if ([g.sectionId, g.paperId, g.record].some((e) => e && gone.has(e))) return false;
    const skill = row.kind === "listening_explanation" ? "listening" : "reading";
    const own = [g.sectionId, g.paperId].map((e) => (e ? completed.get(`${skill}:${e}`) : undefined)).find(Boolean);
    return allowsEducation(g, row, {
      ...scope,
      cloudPolicy: row.cloudPolicy,
      completion: own ? { ...own, owner, status: "completed", submitted: true } : undefined,
      // A key that also serves mock exams opens with the learner's own marked attempt, as in their results.
      reviewAllowed: own !== undefined,
      attemptedExercise: attempted.has(row.record) ? { owner, id: row.record } : undefined,
    });
  };
  for (const row of found) {
    const g = lessons.grants.get(row.id);
    if (g && check(g, row)) allowed.set(g.canonicalId, g.id);
  }
  return { ids: new Set(allowed.values()), chunkOf: (id) => allowed.get(id) ?? null };
}
