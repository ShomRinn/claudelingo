-- 0002_fsrs: поля FSRS в words + оценка в reviews (см. docs/mechanics.pdf)

alter table words
  add column stability double precision,
  add column difficulty double precision,
  add column state text not null default 'new'
    check (state in ('new','learning','review','relearning')),
  add column reps int not null default 0,
  add column lapses int not null default 0,
  -- номер шага learning/relearning внутри ts-fsrs (short-term режим)
  add column learning_steps int not null default 0,
  add column last_review timestamptz;

alter table reviews
  add column rating text check (rating in ('again','hard','good','easy'));
