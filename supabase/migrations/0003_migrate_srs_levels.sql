-- 0003: разовая миграция старых уровней srs_level -> FSRS-состояние.
-- level>0 -> state 'review' со stability, приблизительно равной старому
-- интервалу в днях; level=0 остаётся 'new' (дефолт из 0002).

update words
set
  state = 'review',
  stability = (array[1, 3, 7, 14, 30, 60])[least(srs_level, 6)]::double precision,
  difficulty = 5.0,
  reps = srs_level,
  last_review = coalesce(last_review, now())
where srs_level > 0 and state = 'new';
