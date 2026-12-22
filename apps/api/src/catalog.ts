import { candidateQuery } from "./coverage";
import { z } from "zod";
import { sql, rows } from "../../../packages/database";
import * as c from "../../../packages/contracts";
import { route, limit, one, Problem } from "./routes";
const { empty, byId, page, text } = c;
const get = "GET";
route(
  get,
  "catalog/overview",
  empty,
  empty,
  c.overview,
  ({ v }) =>
    one(sql`
select v version,manifest->'counts' entities,
(select count(distinct canonical_id)::int from prompts where v=${v} and ready) ready,
(select count(*)::int from vocabulary where v=${v} and status='exact_match') exact,
(select sum(cardinality(questions)+(cue is not null)::int)::int from prompts where v=${v}) individual_questions,
(select count(*)::int from papers where v=${v} and complete and area like '%Reading') complete_reading,
(select count(*)::int from (${candidateQuery(v)}) eligible where area='Listening') complete_listening from versions where v=${v}`),
);
route(
  get,
  "catalog/coverage",
  empty,
  empty,
  c.coverage,
  ({ v }) =>
    rows(sql`
 select area,'canonical prompts' unit,count(distinct canonical_id)::int total,count(distinct canonical_id) filter(where ready)::int ready from prompts where v=${v} group by area
 union all select area,'answer positions',count(*)::int,count(*) filter(where ready)::int from sections s join blocks b on s.v=b.v and b.section_id=s.id join items i on b.v=i.v and i.group_id=b.id where s.v=${v} group by area order by area`),
);
route(
  get,
  "catalog/sources",
  empty,
  page,
  c.source.array(),
  ({ v, q }) =>
    rows(sql`select id,publisher,permission,link from sources where v=${v} order by id ${limit(q)}`),
);
for (const [path, field] of Object.entries({
  "catalog/themes": "unnest(themes) from prompts",
  "catalog/question-types": "unnest(types) from prompts",
  "catalog/modules": "module from prompts",
  "catalog/skills": "skill from prompts",
  "vocabulary/topics": "unnest(topics) from vocabulary",
  "vocabulary/levels": "level from vocabulary",
})) {
  route(get, path, empty, page, c.strings, async ({ v, q }) =>
    (
      await rows(
        sql`select distinct value from (select ${sql.raw(field.replace(" from ", " as value from "))} where v=${v} ${path === "catalog/skills" ? sql`union select case when audio is null then 'reading' else 'listening' end from sections where v=${v}` : sql``}) t where value is not null order by value ${limit(q)}`,
      )
    ).map((x) => x.value),
  );
}
route(
  get,
  "speaking/topics",
  empty,
  page,
  c.speakingTopic.array(),
  ({ v, q }) => rows(sql`select * from speaking_topics where v=${v} order by topic,id ${limit(q)}`),
);
route(
  get,
  "supplements",
  empty,
  page,
  c.supplement.array(),
  ({ v, q }) => rows(sql`select * from supplements where v=${v} order by id ${limit(q)}`),
);
const question = sql`select p.*,b.body,exists(select from scripts s where s.v=p.v and s.question_id=p.id) samples,exists(select from scripts s where s.v=p.v and s.question_id=p.id and s.comments is not null) feedback from prompts p join canonical b on p.v=b.v and p.canonical_id=b.id`;
const eq = (cols: Record<string, string | number | undefined>) =>
  sql.join(
    Object.entries(cols)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => sql` and ${sql.identifier(k)}=${v}`),
  );
const flags = (cols: Record<string, string | undefined>) =>
  sql.join(
    Object.entries(cols)
      .filter(([, v]) => v)
      .map(([k, v]) => sql` and (${sql.raw(k)})=${v === "true"}`),
  );
