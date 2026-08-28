import { z } from "zod";

/**
 * Импорт карточек (колоды в стиле Quizlet): модель превращает произвольный
 * текст или PDF в пары lt/ru, пользователь пролистывает и апрувит.
 */

export const importedCardsSchema = z.object({
  /** короткое название темы по-русски, предложенное моделью */
  topic: z.string().min(2).max(60),
  cards: z
    .array(
      z.object({
        lt: z.string().min(1).max(80),
        ru: z.string().min(1).max(120),
        example: z.string().max(200).optional(),
      }),
    )
    .min(1)
    .max(200),
});

export type ImportedCards = z.infer<typeof importedCardsSchema>;

/** Дедупликация по литовской стороне (регистр и пробелы не считаются). */
export function dedupeCards(cards: ImportedCards["cards"]): ImportedCards["cards"] {
  const seen = new Set<string>();
  return cards.filter((c) => {
    const key = c.lt.trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function buildImportSystemPrompt(): string {
  return [
    "Ты — помощник по изучению литовского для русскоговорящего ученика.",
    "Тебе дают произвольный материал: список слов, кусок учебника, конспект, таблицу — в любом формате.",
    'Извлеки из него учебные карточки «литовский → русский» и верни СТРОГО один JSON без markdown: {"topic": "короткое название темы по-русски", "cards": [{"lt": "слово или фраза", "ru": "перевод", "example": "литовский пример — перевод (если есть в материале)"}]}.',
    "",
    "Правила:",
    "- Бери ТОЛЬКО то, что есть в материале; ничего не выдумывай. Пример добавляй лишь если он есть в тексте.",
    "- lt — словарная форма, если она видна из материала (существительные — vardininkas ед.ч., глаголы — инфинитив); иначе оставь как в тексте.",
    "- Стандартная орфография с диакритикой (ą ę į ų ū č š ž ė), БЕЗ учебных знаков ударения.",
    "- Пропускай мусор: номера страниц, заголовки, колонтитулы, повторы.",
    "- Если материал не про литовский язык или карточек не выходит, верни {\"topic\": \"—\", \"cards\": []}.",
  ].join("\n");
}

/** PostgREST типизирует many-to-one embed как массив — разворачиваем оба вида. */
export function embeddedChapterTitle(chapter: unknown): string | null {
  const c = chapter as { title?: string } | { title?: string }[] | null;
  if (Array.isArray(c)) return c[0]?.title ?? null;
  return c?.title ?? null;
}

/** Группировка словаря по темам: своя тема > тема главы > «Без темы». */
export function topicOf(word: { topic?: string | null; chapterTitle?: string | null }): string {
  return word.topic?.trim() || word.chapterTitle?.trim() || "Без темы";
}

export function groupByTopic<T extends { topic?: string | null; chapterTitle?: string | null }>(
  words: T[],
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const w of words) {
    const key = topicOf(w);
    const list = groups.get(key);
    if (list) list.push(w);
    else groups.set(key, [w]);
  }
  return groups;
}
