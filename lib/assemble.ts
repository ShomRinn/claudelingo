/**
 * Проверка ответа «сборки фразы». Нормализация нарочно щадящая:
 * регистр, лишние пробелы и конечная пунктуация не считаются ошибкой,
 * а диакритика (ą≠a, ū≠u) — значима и сохраняется.
 */
export function normalizeAnswer(text: string): string {
  return text
    .replace(/[.!?…,;:]+\s*$/u, "")
    .replace(/\s+/gu, " ")
    .trim()
    .toLowerCase();
}

/** Засчитан ли ответ: сравнение с main и списком допустимых вариантов. */
export function isAnswerAccepted(
  answer: string,
  main: string,
  alternatives: string[] = [],
): boolean {
  const normalized = normalizeAnswer(answer);
  return [main, ...alternatives].some((v) => normalizeAnswer(v) === normalized);
}

/** Слова-чипы из основной фразы: без конечной пунктуации, по пробелам. */
export function phraseChips(main: string): string[] {
  return main
    .replace(/[.!?…]+\s*$/u, "")
    .split(/\s+/u)
    .filter(Boolean);
}
