/**
 * Слабые места (шаг 52): недавние ошибки + карточки с низкой stability
 * или высокой difficulty. Пиявки: lapses ≥ LEECH_LAPSES — особый показ.
 */

export const LEECH_LAPSES = 5;

export type WeakWordInput = {
  id: number;
  lemma: string;
  ru: string;
  state: string;
  stability: number | null;
  difficulty: number | null;
  lapses: number | null;
  audio_url?: string | null;
};

export type WeakWord = WeakWordInput & {
  leech: boolean;
  /** больше — слабее; для сортировки и отладки */
  score: number;
};

export function isLeech(word: { lapses: number | null }): boolean {
  return (word.lapses ?? 0) >= LEECH_LAPSES;
}

/**
 * Вес слабости: недавняя ошибка — главный сигнал, дальше — сложность
 * и нехватка стабильности. Новые слова (state=new) без ошибок не слабые —
 * они просто ещё не учились.
 */
export function weaknessScore(word: WeakWordInput, hasRecentMistake: boolean): number {
  const difficulty = word.difficulty ?? 0;
  const stability = word.stability ?? 0;
  return (
    (hasRecentMistake ? 100 : 0) +
    (isLeech(word) ? 50 : 0) +
    difficulty * 5 +
    Math.max(0, 30 - stability)
  );
}

/**
 * Отбор слабых мест: слова с открытыми ошибками — всегда; из остальных —
 * только изучаемые (не new). Пиявки и худшие — первыми.
 */
export function selectWeakWords(
  words: WeakWordInput[],
  mistakeWordIds: Set<number>,
  limit = 10,
): WeakWord[] {
  return words
    .filter((w) => mistakeWordIds.has(w.id) || w.state !== "new")
    .map((w) => ({
      ...w,
      leech: isLeech(w),
      score: weaknessScore(w, mistakeWordIds.has(w.id)),
    }))
    .sort((a, b) => b.score - a.score || a.id - b.id)
    .slice(0, limit);
}
