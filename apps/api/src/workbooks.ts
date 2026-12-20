import { z } from "zod";
import * as c from "../../../packages/contracts";
import { type Connection, db, rows, sql } from "../../../packages/database";
import { activities, grade, type Package } from "./course-package";
import { one, Problem, route } from "./routes";

type Session = {
  id: string;
  course: string;
  version: number;
  current: string;
  active: boolean;
  started: string;
  updated: string;
  drafts: Record<string, string[]>;
  body: Package;
};
const select = sql`select s.*,c.body from wb_sessions s join wb_courses c on c.id=s.course and c.version=s.version where c.published`;
function latestAssessment(owner: string) {
  return sql` left join lateral (select a.id,a.status from submission_revisions r join assessment_jobs a on a.revision_id=r.id
 where r.session_id=p.id and r.owner=${owner} and a.owner=${owner} order by a.created desc limit 1) j on true
`;
}
async function present(s: Session, owner: string, tx: Connection) {
  const items = activities(s.body);
  const index = new Map(items.map((a) => [a.id, a]));
  const history = await rows<{
    activity: string;
    response: string[];
    correct: boolean | null;
    created: string;
  }>(sql`select activity,response,correct,created from wb_attempts where session_id=${s.id} order by id`, tx);
  const latest = new Map(history.map((a) => [a.activity, a.correct]));
  const completed = items.filter((a) => latest.has(a.id) && latest.get(a.id) !== false).map((a) => a.id);
  const due = items.filter((a) => latest.get(a.id) === false).map((a) => a.id);
  const links = await rows(
    sql`select l.activity,p.id "practiceId",p.skill,j.id "assessmentId",coalesce(j.status,p.status) status
 from wb_links l join practices p on p.id=l.practice_id
 ${latestAssessment(owner)}
 where l.session_id=${s.id} and p.owner=${owner}`,
    tx,
  );
  return {
    id: s.id,
    course: s.course,
    version: s.version,
    current: s.current,
    active: s.active,
    started: s.started,
    updated: s.updated,
    drafts: s.drafts,
    links,
    completed,
    due,
    finished: items.every((a) => a.optional || completed.includes(a.id)),
    attempts: history.map((h) => {
      const a = index.get(h.activity);
      return { ...h, answers: a?.answers ?? [], explanation: a?.explanation };
    }),
  };
}

