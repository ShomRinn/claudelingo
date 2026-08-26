-- 0007_dialogues: кэш диалогов аудирования (шаг 37)

create table dialogues (
  id         bigint generated always as identity primary key,
  content    jsonb not null,
  validated  boolean not null default false,
  created_at timestamptz not null default now()
);

alter table dialogues enable row level security;

grant all on dialogues to service_role;
