import { checkTyped, type CheckOptions, type TypedVerdict } from "./answer";
import type { SrsRating } from "./srs";

/** Рекомендованная FSRS-оценка по результату письменного ввода. */
export function verdictToRating(verdict: TypedVerdict): SrsRating {
  switch (verdict) {
    case "correct":
      return "good";
    case "typo":
    case "diacritic-warning":
      return "hard";
    case "wrong":
      return "again";
  }
}

// предпочтение при нескольких вариантах эталона: чистая диакритика ближе
// к правильному ответу, чем настоящая опечатка
const VERDICT_ORDER: TypedVerdict[] = ["correct", "diacritic-warning", "typo", "wrong"];

function bestVerdict(a: TypedVerdict, b: TypedVerdict): TypedVerdict {
  return VERDICT_ORDER.indexOf(a) <= VERDICT_ORDER.indexOf(b) ? a : b;
}

/** Варианты русского перевода: делим по «/», пояснения в скобках отбрасываем. */
export function ruVariants(ru: string): string[] {
  return ru
    .replace(/\([^)]*\)/gu, " ")
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Русская мягкость: ё≈е, дефис≈пробел. */
function looseRu(text: string): string {
  return text.replace(/ё/gu, "е").replace(/Ё/gu, "Е").replace(/-/gu, " ");
}

/**
 * lt→ru: мягкая проверка — лучший вердикт по любому из значений через «/».
 * Пояснение в скобках отбрасывается и в ответе тоже: перевод показан как
 * «в (предлог)», и переписать его дословно — не ошибка.
 */
export function checkRuAnswer(answer: string, ru: string): TypedVerdict {
  const typed = answer.replace(/\([^)]*\)/gu, " ").trim() || answer;
  return ruVariants(ru).reduce<TypedVerdict>(
    (best, variant) => bestVerdict(best, checkTyped(looseRu(typed), looseRu(variant))),
    "wrong",
  );
}

/** ru→lt: умная проверка; леммы-пары («lietuvis / lietuvė») — любая из частей. */
export function checkLtAnswer(
  answer: string,
  lemma: string,
  options?: CheckOptions,
): TypedVerdict {
  const variants = lemma
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);
  return variants.reduce<TypedVerdict>(
    (best, variant) => bestVerdict(best, checkTyped(answer, variant, options)),
    "wrong",
  );
}
