-- both ways: the release before works with this too (deploy/switch.sh reads this line). To it 'pending' is one more status that is not active.
-- Sign-up with the owner's approval: a request is an account that waits as 'pending'. The trigger of migration 071
-- already refuses it a session, as it does every account that is not active.
-- It runs while the site is up: rather fail and be tried again than let everybody wait behind it.
set local lock_timeout = '5s';
alter table "user" drop constraint user_status_check;
alter table "user" add constraint user_status_check check (status in ('pending','active','disabled','archived'));
alter table "user" add constraint user_pending_learner check (status<>'pending' or role='learner');
