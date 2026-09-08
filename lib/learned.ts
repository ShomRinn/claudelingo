/**
 * Когда слово считается выученным.
 *
 * Раньше критерием была стабильность FSRS от 30 дней, но она растёт вместе
 * с календарём: при рваном графике (неделю не заходил, потом занимался весь
 * день) статус стоял на месте, сколько бы раз слово ни было отвечено верно.
 * Поэтому считаем то, что зависит только от самого ученика: сколько раз
 * подряд слово отвечено верно и какая у него общая доля верных ответов.
 *
 * Расписание повторений это не меняет — когда показывать слово, по-прежнему
 * решает FSRS.
 */

/** Верных подряд, чтобы слово считалось выученным. */
export const LEARNED_STREAK = 5;
/** И доля верных ответов не ниже этой. */
export const LEARNED_ACCURACY = 0.8;
/**
 * Длинная серия засчитывается и без точности: ранние ошибки не должны
 * держать слово в работе вечно. Слово с историей 1/3 никогда не дотянет
 * до 80%, но десять верных подряд — это и есть выученное слово.
 */
export const LEARNED_STREAK_STRONG = 10;

export type LearnableWord = {
  answers_total?: number | null;
  answers_correct?: number | null;
  correct_streak?: number | null;
};

/** Доля верных ответов по слову (0…1); без ответов — 0. */
export function accuracyOf(word: LearnableWord): number {
  const total = word.answers_total ?? 0;
  if (total <= 0) return 0;
  return (word.answers_correct ?? 0) / total;
}

export function isLearned(word: LearnableWord): boolean {
  const streak = word.correct_streak ?? 0;
  if (streak >= LEARNED_STREAK_STRONG) return true;
  return streak >= LEARNED_STREAK && accuracyOf(word) >= LEARNED_ACCURACY;
}

/** Сколько верных подряд осталось до статуса «выучено». */
export function streakToLearn(word: LearnableWord): number {
  if (isLearned(word)) return 0;
  const streak = word.correct_streak ?? 0;
  const byAccuracy =
    accuracyOf(word) >= LEARNED_ACCURACY ? LEARNED_STREAK - streak : Number.POSITIVE_INFINITY;
  // с плохой историей путь один — длинная серия; но точность растёт вместе с ней
  let simulated = { ...word };
  for (let i = 1; i <= LEARNED_STREAK_STRONG; i++) {
    simulated = {
      answers_total: (simulated.answers_total ?? 0) + 1,
      answers_correct: (simulated.answers_correct ?? 0) + 1,
      correct_streak: (simulated.correct_streak ?? 0) + 1,
    };
    if (isLearned(simulated)) return Math.min(byAccuracy, i);
  }
  return byAccuracy;
}

/**
 * Ответ верный, если это не «снова»: опечатка и потерянная диакритика
 * («трудно») — знание слова, а не его отсутствие, серию они не рвут.
 */
export function isCorrectAnswer(rating: string): boolean {
  return rating !== "again";
}

/** Счётчики после очередного ответа. */
export function applyAnswer(word: LearnableWord, correct: boolean): {
  answers_total: number;
  answers_correct: number;
  correct_streak: number;
} {
  return {
    answers_total: (word.answers_total ?? 0) + 1,
    answers_correct: (word.answers_correct ?? 0) + (correct ? 1 : 0),
    correct_streak: correct ? (word.correct_streak ?? 0) + 1 : 0,
  };
}
