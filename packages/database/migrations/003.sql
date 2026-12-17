-- Phase 5: AI usage and budget ledger. One row per provider call (or per reservation).
-- Paid calls reserve their estimated cost first; the row is settled with actual usage
-- afterwards, released if nothing was sent, or marked uncertain when the outcome is unknown
-- (counted at the reserved amount). Learner rows are kept when an account is deleted but
-- lose the link (owner set null), so spending history stays complete.
create table ai_usage(
  id bigint generated always as identity primary key,
  created timestamptz not null default now(),
  provider text not null,
  model text not null,
  purpose text not null,
  owner text references "user" on delete set null,
  job_id uuid,
  status text not null check(status in ('reserved','settled','released','uncertain','failed')),
  reserved_usd numeric(12,6) not null default 0,
  actual_usd numeric(12,6),
  input_tokens int,
  output_tokens int,
  thought_tokens int,
  audio_input_tokens int,
  latency_ms int,
  provider_request_id text,
  error text,
  settled timestamptz
);
create index ai_usage_by_day on ai_usage(created);
create index ai_usage_by_owner on ai_usage(owner, created);
