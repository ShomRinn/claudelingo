-- 0010_mined_cards: карточки-предложения из sentence mining (шаг 49)

create table mined_cards (
  id         bigint generated always as identity primary key,
  book_id    bigint not null references books(id) on delete cascade,
  lt         text not null unique,
  ru         text not null,
  target     text not null,
  created_at timestamptz not null default now()
);

alter table mined_cards enable row level security;

grant all on mined_cards to service_role;
