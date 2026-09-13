-- Идемпотентная запись ответов.
--
-- Ответы теперь уходят с устройства через локальную очередь с повторами:
-- на мобильной сети запрос может дойти до сервера, а ответ сервера —
-- потеряться, и клиент отправит его ещё раз. Чтобы повтор не засчитал
-- ответ дважды (двойной шаг интервала, лишняя единица в серию), каждый
-- ответ несёт client_id, и сервер применяет его только один раз.

alter table reviews add column client_id text;
create unique index reviews_client_id_key on reviews (client_id) where client_id is not null;

-- ответы марафона: интервалы не трогают, но двигают серию и точность —
-- им нужен тот же «один раз», а в reviews (журнал повторений) им не место
create table practice_log (
  id        bigint generated always as identity primary key,
  client_id text not null unique,
  word_id   bigint references words(id) on delete cascade,
  correct   boolean not null,
  at        timestamptz not null default now()
);

alter table practice_log enable row level security;
grant all on practice_log to service_role;
grant all on all sequences in schema public to service_role;
