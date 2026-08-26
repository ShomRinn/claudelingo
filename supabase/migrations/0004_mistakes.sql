-- 0004: очередь ошибок (docs/mechanics.pdf, «Mistakes»)

create table mistakes (
  id         bigint generated always as identity primary key,
  word_id    bigint references words(id) on delete cascade,
  kind       text not null check (kind in ('lexical','morph','diacritic','other')),
  payload    jsonb not null default '{}'::jsonb,  -- что спрошено/что отвечено/какая форма
  source     text not null,                       -- тип упражнения: flashcard | lesson-choice | lesson-assemble | ...
  created_at timestamptz not null default now(),
  cleared_at timestamptz
);

create index mistakes_open_idx on mistakes (created_at) where cleared_at is null;

alter table mistakes enable row level security;
-- автогранты Data API в проекте выключены — выдаём явно (как в 0001)
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
