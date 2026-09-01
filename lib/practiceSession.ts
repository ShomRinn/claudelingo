import type { PracticeItem } from "./lessonPractice";

/**
 * Сессия практики урока переживает случайное закрытие вкладки: набор
 * заданий, позиция и счёт — в localStorage (ключ на главу). Логика
 * сериализации вынесена сюда, чтобы тестироваться без браузера.
 */

export const PRACTICE_TTL_MS = 12 * 60 * 60 * 1000;

export type SavedPractice = {
  items: PracticeItem[];
  dictionary: string[];
  /** передовая: индекс первого ещё не отвеченного задания */
  index: number;
  correct: number;
  /** результат первой попытки по каждому заданию (для навигации назад) */
  results?: ("c" | "w" | null)[];
  savedAt: number;
};

export function practiceKey(chapterId: number | string): string {
  return `lesson-practice-v1:${chapterId}`;
}

export function serializePractice(
  p: Omit<SavedPractice, "savedAt">,
  now: number,
): string {
  return JSON.stringify({ ...p, savedAt: now });
}

/** Разбор сохранённой сессии: битое, просроченное или вне границ — null. */
export function parseSavedPractice(raw: string | null, now: number): SavedPractice | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<SavedPractice>;
    if (
      !Array.isArray(p.items) ||
      p.items.length === 0 ||
      !Array.isArray(p.dictionary) ||
      typeof p.index !== "number" ||
      !Number.isInteger(p.index) ||
      p.index < 0 ||
      p.index >= p.items.length ||
      typeof p.correct !== "number" ||
      typeof p.savedAt !== "number" ||
      now - p.savedAt >= PRACTICE_TTL_MS
    ) {
      return null;
    }
    if (p.results !== undefined && !Array.isArray(p.results)) return null;
    return p as SavedPractice;
  } catch {
    return null;
  }
}
