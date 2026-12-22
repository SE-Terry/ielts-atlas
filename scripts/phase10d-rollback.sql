-- Before an earlier release serves a database of Phase 10. Run by scripts/release-privacy.ts, which refuses while
-- anything is connected, checks the result and leaves the record that deploy/privacy-gate.mjs asks for.
-- Repeatable. No table, conversation, report or answer is deleted.
-- 0. An unfinished assessment whose local review is written would be summarised by Gemini in the earlier release.
do $$ begin
  if exists(select 1 from assessment_jobs j join assessment_runs r on r.job_id = j.id where j.finished is null and r.provider = 'local' and r.role like 'review:%' and r.status in ('completed','running'))
  then raise exception 'An assessment is half finished: let the worker finish it first'; end if;
end $$;
-- 1. The earlier search does not know the learner gate of the educational package, so its rows must be gone first.
--    They are copies: scripts/phase10d-publish.ts writes them again.
delete from knowledge_embeddings where chunk_id in (select id from knowledge_chunks where locator like 'p10c:%');
delete from knowledge_chunks where locator like 'p10c:%';
-- 2. An answer stopped by a build of Phase 10A alone carries a status the earlier release cannot read.
update tutor_messages set status = 'failed', error = 'cancelled', content = 'Answer cancelled.' where status = 'cancelled';
-- 3. An answer that was being written when the servers stopped.
update tutor_messages set status = 'failed', stage = null, error = 'interrupted', content = 'This answer was interrupted. Please ask again.' where status = 'pending';
-- 4. The earlier release sends the finished turns of a conversation to Gemini when the learner allows cloud use, and
--    does not know which conversations must stay here. It leaves out turns that are not 'complete', and still shows
--    their text. The rule is `keptHere` of apps/api/src/tutor.ts. scripts/phase10d-forward.sql turns them back.
update tutor_messages set status = 'failed', error = 'kept_local'
  where status = 'complete' and conversation_id in (select conversation_id from tutor_messages where role = 'assistant' and (local_only or provider is null or provider not in ('gemini','atlas')));
-- 5. The same for a report that stopped half way: tried again there, a review written from private references or chart
--    data would go to Gemini. Without the consent on this one assessment it is finished on this server.
update assessment_jobs j set consent_version = null
  where skill = 'writing' and mode = 'dual' and consent_version is not null and status in ('failed','partially_completed')
    and (coalesce(jsonb_array_length(nullif(context->'referenceDifferences', 'null')), 0) > 0 or (context->'visual'->>'cloudEligible') = 'false')
    and exists(select 1 from assessment_runs r where r.job_id = j.id and r.provider = 'local' and r.role like 'review:%' and r.status = 'completed');