for (const skill of ["writing", "speaking"]) {
  route(get, `${skill}/questions`, empty, c.promptQuery, z.array(c.prompt), ({ v, q }) => {
    if (skill === "writing" ? q.part : q.task || q.module) throw new Problem(400, "Invalid skill filter");
    return rows(sql`select * from (${question} where p.v=${v} and p.skill=${skill}
 ${q.q ? sql`and to_tsvector('simple',b.body) @@ plainto_tsquery('simple',${q.q})` : sql``}) r where true
 ${eq({ module: q.module, part: q.task ?? q.part, topic: q.topic, source: q.source, visual: q.visual, reported: q.reported })}
 ${flags({ samples: q.samples, feedback: q.feedback, ready: q.ready })}
 ${q.theme ? sql`and ${q.theme}=any(themes)` : sql``}
 ${q.type ? sql`and ${q.type}=any(types)` : sql``}
 ${q.subtopic ? sql`and ${q.subtopic}=any(subtopics)` : sql``}
 order by ${q.sort === "text" ? sql`body,` : sql``} id ${limit(q)}`);
  });
  route(
    get,
    `${skill}/questions/:id`,
    byId,
    empty,
    c.promptDetail,
    ({ v, p }) =>
      one(sql`select r.*,
 (select json_agg(json_build_object('id',id,'origin',origin,'source',source) order by id) from prompts where v=r.v and canonical_id=r.canonical_id) as "references",
 array(select id from assessment where v=r.v and topic like ${`${skill}-%`} order by id) assessment from (${question} where p.v=${v} and p.id=${p.id} and p.skill=${skill}) r`),
  );
}
route(get, "writing/questions/:id/sample-answers", byId, page, z.array(c.script), ({ v, p, q }) =>
  rows(
    sql`select s.* from scripts s join prompts a on a.v=s.v and a.id=s.question_id join prompts b on b.v=a.v and b.canonical_id=a.canonical_id where s.v=${v} and b.id=${p.id} and a.area=b.area order by s.id ${limit(q)}`,
  ),
);
route(get, "assessment/exemplars", empty, page, z.array(c.script), ({ v, q }) =>
  rows(sql`select * from scripts where v=${v} order by id ${limit(q)}`),
);
route(get, "assessment/exemplars/:id", byId, empty, c.script, ({ v, p }) =>
  one(sql`select * from scripts where v=${v} and id=${p.id}`),
);
const resources = sql`select a.*,d.source,d.origin from assessment a join documents d using(v,asset)`;
route(get, "assessment/resources", empty, page, z.array(c.resource.omit({ body: true })), ({ v, q }) =>
  rows(sql`${resources} where v=${v} order by a.id ${limit(q)}`),
);
route(get, "assessment/resources/:id", byId, empty, c.resource, ({ v, p }) =>
  one(sql`${resources} where v=${v} and a.id=${p.id}`),
);
route(
  get,
  "phrases",
  empty,
  page,
  c.phrase.array(),
  ({ v, q }) => rows(sql`select * from phrases where v=${v} order by id ${limit(q)}`),
);
route(get, "vocabulary", empty, c.vocabQuery, z.array(c.vocabulary), ({ v, q }) =>
  rows(sql`select * from vocabulary where v=${v}
 ${eq({ level: q.level, part_of_speech: q.pos, status: q.status, guideword: q.guideword, source: q.source })}
 ${flags({ pronunciation: q.pronunciation, has_example: q.example, "sense_id is not null": q.definition, "position(' ' in word)>0": q.phrase })}
 ${q.q ? sql`and to_tsvector('simple',word) @@ plainto_tsquery('simple',${q.q})` : sql``}
 ${q.prefix ? sql`and starts_with(lower(word),lower(${q.prefix}))` : sql``}
 ${q.topic ? sql`and ${q.topic}=any(topics)` : sql``}
 order by ${q.sort === "text" ? sql`lower(word),` : sql``}id ${limit(q)}`),
);
route(
  get,
  "vocabulary/:id",
  byId,
  empty,
  c.vocabularyDetail,
  ({ v, p }) =>
    one(
      sql`select e.*,array(select to_jsonb(l)-'v' from forms f join lexemes l on l.v=f.v and l.id=f.lexeme where f.entry=e.id and f.v=e.v order by l.id) lexemes from vocabulary e where v=${v} and id=${p.id}`,
    ),
);
const sense = sql`select s.*,a.permission,a.link from senses s join sources a on a.v=s.v and a.id=s.source`;
route(
  get,
  "dictionary/search",
  empty,
  page.extend({ q: text.min(1).max(150) }),
  z.array(c.sense),
  ({ v, q }) =>
    rows(
      sql`${sense} where s.v=${v} and to_tsvector('simple',s.search_text) @@ plainto_tsquery('simple',${q.q}) order by s.id ${limit(q)}`,
    ),
);
route(get, "dictionary/senses/:id", byId, empty, c.sense, ({ v, p }) =>
  one(sql`${sense} where s.v=${v} and s.id=${p.id}`),
);
route(get, "vocabulary/:id/senses", byId, page, z.array(c.sense), ({ v, p, q }) =>
  rows(
    sql`select r.*,coalesce(e.sense_id=r.id,false) confirmed from candidates x join vocabulary e on e.id=x.entry and e.v=x.v join (${sense}) r on r.v=x.v and r.id=x.sense where x.v=${v} and x.entry=${p.id} order by confirmed desc,r.id ${limit(q)}`,
  ),
);

// Editorial topic matches across independent prompts. Only opaque IDs travel with code.
const scenarios = [
  {
    "topic": "Books and reading",
    "ids": [
      "f05ad3f816b32b3e7e003c81f02865598a6369685b381af48200f4a67d1834ea",
      "8b582720ad5df0f1a8a56364bdf856e62f25c7bdceb0c1ecd7ab3f2fbf501c0d",
      "c36b450be943eb75c848881e6bc005f6f3227b4827a9f6023e7c2872f276f149"
    ]
  },
  {
    "topic": "Live music",
    "ids": [
      "15a304244399e9a6216e7e0f59d241c9a49d1e1ce9dc9a5f3fd68d478dd8cb12",
      "c17ad5cc3f57568144d143d79543ba08e1daa2a60f19da04321320871bec9fa8",
      "533e555d0ac22a9716debe99578f88f548af3feead41831fce23e9c9344491f5"
    ]
  },
  {
    "topic": "Air travel",
    "ids": [
      "f7131731b81578f3334c88bf984af2a54cb71d2f1809641abdf1503e5822cb49",
      "84a0ad6533912d8ee585b56e29b787d11ee09a6c07a1e41cbb5ef0dd4cedb021",
      "c59410ed4c855ac3f77a41403640bd79ed2ed775057b7623a5c40e04a92d6a2e"
    ]
  }
];
route(get,"speaking/scenarios",empty,empty,c.scenarios, async ({v}) => {
  const available = await rows<{id:string;part:number}>(sql`
    select id,part from prompts p where v=${v} and skill='speaking' and ready
      and case when part=2 then length(trim(cue))>0 else cardinality(questions)>=3 end
      and not exists(select from catalog_edits where state='published' and entity=p.id)
  `);
  const parts=new Map(available.map(p=>[p.id,p.part]));
  return scenarios.filter(s=>s.ids.every((id,i)=>parts.get(id)===i+1));
});
