-- The practice owns the relationship. No responses or assessment content are copied.
create table wb_page_practices (
  v text not null,
  asset text not null,
  page int not null check(page>0),
  practice_id uuid not null references practices on delete cascade,
  primary key(v,asset,page,practice_id),
  foreign key(v,asset,page) references wb_pages on delete cascade
);
create index wb_page_practice_lookup on wb_page_practices(practice_id);
