-- both ways: the release before works with this too (deploy/switch.sh reads this line). It only adds a table.
-- Words that learners add themselves. Each has an ordinary card (cards.id = own_words.id), so reviews need nothing new.
create table own_words(
  id text primary key references identities,          -- own-<uuid>
  owner text not null references "user" on delete cascade,
  word text not null check (word <> '' and char_length(word) <= 80),
  -- Null where a dictionary knows the word: the look-up then has the meaning, with its credits.
  meaning text check (char_length(meaning) <= 500),
  example text check (char_length(example) <= 300),
  vietnamese text check (char_length(vietnamese) <= 200),
  created timestamptz not null default now()
);
create unique index own_words_word on own_words(owner, lower(word));
