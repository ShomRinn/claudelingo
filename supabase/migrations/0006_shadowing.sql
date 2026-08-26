-- 0006_shadowing: самооценка shadowing пишется в reviews как облегчённое
-- повторение фразы (без слова и без влияния на FSRS-состояние words)

alter table reviews alter column word_id drop not null;

alter table reviews drop constraint reviews_direction_check;
alter table reviews add constraint reviews_direction_check
  check (direction in ('lt_ru', 'ru_lt', 'shadowing'));

-- текст фразы для shadowing-строк (у словарных повторений остаётся null)
alter table reviews add column phrase text;

-- shadowing-строка обязана нести фразу, словарная — слово
alter table reviews add constraint reviews_phrase_check
  check (
    (direction = 'shadowing' and phrase is not null)
    or (direction <> 'shadowing' and word_id is not null)
  );
