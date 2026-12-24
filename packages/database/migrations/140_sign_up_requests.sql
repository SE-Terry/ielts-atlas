-- Sign-up with the owner's approval: a request is an account that waits as 'pending'. The trigger of migration 071
-- already refuses it a session, as it does every account that is not active.
-- A release from before this migration works on the changed table: to it 'pending' is one more status that is not active.
alter table "user" drop constraint user_status_check;
alter table "user" add constraint user_status_check check (status in ('pending','active','disabled','archived'));
alter table "user" add constraint user_pending_learner check (status<>'pending' or role='learner');
