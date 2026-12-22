-- Private editorial import only. A separate grant is required for each new cloud visual.
create table ai_visual_evidence(
  v text not null, prompt_id text not null, asset text not null,
  sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
  metadata jsonb, cloud_approved_by text, primary key(v,prompt_id),
  foreign key(v,prompt_id) references prompts(v,id) on delete cascade
);
create table ai_operational_costs(
  entry uuid primary key, occurred timestamptz not null, provider text not null,
  usd numeric(12,6) not null, purpose text not null, evidence text not null,
  actor text not null, recorded timestamptz not null default now(),
  reverses uuid unique references ai_operational_costs,
  check ((reverses is null and usd>0) or (reverses is not null and usd<0))
);
create index ai_operational_date on ai_operational_costs(occurred);
create table ai_tutor_requests(
  owner text references "user" on delete cascade, request_id uuid,
  conversation uuid not null, created timestamptz not null default now(),
  primary key(owner,request_id)
);
create table ai_holdout(record text primary key);

create index ai_tutor_request_window on ai_tutor_requests(owner,created);
create function ai_expense_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'Reverse the expense with a new audited entry';
end $$;
create trigger ai_expense_immutable before update or delete on ai_operational_costs
  for each row execute function ai_expense_append_only();
