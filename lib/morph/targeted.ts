import { isCompleteNounParadigm, NOUN_FORM_KEYS, type CaseKey, type NounFormKey } from "./types";
import { transformTask, type TransformTask } from "./transform";
import type { FormWord } from "./generate";

/**
 * Целевой дрилл по парадигме (шаг 47): после морфологической ошибки —
 * серия трансформаций (п.43) по всем клеткам слова, слабый падеж чаще.
 * Interleaving: падежи чередуются, а не идут блоками.
 */

/** Падеж клетки парадигмы. */
export function caseOf(key: string): string {
  return key.split("_")[1] ?? key;
}

/**
 * Чередование по падежам: жадный round-robin — два соседних задания
 * не делят падеж, пока это математически возможно.
 */
export function interleaveByCase<T>(
  tasks: T[],
  caseFn: (task: T) => string,
  rng: () => number = Math.random,
): T[] {
  const groups = new Map<string, T[]>();
  for (const task of tasks) {
    const c = caseFn(task);
    const list = groups.get(c) ?? [];
    list.push(task);
    groups.set(c, list);
  }
  const result: T[] = [];
  let lastCase: string | null = null;
  while (result.length < tasks.length) {
    // кандидаты: непустые группы, чей падеж не совпадает с предыдущим
    const candidates = [...groups.entries()].filter(
      ([c, list]) => list.length > 0 && c !== lastCase,
    );
    const pool = candidates.length > 0
      ? candidates
      : [...groups.entries()].filter(([, list]) => list.length > 0);
    // самая полная группа — вперёд (иначе хвост выродится в блок)
    const maxLen = Math.max(...pool.map(([, list]) => list.length));
    const top = pool.filter(([, list]) => list.length === maxLen);
    const [c, list] = top[Math.floor(rng() * top.length)];
    result.push(list.shift()!);
    lastCase = c;
  }
  return result;
}

/**
 * Серия по всей парадигме слова: каждая клетка — целевая один раз,
 * клетки слабых падежей — дважды. Трансформации «из→в» с чередованием
 * падежей. Пустой массив — у слова нет полной именной парадигмы.
 */
export function buildTargetedSeries(
  word: FormWord,
  weakCases: CaseKey[],
  rng: () => number = Math.random,
): TransformTask[] {
  const m = word.morphology;
  if (!m || !isCompleteNounParadigm(m)) return [];

  const targets: NounFormKey[] = [
    ...NOUN_FORM_KEYS,
    ...NOUN_FORM_KEYS.filter((k) => weakCases.includes(caseOf(k) as CaseKey)),
  ];

  const tasks: TransformTask[] = [];
  for (const toKey of targets) {
    // источник — любая клетка с отличающейся формой (парадигма полна,
    // значит хотя бы 4 различных формы есть всегда)
    const fromCandidates = NOUN_FORM_KEYS.filter(
      (k) => k !== toKey && m[k] !== m[toKey],
    );
    if (fromCandidates.length === 0) continue;
    const fromKey = fromCandidates[Math.floor(rng() * fromCandidates.length)];
    const task = transformTask(word, fromKey, toKey);
    if (task) tasks.push(task);
  }
  return interleaveByCase(tasks, (t) => caseOf(t.toKey), rng);
}
