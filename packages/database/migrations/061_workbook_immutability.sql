-- The assessment trigger can inspect submission_revisions.audio_id.
-- Workbook records have no audio_id and permit no such exception.
create function wb_reject_update() returns trigger language plpgsql as $$
begin
  raise exception '% rows are immutable', tg_table_name;
end $$;
create or replace trigger wb_courses_immutable before update of body on wb_courses
  for each row execute function wb_reject_update();
create or replace trigger wb_attempts_immutable before update on wb_attempts
  for each row execute function wb_reject_update();
