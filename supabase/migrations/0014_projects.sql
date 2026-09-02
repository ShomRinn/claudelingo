-- Мультипроектность (библиотека книг): слова и ошибки привязываются к
-- программе напрямую (импортированные колоды раньше висели без привязки),
-- у программ появляются язык и эмодзи-обложка для галереи.
alter table programs add column lang text not null default 'lt';
alter table programs add column emoji text;

alter table words add column program_id bigint references programs(id) on delete cascade;
update words set program_id = c.program_id from chapters c where words.chapter_id = c.id;
update words set program_id = (select id from programs order by id limit 1)
  where program_id is null;
create index words_program_id_idx on words(program_id);

alter table mistakes add column program_id bigint references programs(id) on delete cascade;
update mistakes set program_id = w.program_id from words w where mistakes.word_id = w.id;
update mistakes set program_id = (select id from programs order by id limit 1)
  where program_id is null;
create index mistakes_program_id_idx on mistakes(program_id);

-- уникальность леммы — в рамках проекта, не глобально (у испанского и
-- литовского могут совпадать написания)
alter table words drop constraint if exists words_lemma_key;
create unique index if not exists words_lemma_program_key on words(lemma, program_id);
