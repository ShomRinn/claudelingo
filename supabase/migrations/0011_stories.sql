-- 0011_stories: кэш историй с вопросами (шаг 55)

create table stories (
  id         bigint generated always as identity primary key,
  content    jsonb not null,
  validated  boolean not null default false,
  created_at timestamptz not null default now()
);

alter table stories enable row level security;

grant all on stories to service_role;
