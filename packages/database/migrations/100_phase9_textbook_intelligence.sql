-- Phase 9.5-9.6: Academic Textbook Intelligence, Verified Audio Alignment,
-- Structured Exercises, and Pronunciation Self-Review.
-- Strictly additive (100-109 range). Never modifies 001..080 or learning_* tables.

create table if not exists wb_textbook_units (
  v text not null,
  asset text not null,
  book_id text not null references wb_books(id) on delete cascade,
  unit_key text not null,
  unit_number int,
  title text not null,
  printed_start_page int,
  printed_end_page int,
  pdf_start_page int not null check (pdf_start_page > 0),
  pdf_end_page int not null check (pdf_end_page >= pdf_start_page),
  academic_classification text not null check (
    academic_classification in (
      'academic_specific',
      'shared_ielts',
      'general_foundation',
      'general_training_specific'
    )
  ),
  skills text[] not null default '{}',
  learning_objectives text[] not null default '{}',
  sections jsonb not null default '[]',
  extraction_confidence numeric(4,3) not null default 0.0,
  validation_state text not null check (
    validation_state in ('detected', 'extracted', 'provisional', 'verified', 'interactive')
  ),
  metadata jsonb not null default '{}',
  primary key (v, asset, unit_key),
  foreign key (v, asset) references wb_resources(v, asset) on delete cascade
);

create index if not exists wb_textbook_units_book_idx
  on wb_textbook_units (book_id, pdf_start_page);

create table if not exists wb_textbook_exercises (
  id text primary key,
  v text not null,
  asset text not null,
  book_id text not null references wb_books(id) on delete cascade,
  unit_key text not null,
  edition text not null,
  section text not null,
  exercise_number text not null,
  title text not null,
  page_start int not null check (page_start > 0),
  page_end int not null check (page_end >= page_start),
  printed_pages int[] not null default '{}',
  skill text not null,
  academic_relevance text not null check (
    academic_relevance in (
      'academic_specific',
      'shared_ielts',
      'general_foundation',
      'general_training_specific'
    )
  ),
  question_type text not null,
  instructions text not null,
  content jsonb not null default '{}',
  -- Private server-side answer key and provenance; never returned before submission.
  answer_spec jsonb not null default '{}',
  audio_refs jsonb not null default '[]',
  transcript_refs jsonb not null default '[]',
  learning_objective text not null,
  topic text,
  cefr_level text,
  estimated_minutes int not null default 10 check (estimated_minutes > 0),
  prerequisites text[] not null default '{}',
  eligibility text not null default 'eligible',
  extraction_confidence numeric(4,3) not null default 0.0,
  validation_state text not null check (
    validation_state in ('detected', 'extracted', 'provisional', 'verified', 'interactive')
  ),
  interactive_mode text not null default 'objective' check (
    interactive_mode in ('objective', 'guided_subjective', 'pronunciation_self_review', 'reference_only')
  ),
  workbook_course_id text,
  workbook_activity_id text,
  published boolean not null default false,
  metadata jsonb not null default '{}',
  foreign key (v, asset) references wb_resources(v, asset) on delete cascade
);

create index if not exists wb_textbook_exercises_book_page_idx
  on wb_textbook_exercises (book_id, page_start, page_end)
  where published;

create index if not exists wb_textbook_exercises_unit_idx
  on wb_textbook_exercises (book_id, unit_key, exercise_number);

create table if not exists wb_audio_alignments (
  id text primary key,
  v text not null,
  book_id text not null references wb_books(id) on delete cascade,
  pdf_asset text,
  audio_asset text not null,
  unit_key text,
  page_numbers int[] not null default '{}',
  exercise_id text references wb_textbook_exercises(id) on delete set null,
  disc_number int,
  track_number text,
  classification text not null check (
    classification in (
      'listening_exam_prep',
      'general_listening',
      'vocabulary',
      'grammar',
      'pronunciation',
      'speaking_example',
      'classroom_instruction',
      'unclassified'
    )
  ),
  duration_seconds numeric(10,3),
  transcript_text text,
  transcript_provenance text not null default 'none' check (
    transcript_provenance in ('publisher_verified', 'machine_generated', 'none')
  ),
  evidence jsonb not null default '[]',
  confidence numeric(4,3) not null default 0.0,
  validation_state text not null check (
    validation_state in ('verified', 'review_queue', 'unmapped')
  ),
  exam_candidate boolean not null default false,
  published boolean not null default false,
  foreign key (v, audio_asset) references wb_resources(v, asset) on delete cascade
);

create index if not exists wb_audio_alignments_book_idx
  on wb_audio_alignments (book_id, validation_state);

create table if not exists wb_exercise_drafts (
  owner text not null references "user"(id) on delete cascade,
  exercise_id text not null references wb_textbook_exercises(id) on delete cascade,
  response jsonb not null default '{}',
  updated timestamptz not null default now(),
  primary key (owner, exercise_id)
);

create table if not exists wb_exercise_attempts (
  id bigint generated always as identity primary key,
  owner text not null references "user"(id) on delete cascade,
  exercise_id text not null references wb_textbook_exercises(id) on delete cascade,
  response jsonb not null,
  score_raw int,
  score_max int,
  correct boolean,
  feedback jsonb not null default '{}',
  practice_id uuid references practices(id) on delete set null,
  recording_id uuid,
  created timestamptz not null default now()
);

create index if not exists wb_exercise_attempts_owner_ex_idx
  on wb_exercise_attempts (owner, exercise_id, id);

drop trigger if exists wb_exercise_attempts_immutable on wb_exercise_attempts;
create trigger wb_exercise_attempts_immutable
  before update on wb_exercise_attempts
  for each row execute function wb_reject_update();
