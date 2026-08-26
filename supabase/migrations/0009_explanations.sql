-- 0009_explanations: кэш мини-объяснений «почему так?» (шаг 46)

create table explanations (
  id          bigint generated always as identity primary key,
  lemma       text not null,
  form        text not null,
  explanation text not null,
  created_at  timestamptz not null default now(),
  unique (lemma, form)
);

alter table explanations enable row level security;

grant all on explanations to service_role;
