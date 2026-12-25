-- both ways: the release before works with this too (deploy/switch.sh reads this line). It only adds a table.
-- Word look-up: Vietnamese that Atlas corrected. It is shown instead of Google's text, which stays as it came.
create table word_corrections(text text primary key, vietnamese text not null, created timestamptz not null default now());
