-- Phase 6D: private administration. Owned by the admin portal (feat/phase6d-private-admin-portal).
-- Numbered 070 so it sorts after Phase 6A/6B (060-069). Additive only: no existing column changes.

-- Roles and account status live on Better Auth's user table. Better Auth does not know these
-- columns, so its public update-user endpoint cannot change them.
alter table "user" add column if not exists role text not null default 'learner' check (role in ('owner','learner'));
alter table "user" add column if not exists status text not null default 'active' check (status in ('active','disabled','archived'));
alter table "user" add column if not exists status_changed timestamptz;

-- Sessions created by the admin sign-in. A learner session is never accepted by the admin API.
create table admin_sessions(
  session_id text primary key references session(id) on delete cascade,
  created timestamptz not null default now()
);

-- Append-only record of privileged actions. Summaries are sanitised by the API: never
-- passwords, tokens, essays, transcripts or recordings.
create table admin_audit(
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor text,
  actor_label text not null,
  action text not null,
  target_type text not null,
  target_id text,
  outcome text not null check (outcome in ('success','denied','failed')),
  summary jsonb not null default '{}',
  request_id text
);
create index admin_audit_at on admin_audit(at desc);
create index admin_audit_target on admin_audit(target_type, target_id, at desc);
create function admin_audit_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'admin_audit is append-only';
end $$;
create trigger admin_audit_immutable before update or delete on admin_audit
  for each row execute function admin_audit_append_only();

-- Before and after images of administrative edits to records that have no version of their own
-- (textbook metadata, resource metadata). Course bodies are versioned in wb_courses instead.
create table admin_revisions(
  id bigint generated always as identity primary key,
  kind text not null,
  target text not null,
  before jsonb,
  after jsonb,
  actor text,
  at timestamptz not null default now()
);
create index admin_revisions_target on admin_revisions(kind, target, id desc);

-- Curated catalogue corrections. The acquired records are never changed: publishing a catalogue
-- revision copies the published version and applies every active edit in order. Edits persist,
-- so they can be applied again on top of a later dataset import.
create table catalog_edits(
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('prompt','section','block','item','vocabulary')),
  entity text not null,
  op text not null check (op in ('update','create','withdraw')),
  changes jsonb not null default '{}',
  note text,
  state text not null default 'pending' check (state in ('pending','published','discarded')),
  actor text,
  created timestamptz not null default now(),
  published_v text references versions
);
create index catalog_edits_entity on catalog_edits(kind, entity, id);
create table catalog_revisions(
  v text primary key references versions,
  base text not null references versions,
  edits int not null,
  actor text,
  at timestamptz not null default now()
);

-- Page-to-recording evidence. Only 'verified' rows are written into the resource's linkedAudio,
-- which is what learners see. Older rows are kept (superseded), never deleted.
create table admin_audio_mappings(
  id bigint generated always as identity primary key,
  book text not null references wb_books,
  resource text not null,
  page int not null check (page > 0),
  exercise text not null,
  audio text,
  state text not null check (state in ('verified','probable','ambiguous','unresolved')),
  evidence text,
  actor text,
  at timestamptz not null default now(),
  superseded timestamptz
);
create index admin_audio_mappings_current on admin_audio_mappings(resource, page) where superseded is null;

-- Import Centre jobs. Files are staged under ADMIN_STAGING_ROOT/<id>/files; the existing
-- `ielts-kb textbooks import` intake does validation, hashing, archive safety and classification.
create table admin_imports(
  id uuid primary key default gen_random_uuid(),
  label text not null,
  book_hint text,
  status text not null check (status in ('uploading','waiting','validating','reviewing','storing',
    'completed','partially_completed','failed','cancelled')),
  files jsonb not null default '[]',
  result jsonb,
  review jsonb not null default '{}',
  error text,
  actor text,
  created timestamptz not null default now(),
  updated timestamptz not null default now(),
  finished timestamptz
);
create index admin_imports_open on admin_imports(status) where status in ('waiting','validating','storing');
