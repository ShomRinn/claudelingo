import type { DailyItem } from "./daily";

/**
 * Тренировка дня переживает закрытие браузера: задания, позиция, счёт и
 * результаты первых попыток — в localStorage. Сессия живёт только в свой
 * календарный день (это же «тренировка дня») и не дольше 12 часов.
 */

export const DAILY_TTL_MS = 12 * 60 * 60 * 1000;
export const DAILY_KEY = "daily-session-v1";

export type SavedDaily = {
  items: DailyItem[];
  dictionary: string[];
  ruPool: string[];
  /** передовая: индекс первого ещё не отвеченного задания */
  index: number;
  correctCount: number;
  /** результат первой попытки по каждому заданию */
  results: ("c" | "w" | null)[];
  /** локальная дата сессии, YYYY-MM-DD */
  day: string;
  savedAt: number;
};

export function localDayKey(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

export function serializeDaily(
  s: Omit<SavedDaily, "savedAt" | "day">,
  now: number,
): string {
  return JSON.stringify({ ...s, day: localDayKey(new Date(now)), savedAt: now });
}

/** Разбор сохранённой сессии: битое, чужой день, просроченное, done — null. */
export function parseSavedDaily(raw: string | null, now: number): SavedDaily | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Partial<SavedDaily>;
    if (
      !Array.isArray(s.items) ||
      s.items.length === 0 ||
      !Array.isArray(s.dictionary) ||
      !Array.isArray(s.ruPool) ||
      !Array.isArray(s.results) ||
      typeof s.index !== "number" ||
      !Number.isInteger(s.index) ||
      s.index < 0 ||
      s.index >= s.items.length ||
      typeof s.correctCount !== "number" ||
      typeof s.savedAt !== "number" ||
      now - s.savedAt >= DAILY_TTL_MS ||
      s.day !== localDayKey(new Date(now))
    ) {
      return null;
    }
    return s as SavedDaily;
  } catch {
    return null;
  }
}
