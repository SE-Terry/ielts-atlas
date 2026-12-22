-- Phase 10A: AI learning companion. Strictly additive: existing conversations and messages keep
-- working. An earlier release can use these tables, but does not know the status 'cancelled'
-- (docs/phase10a-integration-handoff.md, Rollback).

-- Tutor -------------------------------------------------------------------------------------
-- What the conversation is about: a reference to one of the learner's own records, checked by the
-- server each time it is used. {"type": ..., "id": ..., "label": ...}
alter table tutor_conversations add column context jsonb check (context is null or jsonb_typeof(context) = 'object');

alter table tutor_messages
  add column request uuid,                                  -- idempotency key of the learner's request
  add column stage text,                                    -- where a pending answer is: queued, preparing, starting_model, generating
  add column error text,                                    -- machine-readable reason of a failure
  add column attempt smallint not null default 1,
  add column heartbeat timestamptz,                         -- renewed while the server works; old = interrupted
  add column local_only boolean not null default false,     -- built from material that must never leave this server
  add column context jsonb,                                 -- the context this answer was built from
  add column notes jsonb,                                   -- what the learner should know: uncertainty, withheld material
  add column followups jsonb;                               -- suggested next questions
create unique index tutor_messages_request on tutor_messages(request) where request is not null;
-- A learner can stop an answer. The new set contains every old value.
alter table tutor_messages drop constraint tutor_messages_status_check;
alter table tutor_messages add constraint tutor_messages_status_check check (status in ('pending','complete','failed','cancelled'));

-- Virtual Speaking examiner ------------------------------------------------------------------
-- A guided practice or a mock interview over one three-part scenario. Recordings, submission and
-- assessment belong to the ordinary practice; this row only remembers where the interview is.
-- Examinations under test conditions are not here: they stay in exams / exam_components.
create table speaking_interviews (
  id uuid primary key default gen_random_uuid(),
  owner text not null references "user" on delete cascade,
  mode text not null check (mode in ('guided','interview')),
  practice_id uuid not null unique references practices on delete cascade,
  topic text not null,
  part smallint not null default 1 check (part between 1 and 3),
  question smallint not null default 0 check (question >= 0),
  phase text not null default 'intro' check (phase in ('intro','ask','prepare','speak','done')),
  phase_started timestamptz not null default now(),
  revision integer not null default 0,
  created timestamptz not null default now(),
  finished timestamptz
);
create index speaking_interviews_owner on speaking_interviews(owner, created desc);

-- Coaching -----------------------------------------------------------------------------------
-- The learner's answer to one recommendation. The recommendation is derived from their records each
-- time; only the decision and the evidence it was based on are stored.
create table coaching_decisions (
  id uuid primary key default gen_random_uuid(),
  owner text not null references "user" on delete cascade,
  key text not null,                                        -- what was recommended, e.g. reading.headings
  decision text not null check (decision in ('accepted','dismissed')),
  evidence text not null,                                   -- fingerprint: new evidence may bring it back
  recommendation jsonb not null,                            -- what the learner saw
  activity_id uuid references learning_activities on delete set null,
  created timestamptz not null default now()
);
create index coaching_decisions_owner on coaching_decisions(owner, key, created desc);
