import { speakingScenarios } from "./scenarios";
import { rows, sql } from "../../../packages/database";

// Only complete reviewed editions are candidates. Revisions that touch their keys,
// passages or instructions require review before they can re-enter the mock pool.
export const candidateQuery = (v: string) => sql`
with checked as (
  select s.id,s.area,s.test_id,s.source,s.asset,s.audio,s.page,b.id gid,b.first,b.last,
    bool_and(b.ready and length(trim(b.instructions_and_items))>0 and length(trim(i.answer))>0
      and i.number between b.first and b.last) valid,
    array_agg(i.number order by i.number) nums
  from sections s
  join assets a on a.v=s.v and a.id=s.asset and a.delivery='pages'
  join assets k on k.v=s.v and k.id=s.key_asset
  join sources src on src.v=s.v and src.id=s.source and nullif(trim(src.permission),'') is not null
  join blocks b on b.v=s.v and b.section_id=s.id
  join items i on i.v=b.v and i.group_id=b.id
  where s.v=${v} and s.end_page>=s.page and nullif(trim(s.key_text),'') is not null
    and not exists(select from blocks z where z.v=s.v and z.section_id=s.id and
      (z.ready is not true or not exists(select from items j where j.v=z.v and j.group_id=z.id)))
    and array(select generate_series(s.page,s.end_page)) <@ a.pages
    and ((s.area='Listening' and s.source='cambridge-21' and s.id in ('family-l1','family-l2','family-l3','family-l4')
        and length(s.transcript)>5000 and exists(select from assets m where m.v=s.v and m.id=s.audio and m.delivery='file' and m.mime like 'audio/%' and m.duration>=1200))
      or (s.area='Listening' and s.source='cambridge-19' and s.test_id is not null and s.id ~ '^family-c19-t[1-4]-p[1-4]$'
        and length(s.transcript)>1500 and exists(select from assets m where m.v=s.v and m.id=s.audio and m.delivery='file' and m.mime like 'audio/%' and m.duration>=300))
      or (s.area like '%Reading' and s.test_id is not null and length(trim(s.passage))>0 and s.audio is null))
    and not exists(select from catalog_edits e where e.state='published' and e.entity in(s.id,b.id,i.id))
  group by s.v,s.id,b.v,b.id
), eligible as (
  select coalesce(c.test_id,c.id) id,c.area,c.source,c.asset,
    case when c.test_id is null then c.audio else null end audio,
    array_agg(c.id order by n) filter(where n=(select min(b.first) from blocks b where b.v=${v} and b.section_id=c.id)) sections
  from checked c cross join lateral unnest(c.nums) n
  left join papers p on p.v=${v} and p.id=c.test_id and p.area=c.area and p.source=c.source and p.asset=c.asset
  where (c.area='Listening' and c.test_id is null and c.audio is not null)
    or (p.complete and p.source in ('cambridge-21','cambridge-3','cambridge-19','idp','ielts'))
  group by 1,2,3,4,5
  having bool_and(c.valid and cardinality(c.nums)=c.last-c.first+1)
    and array_agg(n order by c.page,c.first,n)=array(select generate_series(1,40))
    and ((c.area like '%Reading' and count(distinct c.id)=3)
      or (c.area='Listening' and count(distinct c.id) in (1, 4)))
)
select id,area,source,sections from eligible e
where (e.area='Listening' and e.audio is not null)
  or (e.area='Listening' and (select count(*) from sections where v=${v} and test_id=e.id)=4
      and (select coalesce(sum(m.duration),0) from sections s join assets m on m.v=s.v and m.id=s.audio where s.v=${v} and s.test_id=e.id)>=1200)
  or (e.area like '%Reading' and (select count(*) from sections where v=${v} and test_id=e.id)=3)
order by area,id`;

export async function coverage(v: string) {
  const candidates = await rows(candidateQuery(v));
  const sections = await rows(sql`select s.area,count(*)::int total,
    count(*)filter(where s.audio is not null and nullif(trim(s.transcript),'') is null)::int missing_transcripts,
    count(*)filter(where a.id is null or a.delivery='blocked' or (s.area='Listening' and (m.id is null or m.delivery='blocked')))::int missing_assets,
    count(*)filter(where not exists(select from blocks b where b.section_id=s.id and b.v=s.v) or exists(
      select from blocks b where b.section_id=s.id and b.v=s.v and (not b.ready or
      (select count(*) from items i where i.group_id=b.id and i.v=b.v and trim(i.answer)<>'')<>b.last-b.first+1)))::int review
    from sections s left join assets a on a.id=s.asset and a.v=s.v left join assets m on m.id=s.audio and m.v=s.v
    where s.v=${v} group by s.area order by s.area`);
  const pool=await academicReadiness(v);
  const w=pool.writing1;
  return { candidates, sections, academic:{
    maps:w.filter(x=>x.visual==="map").length,processes:w.filter(x=>x.visual==="process").length,
    repeated:w.length-new Set(w.map(x=>x.canonical_id)).size,
    parts:pool.parts.length,scenarios:pool.scenarios.length,
    reading:pool.reading.length,listening:pool.listening.length,
    certifiedReading:pool.certified.reading.length, certifiedListening:pool.certified.listening.length,
  } };
}

