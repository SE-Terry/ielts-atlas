import { Router } from "express";
import { z } from "zod";
import { learnId } from "../../../../packages/contracts/learn";
import { db, rows, sql } from "../../../../packages/database";
import { activities, parsePackage } from "../course-package";
import { first, handle, none, Problem } from "./http";

/**
 * Course and Workbook administration over the existing versioned wb_courses table.
 * A course body is immutable once stored (database trigger). Every save creates the next version as
 * an unpublished draft; publishing makes it the version new learners start. Learners who started an
 * earlier version keep it, with their attempts, for as long as that version stays published.
 */
export const courses = Router();
const courseParam = z.object({ id: learnId });

handle(courses, "get", "/courses", none, none, async () =>
  rows(sql`select c.id, max(c.version)::int latest,
      max(c.version) filter (where c.published)::int published_version,
      count(*)::int versions,
      (array_agg(c.body->>'title' order by c.version desc))[1] title,
      (array_agg(c.body->>'level' order by c.version desc))[1] level,
      (array_agg(c.body->>'band' order by c.version desc))[1] band,
      (array_agg(jsonb_array_length(c.body->'units') order by c.version desc))[1] units,
      (select count(*)::int from wb_sessions s where s.course=c.id) learners,
      (select count(*)::int from wb_attempts a join wb_sessions s on s.id=a.session_id where s.course=c.id) attempts
    from wb_courses c group by c.id order by min(c.body->>'band'), c.id`),
);

handle(courses, "get", "/courses/:id", courseParam, z.object({ version: z.coerce.number().int().positive().optional() }), async ({ p, q }) => {
  const versions = await rows<{ version: number; published: boolean; learners: number; attempts: number }>(sql`
    select c.version,c.published,
      (select count(*)::int from wb_sessions s where s.course=c.id and s.version=c.version) learners,
      (select count(*)::int from wb_attempts a join wb_sessions s on s.id=a.session_id where s.course=c.id and s.version=c.version) attempts
    from wb_courses c where c.id=${p.id} order by c.version desc`);
  if (!versions.length) throw new Problem(404, "Not found");
  const version = q.version ?? versions[0].version;
  const { body } = await first<{ body: unknown }>(sql`select body from wb_courses where id=${p.id} and version=${version}`);
  return { id: p.id, version, body, versions };
});

function validate(body: unknown) {
  try {
    return parsePackage(body);
  } catch (e) {
    if (e instanceof z.ZodError)
      throw new Problem(400, "The course does not pass validation", e.issues.slice(0, 30).map((i) => ({ path: i.path.join("."), message: i.message })));
    throw new Problem(400, e instanceof Error ? e.message : "The course does not pass validation");
  }
}

/** Save a new draft version (also how a new course or a duplicate is created). */
handle(
  courses,
  "post",
  "/courses/:id/versions",
  courseParam,
  z.strictObject({ body: z.record(z.string(), z.unknown()), basedOn: z.number().int().positive().nullable() }),
  async ({ p, q, owner, audit }) => {
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`course:${p.id}`}))`);
      const [{ latest }] = (await tx.execute<{ latest: number | null }>(sql`select max(version)::int latest from wb_courses where id=${p.id}`)).rows;
      if ((latest ?? null) !== (q.basedOn ?? null))
        throw new Problem(409, latest ? `Version ${latest} was saved since you opened this course. Reload and edit again.` : "This course does not exist yet");
      const version = (latest ?? 0) + 1;
      const body = validate({ ...q.body, id: p.id, version });
      await tx.execute(sql`insert into wb_courses(id,version,body,published) values(${p.id},${version},${JSON.stringify(body)},false)`);
      return { version, activities: activities(body).length };
    });
    await audit({ action: result.version === 1 ? "course.create" : "course.save_version", type: "course", target: `${p.id}@${result.version}`, summary: { basedOn: q.basedOn, activities: result.activities } });
    void owner;
    return result;
  },
);

/** Check a body without saving it (used by the editor before publishing). */
handle(courses, "post", "/courses/:id/validate", courseParam, z.strictObject({ body: z.record(z.string(), z.unknown()) }), async ({ p, q }) => {
  const body = validate({ ...q.body, id: p.id, version: Number(q.body.version) || 1 });
  const all = activities(body);
  return {
    ok: true,
    units: body.units.length,
    lessons: body.units.reduce((n, u) => n + u.lessons.length, 0),
    activities: all.length,
    scored: all.filter((a) => a.answers).length,
    selfReview: all.filter((a) => !a.answers).length,
  };
});

/**
 * Publish or withdraw one version. Publishing a version leaves earlier published versions in place,
 * so learners part-way through them keep their Workbook. Withdrawing a version that learners have
 * started hides it from them (attempts stay stored); that needs explicit acknowledgement.
 */
handle(
  courses,
  "post",
  "/courses/:id/versions/:version/publication",
  courseParam.extend({ version: z.coerce.number().int().positive() }),
  z.strictObject({ published: z.boolean(), acknowledgeLearners: z.boolean().optional() }),
  async ({ p, q, audit }) => {
    const c = await first<{ published: boolean; learners: number }>(sql`select c.published,
      (select count(*)::int from wb_sessions s where s.course=c.id and s.version=c.version) learners
      from wb_courses c where c.id=${p.id} and c.version=${p.version}`);
    if (!q.published && c.learners > 0 && !q.acknowledgeLearners)
      throw new Problem(409, `${c.learners} learner(s) started this version. Withdrawing hides their Workbook until it is published again.`, { learners: c.learners });
    await rows(sql`update wb_courses set published=${q.published} where id=${p.id} and version=${p.version}`);
    await audit({ action: q.published ? "course.publish" : "course.withdraw", type: "course", target: `${p.id}@${p.version}`, summary: { learners: c.learners } });
    return { ok: true };
  },
);
