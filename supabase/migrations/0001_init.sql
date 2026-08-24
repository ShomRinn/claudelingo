-- 0001_init: базовая схема (см. docs/database.md)

create table programs (
  id          bigint generated always as identity primary key,
  title       text not null,
  source_name text not null,
  created_at  timestamptz not null default now()
);

create table books (
  id          bigint generated always as identity primary key,
  program_id  bigint not null references programs(id) on delete cascade,
  title       text not null,
  source_name text not null,
  lang        text not null check (lang in ('ru','lt')),
  created_at  timestamptz not null default now()
);

create table chapters (
  id          bigint generated always as identity primary key,
  program_id  bigint not null references programs(id) on delete cascade,
  position    int not null,
  title       text not null,
  grammar     text[] not null default '{}',
  vocab_theme text,
  source_refs jsonb,
  status      text not null default 'new'
    check (status in ('new','generated','done')),
  unique (program_id, position)
);

create table lessons (
  id          bigint generated always as identity primary key,
  chapter_id  bigint not null references chapters(id) on delete cascade,
  content     jsonb not null,
  validated   boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (chapter_id)
);

create table words (
  id          bigint generated always as identity primary key,
  lemma       text not null,
  ru          text not null,
  example     text,
  chapter_id  bigint references chapters(id) on delete set null,
  pos         text,
  morphology  jsonb,
  audio_path  text,
  srs_level   int not null default 0,
  due_at      timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  unique (lemma)
);
create index words_due_idx on words (due_at);

create table reviews (
  id        bigint generated always as identity primary key,
  word_id   bigint not null references words(id) on delete cascade,
  knew      boolean not null,
  direction text not null check (direction in ('lt_ru','ru_lt')),
  at        timestamptz not null default now()
);

-- Автовыдача прав Data API в проекте отключена, поэтому гранты явные
-- и только для service_role: anon/authenticated не получают ничего.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- RLS: политик нет — anon/authenticated не имеют доступа,
-- сервер ходит через service role, который RLS обходит.
alter table programs enable row level security;
alter table books    enable row level security;
alter table chapters enable row level security;
alter table lessons  enable row level security;
alter table words    enable row level security;
alter table reviews  enable row level security;
