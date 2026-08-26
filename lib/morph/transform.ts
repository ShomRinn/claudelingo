import { checkTyped, type TypedVerdict } from "../answer";
import {
  CASE_LABELS,
  isCompleteNounParadigm,
  NOUN_FORM_KEYS,
  type CaseKey,
  type NounFormKey,
} from "./types";
import type { FormWord } from "./generate";

/**
 * Трансформационный дрилл (шаг 43): дана форма — преобразуй в другую
 * клетку (число/падеж). Пары «из→в» — кодом из полной парадигмы.
 */

export type TransformTask = {
  wordId: number;
  lemma: string;
  ru: string;
  fromKey: NounFormKey;
  toKey: NounFormKey;
  given: string;
  expected: string;
  fromLabel: string;
  toLabel: string;
  /** формы слова — словарь для правила диакритики п.26 */
  wordForms: string[];
};

/** Русская подпись клетки: «kilmininkas (кого? чего?), мн. ч.». */
export function cellLabel(key: NounFormKey): string {
  const [num, caseKey] = key.split("_") as ["vns" | "dgs", CaseKey];
  return `${CASE_LABELS[caseKey]}, ${num === "vns" ? "ед. ч." : "мн. ч."}`;
}

/**
 * Задание «из→в». null, если парадигма неполна, клетки совпадают или
 * формы одинаковы (трансформация выродилась: namai → namai).
 */
export function transformTask(
  word: FormWord,
  fromKey: NounFormKey,
  toKey: NounFormKey,
): TransformTask | null {
  const m = word.morphology;
  if (!m || !isCompleteNounParadigm(m) || fromKey === toKey) return null;
  const given = m[fromKey];
  const expected = m[toKey];
  if (given === expected) return null;
  return {
    wordId: word.id,
    lemma: word.lemma,
    ru: word.ru,
    fromKey,
    toKey,
    given,
    expected,
    fromLabel: cellLabel(fromKey),
    toLabel: cellLabel(toKey),
    wordForms: [...new Set(Object.values(m))],
  };
}

/** Подбор заданий: случайные тройки (слово, из, в) без повторов. */
export function pickTransformTasks(
  words: FormWord[],
  count: number,
  rng: () => number = Math.random,
): TransformTask[] {
  const nouns = words.filter((w) => w.morphology && isCompleteNounParadigm(w.morphology));
  if (nouns.length === 0) return [];
  const tasks: TransformTask[] = [];
  const used = new Set<string>();
  let guard = count * 30;
  while (tasks.length < count && guard-- > 0) {
    const word = nouns[Math.floor(rng() * nouns.length)];
    const fromKey = NOUN_FORM_KEYS[Math.floor(rng() * NOUN_FORM_KEYS.length)];
    const toKey = NOUN_FORM_KEYS[Math.floor(rng() * NOUN_FORM_KEYS.length)];
    const tripleId = `${word.id}:${fromKey}:${toKey}`;
    if (used.has(tripleId)) continue;
    used.add(tripleId);
    const task = transformTask(word, fromKey, toKey);
    if (task) tasks.push(task);
  }
  return tasks;
}

/** Умная проверка введённой формы (пороги по длине, диакритика по п.26). */
export function checkTransformAnswer(answer: string, task: TransformTask): TypedVerdict {
  return checkTyped(answer, task.expected, { dictionary: task.wordForms });
}
