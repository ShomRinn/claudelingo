/**
 * «Что значит это слово?» — выбор перевода из вариантов вместо
 * самооценки по перевёрнутой карточке: ответ реально проверяется.
 * Дистракторы — переводы других слов ученика; порядок детерминирован
 * сидом показа, чтобы не тасоваться при каждой перерисовке.
 */

export type TranslationChoice = {
  options: string[];
  correct: number;
};

/** Маленький детерминированный ГПСЧ (mulberry32). */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(list: T[], rng: () => number): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Собирает 2–4 варианта: верный перевод + до 3 дистракторов из pool.
 * null — если в pool нет ни одного отличающегося перевода (тогда
 * страница откатывается к вводу перевода с клавиатуры).
 */
export function buildTranslationChoice(
  correctRu: string,
  pool: string[],
  seed: number,
): TranslationChoice | null {
  const rng = seededRng(seed);
  const seen = new Set([correctRu.trim().toLowerCase()]);
  const distractors: string[] = [];
  for (const ru of shuffle(pool, rng)) {
    const key = ru.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    distractors.push(ru.trim());
    if (distractors.length === 3) break;
  }
  if (distractors.length === 0) return null;
  const options = shuffle([correctRu, ...distractors], rng);
  return { options, correct: options.indexOf(correctRu) };
}