route("GET", "learn", c.empty, c.empty, c.learnState, async ({ owner }) => {
  const courses = await rows<{ body: Package }>(sql`select body from wb_courses c where published and
 (version=(select max(version) from wb_courses where id=c.id and published)
 or exists (select from wb_sessions where course=c.id and version=c.version and owner=${owner}))
 order by body->>'band',version desc`);
  const sessions = await rows<Session>(sql`${select} and s.owner=${owner} order by s.updated desc`);
  return {
    courses: courses.map((r) => c.course.parse(r.body)),
    sessions: await Promise.all(sessions.map((s) => present(s, owner, db))),
    notes: await rows(sql`select scope,body from wb_notes where owner=${owner} order by updated desc`),
  };
});
route(
  "POST",
  "learn/enroll",
  c.empty,
  z.strictObject({ course: c.learnId, version: z.number().int().positive() }),
  c.workbook,
  ({ owner, q }) =>
    db.transaction(async (tx) => {
      const { body } = await one<{ body: Package }>(
        sql`select body from wb_courses where id=${q.course} and version=${q.version} and published`,
        tx,
      );
      const s = await one<Session>(
        sql`insert into wb_sessions(owner,course,version,current) values(${owner},${q.course},${q.version},${activities(body)[0].id})
 on conflict(owner,course,version) do update set active=true,updated=now() returning *`,
        tx,
      );
      return present({ ...s, body }, owner, tx);
    }),
);
const response = z.array(z.string().max(12000)).max(50);
const change = z.strictObject({
  activity: c.learnId.optional(),
  current: c.learnId.optional(),
  response: response.optional(),
  active: z.boolean().optional(),
  practiceId: z.uuid().optional(),
});
const submit = z.strictObject({ activity: c.learnId, response: response.min(1) });
for (const method of ["PUT", "POST"] as const) {
  route(
    method,
    "learn/sessions/:id",
    c.sessionId,
    method === "POST" ? submit : change,
    c.workbook,
    ({ owner, p, q }) =>
      db.transaction(async (tx) => {
        const s = await one<Session>(
          sql`${select} and s.owner=${owner} and s.id=${p.id} for update of s`,
          tx,
        );
        const items = activities(s.body);
        const a = items.find((i) => i.id === q.activity);
        const patch: z.infer<typeof change> = q;
        if (patch.current && !items.some((i) => i.id === patch.current))
          throw new Problem(400, "Unknown position");
        if ((q.response || patch.practiceId || q.activity) && !a) throw new Problem(400, "Unknown activity");
        if (!s.active && patch.active !== true) throw new Problem(409, "Resume this course first");
        if (a && q.response) {
          if (method === "POST") {
            const values = q.response.map((v) => v.trim());
            if (
              values.some((v) => !v) ||
              (!["matching", "ordering", "multiple"].includes(a.kind) && values.length !== 1) ||
              (a.options &&
                (values.some((v) => !a.options?.includes(v)) ||
                  new Set(values).size !== values.length ||
                  (["matching", "ordering"].includes(a.kind) && values.length !== a.options.length)))
            )
              throw new Problem(400, "Complete the exercise before submitting");
            await tx.execute(
              sql`insert into wb_attempts(session_id,activity,response,correct) values(${s.id},${a.id},${JSON.stringify(values)},${grade(a, values)})`,
            );
            delete s.drafts[a.id];
            s.current = a.id;
          } else s.drafts[a.id] = q.response;
        }
        if (a && patch.practiceId) {
          if (!a.practice) throw new Problem(400, "No related practice");
          await one(
            sql`select id from practices where id=${patch.practiceId} and owner=${owner} and skill=${a.practice} and status <> 'abandoned'`,
            tx,
          );
          await tx.execute(
            sql`insert into wb_links values(${s.id},${a.id},${patch.practiceId}) on conflict do nothing`,
          );
        }
        const updated = await one<Session>(
          sql`update wb_sessions set current=${patch.current ?? s.current},drafts=${JSON.stringify(s.drafts)},active=${patch.active ?? s.active},updated=now() where id=${s.id} and owner=${owner} returning *`,
          tx,
        );
        return present({ ...updated, body: s.body }, owner, tx);
      }),
  );
}
route(
  "GET",
  "learn/practices",
  c.empty,
  c.empty,
  z.array(z.object({ practiceId: z.uuid(), started: z.string(), skill: z.string(), status: z.string() })),
  ({ owner }) =>
    rows(
      sql`select id "practiceId",skill,started,status from practices where owner=${owner} and status<>'abandoned' order by started desc limit 100`,
    ),
);
route("PUT", "learn/note", c.empty, c.learnNote, c.learnNote, async ({ owner, q }) => {
  if (!q.body.trim()) await db.execute(sql`delete from wb_notes where owner=${owner} and scope=${q.scope}`);
  else
    await db.execute(
      sql`insert into wb_notes(owner,scope,body) values(${owner},${q.scope},${q.body}) on conflict(owner,scope) do update set body=excluded.body,updated=now()`,
    );
  return q;
});

// Reuse the same owner-scoped practice and assessment rows as the Workbook.
const pageReference = z.strictObject({
  asset: z.string().regex(/^[a-f0-9]{64}$/),
  page: z.coerce.number().int().positive(),
});
for (const method of ["GET", "PUT", "DELETE"] as const) {
  route(
    method,
    "textbooks/:id/practices",
    c.byId,
    method === "GET" ? pageReference : pageReference.extend({ practiceId: z.uuid() }),
    z.array(c.practiceReference),
    ({ owner, p, q }) =>
      db.transaction(async (tx) => {
        const { v } = await one<{ v: string }>(
          sql`select r.v from wb_resources r join wb_pages pg using(v,asset)
        join assets a on a.v=r.v and a.id=r.asset
        where r.published and r.book=${p.id} and r.asset=${q.asset} and pg.page=${q.page} and pg.page=any(a.pages)
        for share of r,pg`,
          tx,
        );
        if ("practiceId" in q) {
          await one(
            sql`select id from practices where owner=${owner} and id=${q.practiceId} and status<>'abandoned'`,
            tx,
          );
          if (method === "PUT")
            await tx.execute(
              sql`insert into wb_page_practices values(${v},${q.asset},${q.page},${q.practiceId}) on conflict do nothing`,
            );
          else
            await tx.execute(
              sql`delete from wb_page_practices where v=${v} and asset=${q.asset} and page=${q.page} and practice_id=${q.practiceId}`,
            );
        }
        return rows(
          sql`select p.id "practiceId",p.skill,j.id "assessmentId",coalesce(j.status,p.status) status
        from wb_page_practices l join practices p on p.id=l.practice_id
        ${latestAssessment(owner)}
        where l.v=${v} and l.asset=${q.asset} and l.page=${q.page} and p.owner=${owner} and p.status<>'abandoned' order by p.started desc`,
          tx,
        );
      }),
  );
}
