-- Прогресс в тренажёрах, где учатся не слова словаря: числа, а дальше —
-- вопросы и окончания. Единица учёбы — строковый ключ («num:7»,
-- «num:r21-29»), счётчики те же, что у слов (0016): всего ответов, верных,
-- верных подряд. Выучено — по тем же правилам, что и слово.

create table skill_progress (
  program_id      bigint not null references programs(id) on delete cascade,
  item_key        text not null,
  answers_total   integer not null default 0,
  answers_correct integer not null default 0,
  correct_streak  integer not null default 0,
  updated_at      timestamptz not null default now(),
  primary key (program_id, item_key)
);

-- каждый ответ засчитывается один раз, даже если очередь на устройстве
-- отправила его повторно (как practice_log в 0017)
create table skill_log (
  id         bigint generated always as identity primary key,
  client_id  text not null unique,
  program_id bigint not null references programs(id) on delete cascade,
  item_key   text not null,
  correct    boolean not null,
  at         timestamptz not null default now()
);

alter table skill_progress enable row level security;
alter table skill_log enable row level security;
grant all on skill_progress to service_role;
grant all on skill_log to service_role;
grant all on all sequences in schema public to service_role;
