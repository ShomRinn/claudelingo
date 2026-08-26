import { stripDiacritics } from "../answer";
import { formQuestion, usableKeys, type FormWord } from "./generate";

/**
 * «Заполни окончание» (шаг 41): основа с пропуском, пользователь
 * впечатывает флексию. Основа/окончание — общий префикс форм парадигмы.
 */

export type EndingExercise = {
  wordId: number;
  lemma: string;
  ru: string;
  targetKey: string;
  question: string;
  stem: string;
  /** правильное окончание (может быть и пустым — тогда упражнение не строится) */
  ending: string;
  /** все различные окончания парадигмы — для правила диакритики п.26 */
  paradigmEndings: string[];
};

/** Общий префикс всех форм парадигмы — основа слова. */
export function commonStem(forms: string[]): string {
  if (forms.length === 0) return "";
  let stem = forms[0];
  for (const form of forms) {
    let i = 0;
    while (i < stem.length && i < form.length && stem[i] === form[i]) i++;
    stem = stem.slice(0, i);
    if (stem.length === 0) break;
  }
  return stem;
}

export type EndingVerdict = "correct" | "diacritic-warning" | "wrong";

/**
 * Проверка впечатанного окончания. Окончания короткие — порог опечаток 0.
 * Потерянная диакритика (u вместо ū) — предупреждение, но если введённое —
 * другое реальное окончание этой же парадигмы (sūnus/sūnūs) — ошибка.
 */
export function checkEnding(
  answer: string,
  expected: string,
  paradigmEndings: string[],
): EndingVerdict {
  const a = answer.trim().toLowerCase();
  const e = expected.trim().toLowerCase();
  if (a.length === 0) return "wrong";
  if (a === e) return "correct";
  if (stripDiacritics(a) === stripDiacritics(e)) {
    const isAnotherEnding = paradigmEndings.some(
      (x) => x.toLowerCase() === a && x.toLowerCase() !== e,
    );
    return isAnotherEnding ? "wrong" : "diacritic-warning";
  }
  return "wrong";
}

const MIN_STEM = 2;

/** Упражнение по клетке парадигмы; null — слово не годится для ввода флексии. */
export function endingInput(word: FormWord, targetKey: string): EndingExercise | null {
  const m = word.morphology;
  if (!m || typeof m[targetKey] !== "string") return null;
  const forms = Object.values(m);
  const stem = commonStem(forms);
  if (stem.length < MIN_STEM) return null;
  const ending = m[targetKey].slice(stem.length);
  if (ending.length === 0) return null;
  return {
    wordId: word.id,
    lemma: word.lemma,
    ru: word.ru,
    targetKey,
    question: formQuestion(word.lemma, word.ru, targetKey),
    stem,
    ending,
    paradigmEndings: [...new Set(forms.map((f) => f.slice(stem.length)))],
  };
}

/** Подбор тренировки: случайные пары (слово, клетка) без повторов. */
export function pickEndingExercises(
  words: FormWord[],
  count: number,
  rng: () => number = Math.random,
): EndingExercise[] {
  const pool = words
    .map((word) => ({ word, keys: usableKeys(word) }))
    .filter((e) => e.keys.length > 0);
  const exercises: EndingExercise[] = [];
  const used = new Set<string>();
  let guard = count * 20;
  while (exercises.length < count && guard-- > 0 && pool.length > 0) {
    const entry = pool[Math.floor(rng() * pool.length)];
    const key = entry.keys[Math.floor(rng() * entry.keys.length)];
    const pairId = `${entry.word.id}:${key}`;
    if (used.has(pairId)) continue;
    used.add(pairId);
    const exercise = endingInput(entry.word, key);
    if (exercise) exercises.push(exercise);
  }
  return exercises;
}
