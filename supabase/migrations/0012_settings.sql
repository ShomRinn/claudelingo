-- 0012_settings: настройки приложения key/value (шаг 60)

create table settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

alter table settings enable row level security;

grant all on settings to service_role;
