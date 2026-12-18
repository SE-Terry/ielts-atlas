-- Phase 5: official band descriptor registry, reconstructed from the official PDFs by
-- ielts_kb.rubric (layout-aware, no model involved). Looked up deterministically by skill,
-- task, criterion and band; never through search. Descriptor text is licensed material:
-- it lives in the database (backed up), never in Git.
create table rubric_versions(
  id text primary key,                     -- e.g. ielts-writing-band-descriptors-2023-05
  skill text not null check (skill in ('writing','speaking')),
  version text not null,                   -- as printed on the source ("Updated May 2023")
  source_document text not null,           -- catalogue document id
  source_sha256 text not null,             -- checksum of the PDF the text came from
  extractor text not null,
  content_sha256 text not null,            -- checksum of the extracted records
  validation jsonb not null,               -- the validator's checks (passed/failed, no text)
  active boolean not null default false,
  imported timestamptz not null default now()
);
-- At most one active version per skill.
create unique index rubric_versions_active on rubric_versions(skill) where active;

create table rubric_descriptors(
  rubric_id text not null references rubric_versions on delete cascade,
  task text not null check (task in ('task1','task2','speaking')),
  criterion text not null,
  band int not null check (band between 0 and 9),
  paragraphs jsonb not null,               -- [{text, bold:[runs], module: academic|general_training|null}]
  spans_all_criteria boolean not null default false,
  page int not null,
  bbox real[] not null,                    -- PDF points: x0, y0, x1, y1
  verification text not null,              -- how this record was checked
  primary key (rubric_id, task, criterion, band)
);
