-- Phase 5.2: Speaking activation.
-- 1. Recording-specific authorization. Consent to send Writing answers to Google never covers
--    voice recordings: sending audio to Gemini needs its own, separately versioned consent.
alter table learner_ai_preferences
  add column audio_consent_version text,
  add column audio_consent_at timestamptz;

-- 2. Transcription provenance: how long recognition took (milliseconds, wall clock).
alter table speech_transcripts add column processing_ms integer;


-- 3. Structured-output reliability: one content-free row per model attempt (no prompt, no reply,
--    no learner text). Distinguishes first-pass success, repaired success and final failure.
create table ai_structured_attempts(
  id bigserial primary key,
  at timestamptz not null default now(),
  provider text not null,
  model text,
  purpose text not null,
  job_id uuid,
  role text,
  attempt int not null,               -- 1 = first generation, 2.. = repair attempts
  outcome text not null check (outcome in ('valid','invalid','error')),
  category text,                      -- null when valid; see packages/ai/structured.ts categoryOf
  reason text,                        -- schema paths and rule codes only
  output_tokens int,
  max_output_tokens int,
  truncated boolean,
  ms int
);
create index ai_structured_attempts_at on ai_structured_attempts(at desc);
