-- Phase 9.9: what has been verified about one exact component revision, by whom or by what method.
-- Evidence is not approval: exam_certifications (081) still records the owner's decision, and only
-- that table makes a component usable in an examination. The digest is the same content digest that
-- an approval uses, so evidence stops applying when a key, recording, transcript, page range or
-- instruction changes. Strictly additive.
create table exam_evidence (
  kind text not null check (kind in ('reading_paper','reading_section','listening_paper','listening_part','writing_task','speaking_scenario')),
  entity text not null,
  digest text not null check (digest ~ '^[a-f0-9]{64}$'),
  v text not null references versions,        -- the version that was examined
  edition text not null,                      -- human-readable source and edition
  checks jsonb not null,                      -- {check id: {method, detail}} for the checks an approval requires
  limitations text[] not null default '{}',
  recommended boolean not null default false, -- in the proposed first approval set
  manifest text not null,                     -- id of the reviewed manifest it was imported from
  created timestamptz not null default now(),
  primary key (kind, entity, digest),
  check (jsonb_typeof(checks) = 'object')
);
create index exam_evidence_manifest on exam_evidence(manifest) where recommended;
