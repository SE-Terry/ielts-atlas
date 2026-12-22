-- Before Phase 10 serves a database again after scripts/phase10d-rollback.sql. Repeatable.
-- The turns were only marked, so that the earlier release would not send them to Gemini; Phase 10 checks this itself.
update tutor_messages set status = 'complete', error = null where status = 'failed' and error = 'kept_local';
