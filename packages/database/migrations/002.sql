-- Derive bookmarkable topic identities from source labels, independent of version.
create view speaking_topics as
select v, encode(sha256(convert_to('topic:' || topic,'UTF8')),'hex') id,
       topic, array_agg(distinct part order by part) parts,count(*)::int groups
from prompts where skill='speaking' and topic is not null group by v,topic;
create view supplements as
select d.v,d.id,d.category,d.source,d.asset,d.filename,d.origin
from documents d join assets a on a.v=d.v and a.id=d.asset
where d.category in ('supplementary','grammar and writing') and a.delivery='file';
insert into identities select distinct id,'topic' from speaking_topics;
insert into identities select distinct id,'supplement' from supplements;
create index sections_paper on sections(v,test_id,page);
create index blocks_by_section on blocks(v,section_id,first);
create index prompt_references on prompts(v,canonical_id);
create index prompt_topics on prompts(v,topic);
