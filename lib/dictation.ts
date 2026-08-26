import { checkTyped, type CheckOptions, type TypedVerdict } from "./answer";
import { checkLtAnswer } from "./typedReview";

/**
 * Диктант «напиши, что слышишь»: материал — слова и фразы сборки
 * пройденных глав; проверка — умный ввод из lib/answer (п.26).
 */

export type DictationItem =
  | { kind: "word"; wordId: number; lt: string; ru: string; audioUrl: string | null }
  | { kind: "phrase"; lt: string; ru: string; audioUrl?: string | null };

/** Размер сессии диктанта. */
export const DICTATION_SESSION_SIZE = 12;

type AssembleLike = { type: string; lt?: unknown; ru?: unknown };

/** Фразы сборки из содержимого урока (битые записи пропускаются). */
export function extractAssemblePhrases(content: unknown): { lt: string; ru: string }[] {
  const exercises = (content as { exercises?: AssembleLike[] })?.exercises;
  if (!Array.isArray(exercises)) return [];
  return exercises
    .filter((e) => e?.type === "assemble" && typeof e.lt === "string" && typeof e.ru === "string")
    .map((e) => ({ lt: (e.lt as string).trim(), ru: (e.ru as string).trim() }))
    .filter((e) => e.lt.length > 0);
}

/**
 * Подбор материала сессии: перемешанная смесь слов и фраз без дублей,
 * не больше limit. rng инжектируется ради детерминированных тестов.
 */
export function buildDictationPool(
  words: { wordId: number; lt: string; ru: string; audioUrl: string | null }[],
  phrases: { lt: string; ru: string }[],
  limit = DICTATION_SESSION_SIZE,
  rng: () => number = Math.random,
): DictationItem[] {
  const seen = new Set<string>();
  const pool: DictationItem[] = [];
  for (const w of words) {
    const key = `w:${w.lt.toLowerCase()}`;
    if (w.lt.trim().length === 0 || seen.has(key)) continue;
    seen.add(key);
    pool.push({ kind: "word", ...w });
  }
  for (const p of phrases) {
    const key = `p:${p.lt.toLowerCase()}`;
    if (p.lt.trim().length === 0 || seen.has(key)) continue;
    seen.add(key);
    pool.push({ kind: "phrase", ...p });
  }
  // Fisher–Yates
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, limit);
}

/** Пунктуация в диктанте не оценивается: точки/запятые/кавычки — вон. */
export function stripPunctuation(text: string): string {
  return text.replace(/[.,!?;:«»"'—–()]/gu, " ");
}

/**
 * Проверка услышанного: слова — через checkLtAnswer (пары «a / b»,
 * правило диакритики по словарю), фразы — checkTyped без пунктуации.
 */
export function checkDictation(
  answer: string,
  item: DictationItem,
  options?: CheckOptions,
): TypedVerdict {
  if (item.kind === "word") return checkLtAnswer(answer, item.lt, options);
  return checkTyped(stripPunctuation(answer), stripPunctuation(item.lt), options);
}
