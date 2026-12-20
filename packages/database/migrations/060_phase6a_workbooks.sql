-- Phase 6A owns only wb_* tables. Immutable definitions include private keys.
create table wb_courses (
  id text, version int check(version>0), body jsonb not null, published boolean not null default true,
  primary key(id,version)
);
create trigger wb_courses_immutable before update of body on wb_courses for each row execute function forbid_update();
create table wb_sessions (
  id uuid primary key default gen_random_uuid(), owner text not null references "user" on delete cascade,
  course text not null, version int not null, active boolean not null default true,
  current text not null, drafts jsonb not null default '{}', started timestamptz not null default now(),
  updated timestamptz not null default now(), unique(owner,course,version), foreign key(course,version) references wb_courses
);
create table wb_attempts (
  id bigint generated always as identity primary key, session_id uuid not null references wb_sessions on delete cascade,
  activity text not null, response jsonb not null, correct boolean, created timestamptz not null default now()
);
create index wb_attempt_history on wb_attempts(session_id,id);
create trigger wb_attempts_immutable before update on wb_attempts for each row execute function forbid_update();
create table wb_links (
  session_id uuid references wb_sessions on delete cascade, activity text, practice_id uuid references practices on delete cascade,
  primary key(session_id,activity,practice_id)
);
create table wb_notes (
 owner text references "user" on delete cascade, scope text, body text not null, updated timestamptz default now(), primary key(owner,scope)
);
create table wb_books (id text primary key, metadata jsonb not null);
create table wb_positions (
 owner text references "user" on delete cascade, book text references wb_books, position jsonb not null default '{}', primary key(owner,book)
);
-- Dedicated asset version keeps the published exam snapshot immutable.
create table wb_resources (
 v text not null, asset text not null, book text references wb_books,
 metadata jsonb not null, published boolean not null default false, primary key(v,asset),
 foreign key(v,asset) references assets
);
create table wb_pages (
 v text, asset text, page int check(page>0), body text not null,
 primary key(v,asset,page), foreign key(v,asset) references wb_resources on delete cascade
);
