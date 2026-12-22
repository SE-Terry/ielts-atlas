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
      or (s.area like '%Reading' and s.test_id is not null and length(trim(s.passage))>0 and s.audio is null))
    and not exists(select from catalog_edits e where e.state='published' and e.entity in(s.id,b.id,i.id))
  group by s.v,s.id,b.v,b.id
), eligible as (
  select coalesce(c.test_id,c.id) id,c.area,c.source,c.asset,c.audio,
    array_agg(c.id order by n) filter(where n=(select min(b.first) from blocks b where b.v=${v} and b.section_id=c.id)) sections
  from checked c cross join lateral unnest(c.nums) n
  left join papers p on p.v=${v} and p.id=c.test_id and p.area=c.area and p.source=c.source and p.asset=c.asset
  where c.audio is not null or (p.complete and p.source in ('cambridge-21','cambridge-3','idp','ielts'))
  group by 1,2,3,4,5
  having bool_and(c.valid and cardinality(c.nums)=c.last-c.first+1)
    and array_agg(n order by c.page,c.first,n)=array(select generate_series(1,40))
    and count(distinct c.id)=case when c.audio is null then 3 else 1 end
)
select id,area,source,sections from eligible e
where audio is not null or (select count(*) from sections where v=${v} and test_id=e.id)=3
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
  return { candidates, sections };
}