// The service returns catalogue candidates and revision-pinned verified pools.
// Certification requires an explicit version-bound verification record in versions.manifest
// (verifiedPapers) AND zero intervening catalog_edits on the paper's sections, blocks or items.
// Randomized cross-paper assembly remains empty until separately approved.
export async function academicReadiness(v:string) {
  const [{active, verified, assemblyMeta}] = await rows<{
    active:boolean;
    verified:{reading?:string[];listening?:string[];assembly?:string[]}|null;
    assemblyMeta:Record<string,{startMs:number;endMs:number;deliveryMode?:string;assemblyCompatible?:boolean}>|null;
  }>(
    sql`select exists(select 1 from publication where v=${v}) active,
      (select manifest->'verifiedPapers' from versions where v=${v}) verified,
      (select manifest->'listeningPartBounds' from versions where v=${v}) "assemblyMeta"`
  );
  if (!active) throw new Error("Publication changed");
  const papers = await rows<{area:string;id:string;sections:string[]}>(candidateQuery(v));
  const rawParts = await rows<{id:string;source:string;asset:string;audio:string;part:number;start_ms:number;end_ms:number;groups:string[]}>(sql`
    select s.id, s.source, s.asset, s.audio, (min(i.number)+9)/10 part,
      0 as start_ms, round(m.duration*1000)::int end_ms, array_agg(distinct b.id) groups
    from sections s join assets m on m.v=s.v and m.id=s.audio and m.delivery='file' and m.mime like 'audio/%'
    join assets a on a.v=s.v and a.id=s.asset and a.delivery='pages'
    join blocks b on b.v=s.v and b.section_id=s.id
    join items i on i.v=s.v and i.group_id=b.id
    where s.v=${v} and s.area='Listening' and s.source='cambridge-19'
    and s.id ~ '^family-c19-t[1-4]-p[1-4]$' and m.duration>=300
    and s.key_asset=a.id and length(s.transcript)>1500 and s.end_page>=s.page
    and array(select generate_series(s.page,s.end_page)) <@ a.pages
    and not exists(select from catalog_edits e where e.state='published' and (e.entity=s.id or
      exists(select from blocks x left join items y on y.v=x.v and y.group_id=x.id where x.v=s.v and x.section_id=s.id and e.entity in (x.id,y.id))))
    group by s.v,s.id,m.duration
    having bool_and(b.ready and length(trim(i.answer))>0 and i.number between b.first and b.last)
      and array_agg(i.number order by i.number)=array(select generate_series(right(s.id,1)::int*10-9,right(s.id,1)::int*10))
    order by s.id`);
  const parts = rawParts.map((p) => {
    const b = assemblyMeta?.[p.id];
    return b
      ? { ...p, start_ms: b.startMs, end_ms: b.endMs, delivery_mode: b.deliveryMode ?? "paper_with_bounds", assembly_compatible: Boolean(b.assemblyCompatible) }
      : p;
  });
  const writing = await rows<{id:string;part:number;visual:string|null;canonical_id:string}>(sql`
    select p.id,p.part,p.visual,p.canonical_id from prompts p left join assets a on p.v=a.v and p.asset=a.id
    where p.v=${v} and p.ready and p.skill='writing' and p.module='Academic'
    and (p.part=2 or (p.part=1 and p.visual is not null and
      ((a.delivery='file' and a.mime like 'image/%') or (a.delivery='pages' and p.page=any(a.pages)))))
    and not exists(select from catalog_edits e where e.entity=p.id and e.state='published')`);
  const scenarios=await speakingScenarios(v);
  const reading = papers.filter(x=>x.area==="Academic Reading");
  const listening = papers.filter(x=>x.area==="Listening");
  const verRead = new Set(verified?.reading ?? []);
  const verList = new Set(verified?.listening ?? []);
  const verAsm = new Set(verified?.assembly ?? []);
  return {
    v,
    reading,
    readingAssembly:[],
    listening,
    parts,
    writing1:writing.filter(x=>x.part===1),
    writing2:writing.filter(x=>x.part===2),
    scenarios,
    certified:{
      reading: reading.filter(x=>verRead.has(x.id)),
      listening: listening.filter(x=>verList.has(x.id)),
      assembly: parts.filter((x:any)=>verAsm.has(x.id)),
    },
  };
}
