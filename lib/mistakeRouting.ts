import type { CaseKey } from "./morph/types";
import { CASES } from "./morph/types";

/**
 * Взвешивание ошибок (шаг 47): лексические → слово в словарные повторы,
 * морфологические → целевой дрилл на всю парадигму слова (слабые падежи).
 */

export type MistakeLike = {
  id: number;
  word_id: number | null;
  kind: string;
  source: string;
  payload: Record<string, unknown>;
};

export type MorphTarget = {
  wordId: number;
  lemma: string;
  /** слабые падежи — из клеток, где были промахи */
  weakCases: CaseKey[];
  /** какие записи mistakes закрывает прохождение дрилла */
  mistakeIds: number[];
};

export type RoutedMistakes = {
  /** отрабатываются карточками, слово — в словарные повторы */
  lexical: MistakeLike[];
  /** порождают целевые дриллы по парадигме */
  morphTargets: MorphTarget[];
  /** остальное (урочные упражнения и т.п.) — отрабатывается как раньше */
  other: MistakeLike[];
};

function caseOfKey(key: unknown): CaseKey | null {
  if (typeof key !== "string") return null;
  const caseKey = key.split("_")[1];
  return CASES.includes(caseKey as CaseKey) ? (caseKey as CaseKey) : null;
}

/** Слабые падежи из payload: targetKey одиночного промаха или cells таблицы. */
export function weakCasesOf(payload: Record<string, unknown>): CaseKey[] {
  const found = new Set<CaseKey>();
  const single = caseOfKey(payload.targetKey);
  if (single) found.add(single);
  if (Array.isArray(payload.cells)) {
    for (const cell of payload.cells) {
      const c = caseOfKey((cell as { key?: unknown })?.key);
      if (c) found.add(c);
    }
  }
  return [...found];
}

/** Маршрутизация открытых ошибок по типу. */
export function routeMistakes(mistakes: MistakeLike[]): RoutedMistakes {
  const lexical: MistakeLike[] = [];
  const other: MistakeLike[] = [];
  const targets = new Map<number, MorphTarget>();

  for (const m of mistakes) {
    if (m.kind === "morph" && m.word_id) {
      const target = targets.get(m.word_id) ?? {
        wordId: m.word_id,
        lemma: String(m.payload.lemma ?? ""),
        weakCases: [],
        mistakeIds: [],
      };
      for (const c of weakCasesOf(m.payload)) {
        if (!target.weakCases.includes(c)) target.weakCases.push(c);
      }
      target.mistakeIds.push(m.id);
      targets.set(m.word_id, target);
    } else if (m.kind === "lexical" || m.kind === "diacritic") {
      lexical.push(m);
    } else {
      other.push(m);
    }
  }
  return { lexical, morphTargets: [...targets.values()], other };
}
