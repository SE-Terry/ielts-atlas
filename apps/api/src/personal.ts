import { createEmptyCard, fsrs, type Grade, type CardInput } from "ts-fsrs";
import { z } from "zod";
import { db, sql, rows } from "../../../packages/database";
import * as c from "../../../packages/contracts";
import { route, one, Problem, limit } from "./routes";
const { empty, id, byId, text, integer, page, card } = c;
const profile = z.object({ name: text, email: text, preferences: c.preferences });
route("GET", "me", empty, empty, profile, ({ owner }) =>
  one(
    sql`select name,email,coalesce(preferences,'{}') preferences from "user" left join profiles on owner=id where id=${owner}`,
  ),
);
route("PUT", "me/preferences", empty, c.preferences, c.preferences, async ({ owner, q }) => {
  if (q.timezone)
    try {
      new Intl.DateTimeFormat("en", { timeZone: q.timezone });
    } catch {
      throw new Problem(400, "Invalid timezone");
    }
  await db.execute(
    sql`insert into profiles values(${owner},${JSON.stringify(q)}) on conflict(owner) do update set preferences=excluded.preferences`,
  );
  return q;
});
const bookmark = z.object({ id, kind: text, created: text, active: z.boolean() });
const active = sql`select id from speaking_topics where v=(select v from publication) union all select id from supplements where v=(select v from publication) union all select id from prompts where v=(select v from publication) union all select id from sections where v=(select v from publication) union all select id from vocabulary where v=(select v from publication) union all select id from papers where v=(select v from publication) union all select id from assessment where v=(select v from publication) union all select id from phrases where v=(select v from publication)`;
route("GET", "bookmarks", empty, page.extend({ kind: id.optional() }), bookmark.array(), ({ owner, q }) =>
  rows(
    sql`select b.id,i.kind,b.created,b.id in (${active}) active from bookmarks b join identities i using(id) where owner=${owner} ${q.kind ? sql`and kind=${q.kind}` : sql``} order by created desc,b.id ${limit(q)}`,
  ),
);
route("POST", "bookmarks", empty, byId, byId, ({ owner, q }) =>
  one(
    sql`insert into bookmarks(owner,id) select ${owner},id from (${active}) a where id=${q.id} on conflict(owner,id) do update set id=excluded.id returning id`,
  ),
);
route("DELETE", "bookmarks/:id", byId, empty, byId, ({ owner, p }) =>
  one(sql`delete from bookmarks where owner=${owner} and id=${p.id} returning id`),
);
const scheduler = fsrs({ enable_fuzz: false });
route("POST", "vocabulary/:id/learn", byId, c.learn, card, ({ owner, v, p, q }) =>
  one(sql`
 insert into cards(owner,id,v,notes,sense,state,due) select ${owner},id,v,${q.notes ?? null},${q.sense ?? null},${JSON.stringify(createEmptyCard())},now() from vocabulary
 where v=${v} and id=${p.id} ${q.sense ? sql`and sense_id=${q.sense}` : sql``}
 on conflict(owner,id) do update set notes=coalesce(excluded.notes,cards.notes),sense=coalesce(excluded.sense,cards.sense),v=case when excluded.sense is null then cards.v else excluded.v end,suspended=false returning *`),
);
route("POST", "vocabulary/:id/suspend", byId, empty, card, ({ owner, p }) =>
  one(sql`update cards set suspended=true where owner=${owner} and id=${p.id} returning *`),
);
route("POST", "vocabulary/:id/review", byId, c.review, card, ({ owner, p, q }) =>
  db.transaction(async (tx) => {
    const { state } = await one<{ state: CardInput }>(
      sql`select state from cards where owner=${owner} and id=${p.id} and not suspended for update`,
      tx,
    );
    if (state.reps !== q.expectedReviews) throw new Problem(409, "Stale review");
    const now = new Date();
    const next = scheduler.next(state, now, q.grade as Grade).card;
    await tx.execute(
      sql`insert into reviews(owner,entry,grade,algorithm,reviewed,previous,next_state) values(${owner},${p.id},${q.grade},'ts-fsrs@6.0.1/no-fuzz',${now},${JSON.stringify(state)},${JSON.stringify(next)})`,
    );
    return one(
      sql`update cards set state=${JSON.stringify(next)},due=${next.due} where owner=${owner} and id=${p.id} returning *`,
      tx,
    );
  }),
);
for (const path of ["due", "collection"])
  route("GET", `vocabulary/reviews/${path}`, empty, page, card.array(), ({ owner, q }) =>
    rows(
      sql`select * from cards where owner=${owner} ${path === "due" ? sql`and due<=now() and not suspended` : sql``} order by due,id ${limit(q)}`,
    ),
  );
route(
  "GET",
  "vocabulary/reviews/history",
  empty,
  page,
  z.array(
    z.object({ entry: id, grade: integer, algorithm: text, reviewed: text, next_state: card.shape.state }),
  ),
  ({ owner, q }) =>
    rows(sql`select * from reviews where owner=${owner} order by reviewed desc,id desc ${limit(q)}`),
);
route(
  "GET",
  "progress/vocabulary",
  empty,
  empty,
  z.object({ cards: integer, due: integer, reviews: integer, studied: integer }),
  ({ owner }) =>
    one(
      sql`select count(*)::int cards,count(*) filter(where not suspended and due<=now())::int due,(select count(*)::int from reviews where owner=${owner}) reviews,count(*) filter(where (state->>'reps')::int>0)::int studied from cards where owner=${owner}`,
    ),
);
route(
  "GET",
  "progress/skills",
  empty,
  empty,
  z.array(
    z.object({
      skill: c.skill,
      started: integer,
      completed: integer,
      seconds: integer,
      answered: integer,
      correct: integer,
      maximum: integer,
      productive_selections: integer,
    }),
  ),
  ({ owner }) =>
    rows(sql`
 select skill,count(*)::int started,count(*) filter(where status='completed')::int completed,
 coalesce(sum(extract(epoch from finished-started)) filter(where status='completed'),0)::int seconds,
 coalesce(sum((select count(*) from jsonb_object_keys(payload->'answers'))) filter(where status='completed'),0)::int answered,
 coalesce(sum((result->>'raw')::int),0)::int correct,coalesce(sum((result->>'maximum')::int),0)::int maximum,
 coalesce(sum(jsonb_array_length(payload->'responses')) filter(where status='completed'),0)::int productive_selections
 from practices left join submissions on session_id=id where owner=${owner} group by skill order by skill`),
);
