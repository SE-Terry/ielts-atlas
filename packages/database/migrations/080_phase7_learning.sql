-- Phase 7: personalized learning journey. Owns only learning_* tables. Learner rows reference
-- "user" and go with the account (on delete cascade). Evidence is not copied here: competencies
-- are derived on read from practices, submissions, assessment_jobs, wb_attempts and reviews.
-- Module, target band, exam date, preferred skills and timezone stay in profiles.preferences.
-- Depends on 001-009 and 060 (wb_*). Independent of 070 (admin).

create table learning_profiles (
  owner text primary key references "user" on delete cascade,
  objective text check (objective in ('exam','proficiency','general')),
  level text check (level in ('starting','building','confident','advanced','unsure')),
  official jsonb,                       -- learner-entered official result; never inferred
  skill_targets jsonb not null default '{}',
  exam_plan text check (exam_plan in ('booked','flexible','none')),
  days smallint[] not null default '{}' check (days <@ array[1,2,3,4,5,6,7]::smallint[]),
  minutes smallint check (minutes between 10 and 240),
  session_minutes smallint check (session_minutes between 10 and 120),
  unavailable date[] not null default '{}',
  style text check (style in ('textbook','practice','mixed')),
  emphasis text check (emphasis in ('balanced','vocabulary','focus')),
  focus text[] not null default '{}' check (focus <@ array['reading','listening','writing','speaking']),
  series text not null default 'auto' check (series in ('auto','mindset','complete','atlas','practice')),
  starting_resource text,
  onboarding_status text not null default 'not_started' check (onboarding_status in ('not_started','in_progress','skipped','completed')),
  onboarding_step smallint not null default 0,
  updated timestamptz not null default now()
);

-- One plan per learner; its history lives in learning_plan_revisions.
create table learning_plans (
  id uuid primary key default gen_random_uuid(),
  owner text not null unique references "user" on delete cascade,
  version int not null default 1,
  paused boolean not null default false,
  signature text not null,              -- digest of the inputs that change the plan materially
  state jsonb not null,                 -- stage, priorities, programme and constraints at the last revision
  created timestamptz not null default now(),
  updated timestamptz not null default now()
);

create table learning_plan_revisions (
  plan_id uuid not null references learning_plans on delete cascade,
  version int not null,
  trigger text not null,                -- created, profile, evidence, learner, resource, resumed
  summary jsonb not null,               -- learner-facing lines explaining what changed
  created timestamptz not null default now(),
  primary key (plan_id, version)
);
create trigger learning_plan_revisions_immutable before update on learning_plan_revisions
  for each row execute function wb_reject_update();

create table learning_activities (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references learning_plans on delete cascade,
  owner text not null references "user" on delete cascade,
  day date not null,
  position smallint not null,
  key text not null,                    -- kind:resource; one per plan and day
  kind text not null,
  skill text,
  ref jsonb not null,
  title text not null,
  detail text,
  minutes smallint not null check (minutes between 1 and 240),
  required boolean not null,
  mode text not null,
  reason jsonb not null,                -- {code, text, personalized}
  evidence jsonb not null default '[]',
  status text not null default 'planned' check (status in ('planned','in_progress','completed','skipped','deferred','replaced','withdrawn')),
  origin text not null default 'engine' check (origin in ('engine','learner','moved')),
  version int not null,                 -- plan version that created it
  practice_id uuid references practices on delete set null,
  created timestamptz not null default now(),
  updated timestamptz not null default now(),
  completed timestamptz,
  unique (plan_id, day, key)
);
create index learning_activities_day on learning_activities(owner, day);
create index learning_activities_practice on learning_activities(practice_id) where practice_id is not null;

-- A diagnostic is an ordinary practice session (same engine, same scoring) marked as such.
create table learning_diagnostics (
  id uuid primary key default gen_random_uuid(),
  owner text not null references "user" on delete cascade,
  skill text not null check (skill in ('reading','listening','writing','speaking')),
  practice_id uuid not null references practices on delete cascade,
  reused boolean not null default false,  -- learner chose to count earlier work
  status text not null default 'in_progress' check (status in ('in_progress','completed','abandoned')),
  started timestamptz not null default now(),
  finished timestamptz,
  unique (owner, practice_id)
);
create unique index learning_diagnostics_open on learning_diagnostics(owner, skill) where status = 'in_progress';
