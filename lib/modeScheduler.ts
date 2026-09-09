/**
 * Планировщик режимов карточек (шаг 51): одно слово прогоняется
 * чередующимися форматами в зависимости от истории — последний режим
 * не повторяется, со временем покрываются все доступные.
 */

export const REVIEW_MODES = [
  "choice", // lt→ru выбор перевода из вариантов
  "typed-lt-ru", // lt→ru ввод перевода
  "typed-ru-lt", // ru→lt ввод слова
  "dictation", // диктант по озвучке
  "cloze", // пропуск в примере
] as const;

export type ReviewMode = (typeof REVIEW_MODES)[number];

export type ModeContext = {
  /** сколько повторений слова уже было (reps из FSRS) */
  reps: number;
  /** какой режим слово видело в прошлый раз */
  lastMode: ReviewMode | null;
  hasAudio: boolean;
  /** есть пример, в котором находится слово (для cloze) */
  hasCloze: boolean;
  /** id слова: разводит слова с одинаковым числом повторов по разным режимам */
  seed?: number;
};

/** Доступные слову режимы (без недоступных материалов). */
export function availableModes(ctx: Pick<ModeContext, "hasAudio" | "hasCloze">): ReviewMode[] {
  return REVIEW_MODES.filter((mode) => {
    if (mode === "dictation") return ctx.hasAudio;
    if (mode === "cloze") return ctx.hasCloze;
    return true;
  });
}

/**
 * Режим следующего показа: ротация по reps со сдвигом на слово.
 *
 * Без сдвига все слова с одинаковым числом повторов получали один и тот
 * же режим — а в свежей колоде повторов у всех поровну, и сессия
 * вырождалась в десяток одинаковых «впиши перевод» подряд. Сдвиг по id
 * разводит слова между форматами, а ротация по reps по-прежнему ведёт
 * каждое слово через все доступные форматы по мере повторений.
 */
export function pickReviewMode(ctx: ModeContext): ReviewMode {
  const modes = availableModes(ctx);
  const shift = ((ctx.seed ?? 0) % modes.length + modes.length) % modes.length;
  const candidate = modes[(ctx.reps + shift) % modes.length];
  if (candidate !== ctx.lastMode || modes.length === 1) return candidate;
  return modes[(ctx.reps + shift + 1) % modes.length];
}

const HISTORY_KEY = "claudelingo-modes-v1";

/** Последние режимы по словам (localStorage; пустой объект при недоступности). */
export function loadModeHistory(): Record<number, ReviewMode> {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (raw) return JSON.parse(raw) as Record<number, ReviewMode>;
  } catch {
    // приватный режим и т.п.
  }
  return {};
}

export function saveModeHistory(history: Record<number, ReviewMode>) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch {
    // некритично
  }
}
