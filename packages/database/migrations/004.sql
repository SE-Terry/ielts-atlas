-- Phase 5: knowledge chunks for retrieval, immutable submission revisions, a durable
-- assessment queue with independent provider runs, progress events, notifications and
-- learner AI preferences. Learner-owned rows reference "user" and are removed with the
-- account (on delete cascade). Catalogue-derived rows (knowledge_*) carry the source's
-- licence and whether the content may be sent to an external AI provider.

-- Per-source rule for external (cloud) AI processing. Default deny: a source must be listed
-- here with cloud_eligible = true before any of its content can be sent off this machine.
create table ai_source_policy(
  source text primary key,
  cloud_eligible boolean not null default false,
  reason text not null,
  updated timestamptz not null default now()
);
insert into ai_source_policy(source, cloud_eligible, reason) values
  ('ielts', true, 'Public IELTS assessment criteria and sample scripts; paid-tier processing does not train on prompts'),
  ('idp', true, 'Public IDP IELTS sample material'),
  ('cambridge', true, 'Public Cambridge English sample material'),
  ('oewn', true, 'Open English WordNet, CC BY 4.0'),
  ('openstax', true, 'OpenStax Writing Guide, CC BY-NC-SA 4.0, non-commercial personal study'),
  ('academic-writing-task2', true, 'Question prompts; the question under assessment is always sent with the response'),
  ('general-training', true, 'Question prompts; the question under assessment is always sent with the response'),
  ('speaking', true, 'Question prompts; the question under assessment is always sent with the response'),
  ('b1', false, 'BlackTim vocabulary list: personal study only, kept local'),
  ('b2', false, 'BlackTim vocabulary list: personal study only, kept local'),
  ('c1', false, 'BlackTim vocabulary list: personal study only, kept local'),
  ('c2', false, 'BlackTim vocabulary list: personal study only, kept local'),
  ('legacy-msg', false, 'User-provided private material: never sent to external providers');

create table knowledge_chunks(
  id text primary key,                 -- sha256 of source, record, locator and content
  v text not null references versions,  -- catalogue version the chunk was derived from
  source text not null,
  record text not null,                 -- original record id (assessment id, script id, ...)
  kind text not null,                   -- band_descriptor, key_criteria, examiner_script, grammar_guide, phrase, dictionary_sense, ...
  skill text,                           -- writing, speaking, reading, listening, vocabulary
  module text,                          -- Academic, General Training
  task text,                            -- task1, task2, part1, part2, part3
  criteria text[] not null default '{}',
  topic text,
  cefr text,
  locator text not null,                -- section, page or band reference inside the record
  origin text,                          -- source URL or local reference
  title text not null,
  content text not null,
  checksum text not null,               -- sha256 of content
  content_version int not null default 1,
  permission text,
  local_only boolean not null,          -- derived from ai_source_policy at indexing time
  quality real not null default 1,
  tsv tsvector generated always as (setweight(to_tsvector('english', title), 'A') || to_tsvector('english', content)) stored,
  indexed timestamptz not null default now()
);
create index knowledge_tsv on knowledge_chunks using gin(tsv);
create index knowledge_filter on knowledge_chunks(kind, skill, task);

-- Reserved for a semantic layer once an embedding model is approved; empty until then.
create table knowledge_embeddings(
  chunk_id text references knowledge_chunks on delete cascade,
  model text not null,
  model_version text not null,
  vector real[] not null,
  created timestamptz not null default now(),
  primary key(chunk_id, model)
);

-- Exactly what was assessed: a copy of the final answer and the question at assessment time.
create table submission_revisions(
  id uuid primary key default gen_random_uuid(),
  owner text not null references "user" on delete cascade,
  session_id uuid not null references practices on delete cascade,
  ordinal int not null,                 -- which prompt of the session
  skill text not null check(skill in ('writing','speaking')),
  prompt_id text not null,
  prompt jsonb not null,                -- question text, module, task, cue, visual asset id
  response text not null,               -- learner text or transcript, never modified
  words int not null,
  checksum text not null,
  audio_id uuid,
  created timestamptz not null default now(),
  unique(session_id, ordinal, checksum)
);
create function forbid_update() returns trigger language plpgsql as $$
begin raise exception '% rows are immutable', tg_table_name; end $$;
create trigger submission_revisions_immutable before update on submission_revisions
  for each row execute function forbid_update();

create table assessment_jobs(
  id uuid primary key default gen_random_uuid(),
  owner text not null references "user" on delete cascade,
  revision_id uuid not null references submission_revisions on delete cascade,
  skill text not null,
  mode text not null check(mode in ('dual','local','cloud')),
  status text not null check(status in ('queued','preparing','evaluating','reconciling','finalizing','completed',
    'completed_with_uncertainty','partially_completed','retry_scheduled','failed','cancelled')),
  priority int not null default 0,
  rubric_version text not null,
  prompt_version text not null,
  consent_version text,                 -- learner's cloud-processing consent when mode uses Gemini
  context jsonb,                        -- retrieval result shared by both independent reviews
  result jsonb,                         -- consolidated report
  error text,
  created timestamptz not null default now(),
  updated timestamptz not null default now(),
  finished timestamptz,
  unique(owner, revision_id, mode)      -- idempotent creation
);
create index assessment_jobs_owner on assessment_jobs(owner, created desc);
create index assessment_jobs_open on assessment_jobs(status) where status not in ('completed','completed_with_uncertainty','partially_completed','failed','cancelled');

-- One row per unit of work: an independent provider review, a cross-review or the consolidation.
create table assessment_runs(
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references assessment_jobs on delete cascade,
  role text not null,                   -- review:gemini, review:local, cross:gemini, cross:local, consolidate
  provider text not null,               -- gemini, local, system
  status text not null check(status in ('pending','running','completed','retry_scheduled','failed','unavailable','skipped','cancelled')),
  attempts int not null default 0,
  run_after timestamptz not null default now(),
  lease_owner text,
  lease_expires timestamptz,
  model text,
  model_version text,
  output jsonb,                         -- validated structured output only
  usage jsonb,
  started timestamptz,
  finished timestamptz,
  error text,
  unique(job_id, role)
);
create index assessment_runs_ready on assessment_runs(provider, run_after) where status in ('pending','retry_scheduled');
create index assessment_runs_leased on assessment_runs(lease_expires) where status = 'running';

create table assessment_events(
  id bigint generated always as identity primary key,
  job_id uuid not null references assessment_jobs on delete cascade,
  at timestamptz not null default now(),
  stage text not null,                  -- saved, preparing, review:gemini, review:local, cross_review, consolidating, ready, ...
  status text not null,                 -- started, completed, retry_scheduled, failed, skipped, unavailable
  detail text                           -- learner-safe text; never prompts, secrets or stack traces
);
create index assessment_events_job on assessment_events(job_id, id);

create table notifications(
  id bigint generated always as identity primary key,
  owner text not null references "user" on delete cascade,
  kind text not null,
  job_id uuid references assessment_jobs on delete cascade,
  title text not null,
  body text not null,
  link text,
  created timestamptz not null default now(),
  read timestamptz
);
create index notifications_owner on notifications(owner, created desc);

create table learner_ai_preferences(
  owner text primary key references "user" on delete cascade,
  mode text not null default 'local' check(mode in ('dual','local','cloud')),
  cloud_consent_version text,           -- set when the learner agreed to send work to Google Gemini
  cloud_consent_at timestamptz,
  updated timestamptz not null default now()
);
