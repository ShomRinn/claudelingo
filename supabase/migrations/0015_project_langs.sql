-- Языки проекта: lang — изучаемый язык (уже есть с 0014, default 'lt'),
-- teaching_lang — язык объяснений уроков и программы (ru | en).
alter table programs add column teaching_lang text not null default 'ru';
