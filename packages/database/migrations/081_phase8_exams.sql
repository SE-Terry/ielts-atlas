-- Phase 8: Academic examinations. Owns only exam_* tables; no existing table is altered.
-- Learner work stays in the authoritative tables: each started component is an ordinary practices
-- row (selections, submissions, speech_recordings, assessment_jobs), so scoring, assessment and
-- Phase 7 evidence are reused, never copied. Depends on 001-009, 061 (wb_reject_update) and 070.

-- Editorial approval of one exact component revision for examination use. The digest covers the
-- text, keys, pages and recordings, so any changed key, page range or recording needs a new
-- approval, while an unchanged component keeps its approval in a later catalogue version.
create table exam_certifications (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('reading_paper','reading_section','listening_paper','listening_part','writing_task','speaking_scenario')),
  entity text not null,
  module text not null check (module in ('Academic','Shared')),
  v text not null references versions,        -- the version that was reviewed
  digest text not null check (digest ~ '^[a-f0-9]{64}$'),
  members text[] not null default '{}',       -- speaking scenario: introduction, cue card, discussion
  topic text,
  origin text not null default 'source' check (origin in ('source','editorial')),
  bounds jsonb,                               -- listening part: {startMs,endMs} inside the recording
  -- 'synthetic' approvals exist for tests only: never honoured without EXAM_SYNTHETIC, never counted.
  basis text not null default 'editorial' check (basis in ('editorial','synthetic')),
  evidence jsonb not null,                    -- what the reviewer checked, and their note
  approved_by text,
  created timestamptz not null default now(),
  revoked timestamptz,
  revoked_by text,
  revoked_reason text,
  check ((revoked is null) = (revoked_reason is null)),
  check (kind <> 'speaking_scenario' or cardinality(members) = 3)
);
create unique index exam_certifications_active on exam_certifications(kind, entity, digest) where revoked is null;

create table exams (
  id uuid primary key default gen_random_uuid(),
  owner text not null references "user" on delete cascade,
  request uuid not null,                      -- client request id: creating twice returns the same exam
  module text not null default 'Academic' check (module = 'Academic'),
  kind text not null check (kind in ('full','reading','listening','writing','speaking','combination','question_type','adaptive')),
  tier text not null check (tier in ('exam','practice')),
  timing text not null check (timing in ('strict','timed','untimed')),
  v text not null references versions,
  seed text not null,
  generator int not null,
  composition jsonb not null,                 -- exact component ids, order, digests and timing
  status text not null default 'ready' check (status in ('ready','in_progress','completed','cancelled')),
  assess_requested timestamptz,               -- learner asked for AI estimates of the written/spoken parts
  created timestamptz not null default now(),
  started timestamptz,
  finished timestamptz,
  unique (owner, request),
  check ((tier = 'exam') = (timing = 'strict'))
);
create index exams_owner on exams(owner, created desc);
create index exams_assess on exams(assess_requested) where assess_requested is not null;

create table exam_components (
  exam_id uuid not null references exams on delete cascade,
  position smallint not null,
  skill text not null check (skill in ('reading','listening','writing','speaking')),
  seconds int check (seconds > 0),            -- null: untimed
  status text not null default 'waiting' check (status in ('waiting','in_progress','submitted','expired','skipped','withdrawn')),
  practice_id uuid unique references practices on delete cascade,
  started timestamptz,
  deadline timestamptz,
  finished timestamptz,
  revision int not null default 0,            -- autosave order; an older tab cannot overwrite a newer one
  progress jsonb not null default '{}',       -- {current, flags, heard}
  result jsonb,                               -- objective summary at submission
  primary key (exam_id, position)
);
create index exam_components_deadline on exam_components(deadline) where status = 'in_progress';

-- Why an exam could not be composed. Shown in the private admin portal; holds no learner answers.
create table exam_generation_failures (
  id bigint generated always as identity primary key,
  owner text references "user" on delete cascade,
  kind text not null,
  tier text not null,
  v text not null,
  reasons jsonb not null,
  created timestamptz not null default now()
);
create index exam_generation_failures_recent on exam_generation_failures(created desc);

-- What was selected never changes after creation, and a recorded result never changes.
create function exam_guard() returns trigger language plpgsql as $$
begin
  if tg_table_name = 'exams' then
    if (new.id, new.owner, new.request, new.module, new.kind, new.tier, new.timing, new.v, new.seed, new.generator, new.composition, new.created)
       is distinct from (old.id, old.owner, old.request, old.module, old.kind, old.tier, old.timing, old.v, old.seed, old.generator, old.composition, old.created) then
      raise exception 'exam composition is immutable';
    end if;
  elsif old.result is not null and new.result is distinct from old.result then
    raise exception 'exam results are immutable';
  elsif old.practice_id is not null and new.practice_id is distinct from old.practice_id then
    raise exception 'exam component practice is immutable';
  end if;
  return new;
end $$;
create trigger exams_guard before update on exams for each row execute function exam_guard();
create trigger exam_components_guard before update on exam_components for each row execute function exam_guard();
