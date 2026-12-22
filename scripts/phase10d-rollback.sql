-- Before an earlier release serves a database of Phase 10. Repeatable. No table, conversation or answer is deleted.
-- 1. The earlier search does not know the learner gate of the educational package, so its rows must be gone first.
--    They are copies: scripts/phase10d-publish.ts writes them again.
delete from knowledge_embeddings where chunk_id in (select id from knowledge_chunks where locator like 'p10c:%');
delete from knowledge_chunks where locator like 'p10c:%';
-- 2. An answer stopped by a build of Phase 10A alone carries a status the earlier release cannot read.
update tutor_messages set status = 'failed', error = 'cancelled', content = 'Answer cancelled.' where status = 'cancelled';
-- 3. The earlier release sends the finished turns of a conversation to Gemini when the learner allows cloud use, and
--    does not know which conversations must stay here. It leaves out turns that are not 'complete', and still shows
--    their text. scripts/phase10d-forward.sql turns them back.
update tutor_messages set status = 'failed', error = 'kept_local'
  where status = 'complete' and conversation_id in (select conversation_id from tutor_messages where local_only);
-- 4. An answer that was being written when the servers stopped.
update tutor_messages set status = 'failed', error = 'interrupted', content = 'This answer was interrupted. Please ask again.' where status = 'pending' and heartbeat < now() - interval '1 minute';
