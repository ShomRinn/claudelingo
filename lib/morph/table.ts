import { NOUN_FORM_KEYS, type NounFormKey } from "./types";

/**
 * Таблица склонения как заполняемая матрица (шаг 45): часть ячеек
 * предзаполнена, остальные впечатываются со строгой проверкой п.41.
 * Чем стабильнее слово в FSRS, тем меньше подсказок.
 */

/** Сколько ячеек (из 14) предзаполнить при данной stability (в днях). */
export function prefillCountForStability(stability: number): number {
  if (stability < 1) return 7; // новое слово — половина таблицы
  if (stability < 7) return 5;
  if (stability < 30) return 4;
  return 2; // выученное — почти пустая таблица
}

/**
 * Какие ячейки предзаполнить: vns_kas (лемма) — всегда якорь,
 * остальные случайно.
 */
export function pickPrefilled(
  stability: number,
  rng: () => number = Math.random,
): Set<NounFormKey> {
  const count = prefillCountForStability(stability);
  const rest = NOUN_FORM_KEYS.filter((k) => k !== "vns_kas");
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return new Set<NounFormKey>(["vns_kas", ...rest.slice(0, count - 1)]);
}
