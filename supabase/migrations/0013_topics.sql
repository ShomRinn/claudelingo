-- Темы карточек (шаг: колоды в стиле Quizlet).
-- У слов из уроков тема выводится из главы (chapter_id -> chapters.title),
-- у импортированных карточек chapter_id null и тема хранится здесь.
alter table words add column topic text;
