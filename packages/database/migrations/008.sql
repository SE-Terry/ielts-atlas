-- Phase 5: AI vocabulary enrichment, a separate versioned layer. The original BlackTim entries
-- (vocabulary) and WordNet senses are never modified. Nothing here counts as verified dictionary
-- content until a person marks it verified.
create table vocabulary_enrichments(
  entry text not null,                      -- vocabulary.id (identity, stable across versions)
  version int not null,
  status text not null check (status in ('ai_suggested','needs_review','verified','rejected')),
  chosen_sense text,                        -- a candidate WordNet sense the model picked, or null
  confidence real not null check (confidence between 0 and 1),
  payload jsonb not null,                   -- definition, explanation, examples, collocations, ...
  provider text not null,
  model text not null,
  prompt_version text not null,
  created timestamptz not null default now(),
  reviewed_at timestamptz,
  primary key (entry, version)
);
create index vocabulary_enrichments_status on vocabulary_enrichments(status, created desc);
