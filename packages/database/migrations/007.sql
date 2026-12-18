-- Phase 5: knowledge-grounded AI tutor. One provider per message (not dual review); every
-- answer keeps the sources it was given and the citations that survived validation.
create table tutor_conversations(
  id uuid primary key default gen_random_uuid(),
  owner text not null references "user" on delete cascade,
  title text not null,
  created timestamptz not null default now(),
  updated timestamptz not null default now()
);
create index tutor_conversations_owner on tutor_conversations(owner, updated desc);

create table tutor_messages(
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references tutor_conversations on delete cascade,
  role text not null check (role in ('user','assistant')),
  status text not null default 'complete' check (status in ('pending','complete','failed')),
  content text not null,
  sources jsonb,          -- [{ref, id, title, locator, kind}] given to the model (assistant only)
  citations jsonb,        -- refs the answer cites that exist in sources
  links jsonb,            -- practice questions offered, validated against the catalogue
  provider text,
  model text,
  created timestamptz not null default now()
);
create index tutor_messages_conversation on tutor_messages(conversation_id, created);
