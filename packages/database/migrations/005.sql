-- Phase 5: Speaking recordings, transcripts and acoustic measurements.
-- Audio files live in private storage outside the web root (AI_STORAGE_PATH/recordings/<owner>/),
-- served only through the authenticated API. Rows and files are removed with the account.
create table speech_recordings(
  id uuid primary key default gen_random_uuid(),
  owner text not null references "user" on delete cascade,
  session_id uuid not null references practices on delete cascade,
  ordinal int not null,                  -- which prompt of the session
  path text not null,                    -- relative to AI_STORAGE_PATH
  mime text not null,                    -- detected from the file signature, not the browser's claim
  bytes int not null,
  duration_s real not null,              -- from ffprobe
  sha256 text not null,
  created timestamptz not null default now(),
  expires timestamptz,                   -- retention: deleted after this time unless kept
  unique(session_id, ordinal, sha256)
);
create index speech_recordings_owner on speech_recordings(owner, created desc);

create table speech_transcripts(
  id uuid primary key default gen_random_uuid(),
  recording_id uuid not null references speech_recordings on delete cascade,
  kind text not null check(kind in ('machine','learner_corrected')),
  engine text not null,                  -- e.g. whisper-base via Open WebUI, or gemini model id
  engine_version text,
  text text not null,
  segments jsonb,                        -- [{start, end, text}] when the engine returns them
  created timestamptz not null default now()
);

create table speech_measurements(
  recording_id uuid primary key references speech_recordings on delete cascade,
  version text not null,
  measurements jsonb not null,           -- duration, speaking time, pauses, speech rate (see docs/speech-processing.md)
  created timestamptz not null default now()
);

-- Revisions stay immutable, except that deleting a recording may clear the link to it.
create or replace function forbid_update() returns trigger language plpgsql as $$
begin
  if tg_table_name = 'submission_revisions' and old.audio_id is not null and new.audio_id is null
     and (to_jsonb(new) - 'audio_id') = (to_jsonb(old) - 'audio_id') then
    return new;
  end if;
  raise exception '% rows are immutable', tg_table_name;
end $$;
alter table submission_revisions add constraint submission_revisions_audio_fk foreign key (audio_id) references speech_recordings on delete set null;
