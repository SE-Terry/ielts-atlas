-- both ways: the release before works with this too (deploy/switch.sh reads this line). It only adds tables and an index.
-- Word look-up: Simple English Wiktionary (CC BY-SA), and Google's Vietnamese for words that a dictionary knows.
-- Apart from the versioned catalogue: a new copy of the dictionary needs no import and no publication.
set local lock_timeout = '5s';
create table simple_meanings(
  word text not null,                       -- lower case, as it is looked up
  n int not null,
  headword text not null,                   -- as the dictionary writes it
  pos text not null,
  text text not null,
  example text,
  primary key(word, n)
);
create table simple_forms(form text not null, word text not null, primary key(form, word));
-- One translation for everybody. Who asked for it is never stored.
create table word_translations(text text primary key, vietnamese text not null, created timestamptz not null default now());
-- What was sent to Google, as numbers only: characters in a month, and new words of a learner in a day.
create table word_translation_months(month date primary key, characters int not null default 0 check(characters >= 0));
create table word_translation_days(owner text not null references "user" on delete cascade, day date not null, words int not null default 0, primary key(owner, day));
-- A learner's own switch, apart from the preferences: the release before does not know it and would refuse them.
create table word_settings(owner text primary key references "user" on delete cascade, vietnamese boolean not null);
create index lexemes_lemma on lexemes(v, lower(lemma));
